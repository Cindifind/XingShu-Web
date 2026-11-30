<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { act, toast } from '../api'
import { game, mePlayer, myActions, store, targetUnits, toggleNodeTargets } from '../store'
import type { TargetUnitLite } from '../store'
import { boardLayout, moveCandidates } from '../domain/board'
import { actionMeta } from '../domain/actionMeta'
import { activeAbility, clearSelection } from '../domain/selection'
import {
  aimNodeIds, nodeCandidates, presenceOk, relationName, unitCandidates, unitPickError,
} from '../domain/abilityRules'
import { boardSignature, renderBoardSvg } from '../domain/boardSvg'
import type { AbilityCondition } from '../types'
import AllyPanel from './AllyPanel.vue'
import BoardCenter from './BoardCenter.vue'
import MapLegend from './MapLegend.vue'
import PlayZone from './PlayZone.vue'

/**
 * 棋盘：对局中铺满整屏，所有操作都在图上完成。
 *
 * <p>点击只有两类，页面上不再摆目标 / 方向 / 待处理的选择列表：
 *  · 粉色虚线圈（.node.cand）= 这一步的移动 / 方向（MoveC2S / ChoiceDirectionC2S），
 *    点圈里的格子就直接发；
 *  · 其余位置 = 选目标：这一格和站在格子上的敌人 / 友方 / 怪物一起进目标，
 *    再点同一格整体取消。
 *
 * <p>视图：鼠标 / 单指拖动平移，滚轮或双指捏合缩放（围绕指针位置），右上角还有
 * 「＋ / － / 复位」。拖动超过 4px 的那一下不算点击，避免选目标时误发。
 */
const box = ref<HTMLElement | null>(null)
const inMatch = computed(() => Number(game.value.state || 0) === 25)

const svgHtml = ref('')
const lastSig = ref('')
const pendingClick = ref(false)
/** 移动窗口里「点过一次、已经选中单位」的格子：再点同一格才真的移动过去（-1 = 还没点过；0 号出生点也是合法格） */
const moveArmed = ref(-1)

// ---------------------------------------------------------------- 视图（平移 / 缩放）
const cam = reactive({ x: 0, y: 0, s: 1 })
const stageStyle = computed(() => ({
  transform: 'translate(' + cam.x + 'px, ' + cam.y + 'px) scale(' + cam.s + ')',
}))

const MIN_S = 0.4
const MAX_S = 8
const clampS = (s: number) => Math.max(MIN_S, Math.min(MAX_S, s))

/**
 * 复位视图：对局中把地图铺满可视宽度（高度超出部分拖动查看），局外显示完整地图。
 * SVG 的 viewBox 是正方形、按 meet 等比居中，所以内容边长 = min(宽, 高)，
 * 且内容原点在容器内有 (w-size)/2、(h-size)/2 的留白，缩放时这部分也会被放大，
 * 相机要把留白一起抵掉，否则整个地图往右下偏。
 * 铺满宽度会裁掉上下：对局中优先把「我」摆到屏幕中间，至少保证自己可见。
 */
function fit() {
  const el = box.value
  if (!el) return
  const w = el.clientWidth
  const h = el.clientHeight
  if (!w || !h) return
  const size = Math.min(w, h)
  const s = inMatch.value ? Math.max(1, w / size) : 1
  cam.s = s
  // 每个 viewBox 单位在屏幕上的像素（viewBox 固定 0 0 1000 1000）
  const k = (size / 1000) * s
  let pt = { x: 500, y: 500 }
  if (inMatch.value) {
    const node = Number(mePlayer.value?.nodeId ?? 0)
    // 0 号出生点也是合法地块，不能拿 !node 当「没定位」
    const me = Number.isFinite(node) ? boardLayout(game.value).pos[node] : null
    if (me) pt = me
  }
  // 留白也在 stage 里，会跟着一起缩放，所以抵掉时要乘上 s
  cam.x = w / 2 - ((w - size) / 2) * s - pt.x * k
  cam.y = h / 2 - ((h - size) / 2) * s - pt.y * k
}

