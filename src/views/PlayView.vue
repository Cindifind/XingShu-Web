<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { api, setRefreshHook, toast } from '../api'
import { game, myActions, pruneTargets, store } from '../store'
import { live, startLive, stopLive } from '../live'
import { ensureCatalogs } from '../domain/catalog'
import { mapSceneArt } from '../domain/art'
import { battleView, castWin, clearSelection } from '../domain/selection'
import { PHASE_TEXT } from '../domain/lands'
import ToastHost from '../components/ToastHost.vue'
import HudBar from '../components/HudBar.vue'
import GameBoard from '../components/GameBoard.vue'
import ActionPanel from '../components/ActionPanel.vue'
import ActionModal from '../components/ActionModal.vue'
import ActionDock from '../components/ActionDock.vue'
import FloatWindow from '../components/FloatWindow.vue'
import StatGrid from '../components/StatGrid.vue'
import PlayerList from '../components/PlayerList.vue'
import GameLog from '../components/GameLog.vue'

/**
 * 对局页（原 play_ui.html）。
 *
 * <p>版式只有三层：顶部 HUD（我是谁 / 血量 / 金币 / 回合）→ 画面正中一张**大卡片**
 * （对局中放地图横幅 + 棋盘 + 操作台，局外操作台撑满整屏）→ 底部操作栏（扇形手牌居中、
 * 技能圆 + 主操作圆钮在右下角）。
 *
 * <p>出牌 / 放技能仍走「选中 → 选目标 → 确认」：确认按钮是右下角那个主圆钮，
 * 也可以再点一次卡面 / 技能圆直接发。战况、玩家、日志不占版面，收在可拖动的悬浮窗里。
 * 服务端下发需要回应的协议时直接在地图上弹窗（ActionModal），右侧操作台不再摆待处理表单。
 * 对局中地图铺满整屏、可以拖动缩放，右侧操作台整块不渲染（局外建房才用）。
 */
const connLine = ref('正在读取状态…')

/** 构建产物在 /app/ 下，所以链接必须带上 base（dev 时 base 是 /） */
const gateHref = import.meta.env.BASE_URL + 'index.html'

const phase = computed(() => store.view?.phase || 'idle')
const phaseText = computed(() => PHASE_TEXT[phase.value] || phase.value)
const inRoom = computed(() => !!(store.view?.game && store.view.game.roomId))
const inMatch = computed(() => Number(game.value.state || 0) === 25)

/** 顶上的地图插画：客户端那张 UT_MapScene_<nnn>，没图就不占高度 */
const bannerArt = computed(() => mapSceneArt(game.value.mapKey))
const bannerStyle = computed(() =>
  bannerArt.value ? { backgroundImage: 'url("' + bannerArt.value + '")' } : undefined)
const mapTitle = computed(() => game.value.mapName || game.value.mapKey || '对局地图')
const mapSub = computed(() => [
  game.value.modeName,
  game.value.mapKey,
  game.value.round ? '第 ' + game.value.round + ' 回合' : '',
].filter(Boolean).join(' · '))
/** 网关按 lands 匹配客户端地图资源的命中率，太低时坐标不可信 */
const matchBadge = computed(() =>
  game.value.mapMatch ? Math.round(game.value.mapMatch * 100) + '%' : '')

// 用牌窗口一关（服务端已推进），手上举着的卡 / 技能就作废，避免对着失效窗口点「打出」
watch(castWin, (v) => { if (!v) clearSelection() })

// 进入 / 离开战斗出牌窗口：清掉上一窗口举着的牌（战斗牌和普通牌互不通用）
watch(battleView, () => clearSelection())

// 离开对局就把两个浮窗都收起（进对局不再自动弹日志：地图要留给棋盘，日志从右上角开）
watch(inMatch, (v) => {
  if (!v) {
    store.statsOpen = false
    store.logOpen = false
  }
}, { immediate: true })

let timer: ReturnType<typeof setInterval> | undefined
let lastPoll = 0

/** WS 是否还活着：open 且 4 秒内收到过消息，否则当断线 */
function liveOk() {
  return live.open && Date.now() - live.lastAt < 4000
}