/** 以容器内坐标 (px, py) 为不动点缩放 */
function zoomAt(px: number, py: number, k: number) {
  const ns = clampS(cam.s * k)
  const r = ns / cam.s
  cam.x = px - (px - cam.x) * r
  cam.y = py - (py - cam.y) * r
  cam.s = ns
}

function zoomBy(k: number) {
  const el = box.value
  if (!el) return
  zoomAt(el.clientWidth / 2, el.clientHeight / 2, k)
}

/**
 * 把某个地块摆到可视区中间：出牌区列出的敌人 / 友方点中后，视角跟过去。
 *
 * <p>出牌区占着上半屏，所以垂直方向取「面板下沿 ~ 屏幕底」的正中，
 * 目标不会藏在面板后面；面板没开（选地块目标时收起）就照常摆屏幕正中。
 */
function focusNode(nodeId: number) {
  const el = box.value
  const id = Number(nodeId)
  if (!el || !Number.isFinite(id)) return
  const pt = boardLayout(game.value).pos[id]
  if (!pt) return
  const w = el.clientWidth
  const h = el.clientHeight
  if (!w || !h) return
  const size = Math.min(w, h)
  const k = (size / 1000) * cam.s
  let cy = h / 2
  const zone = el.querySelector('.play-zone') as HTMLElement | null
  if (zone && (zone.classList.contains('pz-on') || document.body.classList.contains('card-dragging'))) {
    const bottom = zone.getBoundingClientRect().bottom - el.getBoundingClientRect().top
    if (bottom > 0 && bottom < h - 80) cy = (bottom + h) / 2
  }
  cam.x = w / 2 - ((w - size) / 2) * cam.s - pt.x * k
  cam.y = cy - ((h - size) / 2) * cam.s - pt.y * k
}

function onWheel(e: WheelEvent) {
  const el = box.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0015))
}

// ---------------------------------------------------------------- 拖动 / 双指捏合
const pointers = new Map<number, { x: number; y: number }>()
const dragOn = ref(false)
let moved = false
let startX = 0
let startY = 0
let startCamX = 0
let startCamY = 0
let suppressClick = false
let pinch: { dist: number; cx: number; cy: number } | null = null

function pinchInfo() {
  const el = box.value
  const pts = [...pointers.values()]
  if (!el || pts.length < 2) return null
  const [a, b] = pts
  const rect = el.getBoundingClientRect()
  return {
    dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
    cx: (a.x + b.x) / 2 - rect.left,
    cy: (a.y + b.y) / 2 - rect.top,
  }
}

function onDown(e: PointerEvent) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  // 不用 setPointerCapture：它会把随后的 click 重定向到视口，点地块选目标就全丢了；
  // move / up 挂到 window 上，拖出地图也能继续跟手（触屏本身有隐式捕获）。
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size === 1) {
    dragOn.value = true
    moved = false
    pinch = null
    startX = e.clientX
    startY = e.clientY
    startCamX = cam.x
    startCamY = cam.y
  } else if (pointers.size === 2) {
    dragOn.value = false
    pinch = pinchInfo()
  }
}

function onMove(e: PointerEvent) {
  const p = pointers.get(e.pointerId)
  if (!p) return
  p.x = e.clientX
  p.y = e.clientY
  if (pointers.size >= 2) {
    const pi = pinchInfo()
    if (pinch && pi) {
      const ns = clampS(cam.s * (pi.dist / pinch.dist))
      const r = ns / cam.s
      cam.x = pi.cx - (pinch.cx - cam.x) * r
      cam.y = pi.cy - (pinch.cy - cam.y) * r
      cam.s = ns
    }
    pinch = pi
    return
  }
  if (!dragOn.value) return
  const dx = e.clientX - startX
  const dy = e.clientY - startY
  if (!moved && Math.hypot(dx, dy) > 4) moved = true
  if (moved) {
    cam.x = startCamX + dx
    cam.y = startCamY + dy
  }
}

function onUp(e: PointerEvent) {
  pointers.delete(e.pointerId)
  if (pointers.size < 2) pinch = null
  if (pointers.size > 0) return
  dragOn.value = false
  if (moved) {
    // pointerup 之后紧跟的 click 是拖动的尾巴，不能当成选目标
    suppressClick = true
    setTimeout(() => { suppressClick = false }, 300)
  }
}

/** HUD 会随窗口宽度换行，高度不固定：量出来写进 --hud-h，全屏地图才刚好铺到视口底 */
function syncHudVar() {
  const hud = document.querySelector('.hud') as HTMLElement | null
  const h = hud ? hud.offsetHeight : 0
  if (h) document.documentElement.style.setProperty('--hud-h', h + 'px')
}

function onResize() {
  syncHudVar()
  fit()
}

onMounted(() => {
  syncHudVar()
  fit()
  window.addEventListener('resize', onResize)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onUp)
})
// 进 / 出对局或换房后布局变了：等 DOM 更新完再复位
watch([inMatch, () => game.value.roomId], () => nextTick(() => requestAnimationFrame(() => { syncHudVar(); fit() })))

// ---------------------------------------------------------------- 棋盘内容
const moveAction = computed(
  () => myActions.value.find((a) => a.name === 'MoveC2S' || a.name === 'ChoiceDirectionC2S') || null,
)

/**
 * 地图上的待处理徽标：右侧操作台已经拿掉，入口收在这里。
 * 战斗四协议不进徽标：应战 / 闪避 / 战斗掷骰在底部快捷区，
 * 战斗出牌改成从底部手牌拖到棋盘上，也不再弹窗。
 */
const BATTLE_PROTO = new Set([
  'AskBattleC2S', 'BattleChoiceC2S', 'BattleThrowDiceC2S', 'BattleUseCardC2S',
])
const todo = computed(() => myActions.value.filter((a) => !BATTLE_PROTO.has(a.name)))
const todoTitle = computed(() => (todo.value.length ? actionMeta(todo.value[0].name).title : ''))
/** pending 空 + 轮到我：还能补一条掷骰（服务端要等用牌窗口处理完才下发） */
const canThrow = computed(() => {
  // 战斗协议仍算 pending：只是不进徽标，不能让徽标变成「掷骰」
  if (myActions.value.length || !Number(game.value.roomId || 0)) return false
  const cur = Number(game.value.curPlayerId || 0)
  return !cur || cur === Number(game.value.myPlayerId || 0)
})

const cands = computed(() => {
  const a = moveAction.value
  if (!a) return []
  // 服务端 direction 权威（0 号出生点也合法）：有就只高亮这一格
  const dir = a.data?.direction
  return moveCandidates(game.value, mePlayer.value, dir == null ? null : Number(dir), store.directionBreak)
})

/** 选中卡 / 技能后的合法目标：青色圈（地块 + 候选单位所在格） */
const aim = computed(() => aimNodeIds(activeAbility.value))
const aimUnits = computed(() => new Set(unitCandidates(activeAbility.value).map((u) => u.id)))
const aimNodes = computed(() => new Set(nodeCandidates(activeAbility.value)))

// 移动窗口结束（pending 消失）= 本次移动结束，方向突破标记失效
watch(moveAction, (a) => {
  if (a) return
  store.directionBreak = false
  moveArmed.value = -1
})

watch(
  [game, cands, aim, () => store.targetNodes.join(','), () => store.targets.join(',')],
  ([g, c, a]) => {
    const sig = boardSignature(g, c, store.targetNodes, store.targets, a)
    // 坐标 / 棋子 / 手牌 / 已选地块没变就别换 innerHTML：1.2s 轮询会把鼠标下的光圈抽掉
    if (sig === lastSig.value) return
    lastSig.value = sig
    svgHtml.value = renderBoardSvg(g, c, store.targetNodes, store.targets, a)
  },
  { immediate: true },
)