async function refresh() {
  await ensureCatalogs()
  const v = await api<any>('/api/game')
  if (!v || !v.ok) {
    store.connError = (v && v.error) || '网关无响应'
    connLine.value = store.connError
    return
  }
  store.view = v
  store.connError = ''
  // 换房 / 单位离场后清掉过期目标，否则会把已不在本局的 id 发给服务端
  pruneTargets()
  const g = v.game || {}
  const title = [g.modeName, g.mapName].filter(Boolean).join(' · ')
  connLine.value = v.connected
    ? (v.nick || '') + ' · 账号 ' + (v.accountId || '') + (title ? ' · ' + title : '') +
      ' · ' + (v.roomStateText || '')
    : '未连接游戏服务器，请先回网关登录'
}

onMounted(() => {
  setRefreshHook(refresh)
  refresh()
  startLive()
  window.addEventListener('keydown', onKey)
  // 300ms 一看：长连接正常就完全不轮询；断线退回 1.2s 轮询 /api/game
  timer = setInterval(() => {
    if (store.busy || liveOk()) return
    if (Date.now() - lastPoll < 1200) return
    lastPoll = Date.now()
    refresh()
  }, 300)
})

/** Esc = 取消举起的手牌 / 技能和已选目标（按钮、拖回手牌同一套语义） */
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  const el = e.target as HTMLElement | null
  const tag = (el?.tagName || '').toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return
  if (!store.selectedCardUid && !store.selectedSkillId && !store.targets.length && !store.targetNodes.length) return
  clearSelection()
  toast('已取消当前选择')
}

onBeforeUnmount(() => {
  setRefreshHook(null)
  stopLive()
  window.removeEventListener('keydown', onKey)
  if (timer) clearInterval(timer)
})
</script>

<template>
  <HudBar
    :conn-line="connLine"
    :phase="phase"
    :phase-text="phaseText"
    :live="liveOk()"
    :gate-href="gateHref"
  />

  <main class="stage" :class="{ 'stage-lobby': !inRoom, 'stage-match': inMatch }">
    <section class="hub">
      <div v-if="inRoom" class="hub-main">
        <div v-if="bannerArt && !inMatch" class="map-banner">
          <div class="mb-art" :style="bannerStyle" />
          <div class="mb-veil" />
          <div class="mb-text">
            <b>{{ mapTitle }}</b>
            <span>{{ mapSub }}</span>
          </div>
          <span v-if="matchBadge" class="mb-badge">{{ matchBadge }}</span>
        </div>
        <GameBoard>
          <ActionDock v-if="inMatch" />
        </GameBoard>
        <div v-if="!inMatch" class="stage-tip">
          <template v-if="store.view?.note">{{ store.view.note }}</template>
          <template v-else-if="store.view?.waiting">{{ store.view.waiting }}</template>
          <template v-else>
            点粉色虚线圈的格子＝移动 / 选方向；点地块＝选目标；需要处理的操作会在地图上直接弹窗。
          </template>
        </div>
      </div>

      <!-- 局外（大厅 / 准备 / 选英雄 / 结算）才摆操作台；对局中所有操作都在地图上 -->
      <section v-if="!inMatch" class="console">
        <header class="console-head">
          <span class="ch-title">{{ inRoom ? '房间' : '大厅' }}</span>
          <span class="spacer" />
        </header>
        <div class="side-body"><ActionPanel /></div>
      </section>
    </section>
  </main>

  <!-- 局外（准备 / 选英雄 / 结算）底栏还在视口底部；对局中已经括进地图里了 -->
  <ActionDock v-if="inRoom && !inMatch" />

  <!-- 待处理：服务端下发需要回应的协议时直接弹在地图上（不锁页面，可收起） -->
  <ActionModal />

  <!-- 战况 / 日志：可拖动浮窗，位置各自记忆 -->
  <FloatWindow
    v-if="store.statsOpen" id="stats" title="战况" :w="400" corner="tr"
    @close="store.statsOpen = false"
  >
    <StatGrid />
    <section class="card">
      <h2>玩家</h2>
      <PlayerList />
    </section>
  </FloatWindow>
  <FloatWindow
    v-if="store.logOpen" id="log" title="对局日志" :w="460" corner="bl"
    @close="store.logOpen = false"
  >
    <div class="fw-log"><GameLog /></div>
  </FloatWindow>

  <ToastHost />
</template>