/** 当前站在这一格上的活单位（玩家 + 怪物） */
function unitsOnNode(node: number): TargetUnitLite[] {
  return targetUnits(game.value).filter((u) => Number(u.nodeId) === node && !u.dead)
}

/** 点不动时给一句具体原因（距离 / 关系 / 释放前提） */
function pickWhy(ab: AbilityCondition, units: TargetUnitLite[]): string {
  if (ab.presence && !presenceOk(ab.presence)) {
    return ab.name + '：需要 ' + ab.presence.range + ' 格内有' + relationName(ab.presence.relation)
  }
  if (ab.units && ab.units.max !== 0) {
    if (!units.length) return ab.name + '：这一格没有可选的' + relationName(ab.units.relation)
    return unitPickError(ab, units[0]) || ab.name + '：这里的单位不能选'
  }
  if (ab.nodes) {
    // 植物建筑卡有槽位约束：点到的格子没有 LandBuilding 槽位时，说清楚是哪一条不满足
    return ab.name + '：' + (ab.nodes.land === 'buildable'
      ? '这一格没有建筑槽位，只能放在可建造地块上'
      : '这个地块不能作为目标' + (ab.range != null ? '（' + ab.range + ' 格内）' : ''))
  }
  return ab.name + '：不需要选目标，直接按右下角「打出 / 释放」'
}

function onSvgClick(e: MouseEvent) {
  // 刚拖过地图：这一下是松手的尾巴，不做选择
  if (suppressClick) { suppressClick = false; return }
  const target = e.target as Element | null
  // 棋子 / 怪物都渲染了 data-node：点它们就等于点脚下的地块
  const token = target?.closest?.('.p-token, .monster') as Element | null
  const nodeEl = target?.closest?.('.node') as Element | null
  // 0 号出生点也是合法地块（data-node="0"）：没有属性才算没点到，不能拿 !node 判断
  const rawNode = (token && token.getAttribute('data-node')) || (nodeEl && nodeEl.getAttribute('data-node'))
  if (rawNode == null || rawNode === '') return
  const node = Number(rawNode)
  if (!Number.isFinite(node)) return
  // 移动窗口：点粉色圈里的格子直接走 / 选方向。
  // 例外：这一格上有活单位（最常见的是想点怪物 / 追击目标）时，第一下只选中单位，
  // 再点同一格才移动过去 —— 怪物的可点区域只有半径 20 的圆盘，圆盘外到候选圈之间
  // 会命中 .node.cand 直接发 MoveC2S，老逻辑看起来就是「点怪物，人物瞬移过去」。
  // 棋子（.p-token）/ 怪物（.monster）是 .node 的兄弟节点、不在格子里，点它们时
  // nodeEl 为空 —— 所以候选格必须用 data-node 对照 cands 判断，只看 .node.cand 的话
  // 「目标格上站着单位」就永远只能在选目标、发不出移动。
  const mv = moveAction.value
  if (mv) {
    const isCand = cands.value.includes(node)
    const units = unitsOnNode(node)
    if (isCand) {
      if (units.length && moveArmed.value !== node) {
        moveArmed.value = node
        toggleNodeTargets(node, units.map((u) => u.id))
        toast('已选中这一格上的单位；要移动过去请再点一次这一格')
        return
      }
      if (pendingClick.value) return
      pendingClick.value = true
      const action = mv.name === 'ChoiceDirectionC2S' ? 'choiceDirection' : 'move'
      act({ action, direction: node }).finally(() => { pendingClick.value = false })
      return
    }
    if (token) {
      // 不在候选里：点棋子 / 怪物只做目标选中，绝不发移动
      toggleNodeTargets(node, units.map((u) => u.id))
      return
    }
    toast('这一步先选方向：点棋盘上粉色虚线圈的格子')
    return
  }

  const ab = activeAbility.value
  const units = unitsOnNode(node)
  // 选中卡 / 技能时：按释放条件表拦非法目标（青色圈 = 合法）
  if (ab && ab.use === 'normal') {
    const wantsNode = !!ab.nodes
    const wantsUnit = !!ab.units && ab.units.max !== 0
    const nodeOk = wantsNode && aimNodes.value.has(node)
    const allowed = wantsUnit ? units.filter((u) => aimUnits.value.has(u.id)) : []
    if (!nodeOk && !allowed.length) {
      toast(pickWhy(ab, units))
      return
    }
    // 这一格同时满足地块和单位就两块都收；只满足一边就只收那一边（如单体伤害只收怪物）
    toggleNodeTargets(node, allowed.map((u) => u.id), nodeOk)
    return
  }
  // 没举牌（转账 / 待处理协议）：地块 + 格上的敌人 / 友方 / 怪物一起选；再点同一格整体取消
  toggleNodeTargets(node, units.map((u) => u.id))
}

function exitRoom() {
  clearSelection()
  act({ action: 'exitRoom', exitType: 3 })
}
</script>

<template>
  <div ref="box" class="board-box" :class="{ 'board-full': inMatch }">
    <!-- 地图画布：拖动平移、滚轮 / 双指缩放；点击分发在 svg 上 -->
    <div
      class="board-viewport"
      :class="{ grabbing: dragOn }"
      @pointerdown="onDown"
      @wheel.prevent="onWheel"
    >
      <div class="board-stage" :style="stageStyle">
        <svg viewBox="0 0 1000 1000" @click="onSvgClick" v-html="svgHtml" />
      </div>
    </div>

    <!-- 对局中：手牌 / 技能 / 主按钮由父级塞进地图里（全屏地图上的浮层） -->
    <div v-if="inMatch" class="board-ui"><slot /></div>

    <!-- 左上角友方角色：点一行 = 在地图上点这个角色（转账 / 选目标通用），选中后视角跟过去 -->
    <AllyPanel @focus="focusNode" />

    <!-- 出牌区：大块投放区；需要选单位时列出所有敌人 / 友方，点中视角跟过去 -->
    <PlayZone v-if="inMatch" @focus="focusNode" />

    <BoardCenter />

    <!-- 待处理入口：下发需要回应的协议时在这里亮，点开就是地图上的弹窗（弹窗开着时徽标让位） -->
    <button
      v-if="todo.length && !store.actionOpen" type="button" class="board-todo"
      title="打开待处理弹窗"
      @click="store.actionOpen = true"
    >
      <span class="bt-dot" />待处理 · {{ todoTitle }}
      <span v-if="todo.length > 1" class="bt-n">{{ todo.length }}</span>
    </button>
    <button
      v-else-if="canThrow" type="button" class="board-todo throw"
      title="轮到你了，掷骰推进回合"
      @click="act({ action: 'throwDice' })"
    >
      <span class="bt-dot" />掷骰
    </button>

    <!-- 右上角缩放：手机上没滚轮，这里补 ＋ / － / 复位 -->
    <div class="board-zoom">
      <button type="button" title="放大" @click="zoomBy(1.25)">＋</button>
      <button type="button" title="缩小" @click="zoomBy(0.8)">－</button>
      <button type="button" class="bz-fit" title="复位视图（对局中铺满宽度）" @click="fit">复位</button>
    </div>

    <!-- 右上角：战况 / 日志 / 退出（右侧操作台拿掉后入口收到地图上） -->
    <div v-if="inMatch" class="board-tools">
      <button
        type="button" :class="{ on: store.statsOpen }"
        title="战况 / 玩家列表悬浮窗（可拖动）"
        @click="store.statsOpen = !store.statsOpen"
      >战况</button>
      <button
        type="button" :class="{ on: store.logOpen }"
        title="对局日志悬浮窗（可拖动）"
        @click="store.logOpen = !store.logOpen"
      >日志</button>
      <button type="button" class="danger" title="退出当前房间" @click="exitRoom">退出</button>
    </div>
  </div>
  <MapLegend v-if="!inMatch" />
</template>
