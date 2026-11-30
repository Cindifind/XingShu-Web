<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { toast } from '../api'
import { abilityOfCard, cardNameOf } from '../domain/catalog'
import { abilityUseError } from '../domain/abilityRules'
import { cardArt, cardStyle } from '../domain/art'
import {
  battleCards, battleCostOfCard, battlePointLeft, battlePointText, battleSide, battleView,
  canBattlePlay, cards, castWin, clearSelection, pickCard, playBattleCard, pveBattle,
  releaseSelected, selectedCard,
} from '../domain/selection'
import { store } from '../store'
import type { HandCard } from '../types'

/**
 * 手牌：官方客户端那种扇形展开（居中、两边低）。
 *
 * <p>普通回合：点一下是选中 → 棋盘上点单位 / 格子选目标 → 再点同一张卡（或右下角圆钮「打出」）
 * 才发 UseEffectCardC2S；把卡面拖到地图上方那块「出牌区」松手也算打出。
 *
 * <p>战斗回合：底部**直接换成战斗牌**——攻击方只看攻击牌（cardType=1），
 * 被攻击（防御方）只看防御牌（cardType=2）。出牌方式是把卡面**拖到出牌区松开**，
 * 发 BattleUseCardC2S；也可以点选后按右下角「打出」。不再有单独的战斗出牌页面。
 * 拖到别处（包括拖回手牌）松手 = 不出牌；拖回手牌同时放下选中的卡。
 *
 * <p>卡面就是客户端那张 UT_HandCard_<cardId>（由 tools/build_web_art.py 压成 webp），
 * 缺图时退回文字牌。扇形的角度按张数收放：张数多就排密一点，别把两边甩出屏幕。
 */
const canPlay = computed(() => (battleView.value ? canBattlePlay.value : !!castWin.value))
/** 战斗时只摆战斗牌，普通回合摆全部手牌 */
const shown = computed<HandCard[]>(() => (battleView.value ? battleCards.value : cards.value))

const emptyText = computed(() => {
  if (!battleView.value) return '没有手牌'
  return battleSide.value === 'attacker' ? '没有可打出的攻击牌' : '没有可打出的防御牌'
})

/** 扇形中间那条状态标签（战斗态优先） */
const barText = computed(() => {
  if (battleView.value) {
    const what = battleSide.value === 'attacker' ? '攻击牌' : '防御牌'
    if (pveBattle.value) {
      if (battlePointLeft.value <= 0) return what + ' · 点数已用完，按「出牌完毕」推进'
      const on = selectedCard.value
      if (on) return '已选《' + nameOf(on) + '》· ' + battlePointText.value + ' · 拖到上方「出牌区」'
      return what + ' ' + battleCards.value.length + ' 张 · ' + battlePointText.value + ' · 还能继续出'
    }
    if (!canBattlePlay.value) return what + ' · 本场已出过牌'
    const on = selectedCard.value
    if (on) return '已选《' + nameOf(on) + '》· 拖到上方「出牌区」或按「打出」'
    return what + ' ' + battleCards.value.length + ' 张 · 拖到上方「出牌区」出牌'
  }
  return ''
})

/** 相邻两张的角度差：牌越多越密，整扇跨度控制在 40° 以内 */
const step = computed(() => {
  const n = shown.value.length
  if (n <= 2) return 0
  if (n <= 4) return 7
  if (n <= 6) return 6
  return 5
})

function slotStyle(i: number) {
  const n = shown.value.length
  const d = i - (n - 1) / 2
  return {
    // 外层只负责旋转（transform-origin 在卡片下方远处），中间那张是 0°
    '--a': d * step.value + 'deg',
    zIndex: i + 1,
  }
}

function nameOf(c: HandCard) {
  return c.name || cardNameOf(c.cardId) || '未收录'
}

function isOn(c: HandCard) {
  return Number(selectedCard.value?.uniqueId || 0) === Number(c.uniqueId || 0)
}

/** 卡面角标：战斗态显示战斗消耗（PVE 点数），普通回合显示用牌费用 */
function badgeOf(c: HandCard): number | null {
  if (battleView.value) {
    const bc = battleCostOfCard(c)
    return bc > 0 ? bc : (c.cost ?? null)
  }
  return c.cost ?? null
}

/** 这张牌现在能不能打（战斗态 = 属于战斗牌、本场还能出、PVE 点数够） */
function playable(c: HandCard) {
  if (battleView.value) {
    if (!canBattlePlay.value) return false
    if (!battleCards.value.some((x) => Number(x.uniqueId) === Number(c.uniqueId))) return false
    // PVE：这张牌自己的点数也要够，不够就置灰（点它仍会走 pickCard 给原因）
    return !pveBattle.value || battleCostOfCard(c) <= battlePointLeft.value
  }
  if (!castWin.value) return false
  // 释放条件表说这张牌现在用不了（战斗牌 / 反制牌 / PVP 专用 …）就置灰
  return !abilityUseError(abilityOfCard(c.cardId))
}

function titleOf(c: HandCard) {
  if (isOn(c)) {
    return battleView.value
      ? '再点一下直接打出（或拖到上方「出牌区」松手）'
      : '已选中：拖到上方「出牌区」松手打出，或按右下角「打出」；Esc / 「取消」放下'
  }
  if (battleView.value) {
    if (!canBattlePlay.value) {
      return pveBattle.value
        ? '本场战斗资源点数已用完：按右下角「出牌完毕」'
        : '本场战斗你已经出过牌：按右下角「出牌完毕」'
    }
    if (pveBattle.value) {
      const need = battleCostOfCard(c)
      if (need > battlePointLeft.value) {
        return '这张牌要 ' + need + ' 点，本场只剩 ' + battlePointLeft.value + ' 点'
      }
      return '消耗 ' + need + ' 点（' + battlePointText.value + '）：拖到上方「出牌区」松手 = 打出'
    }
    return '拖到上方「出牌区」松手 = 打出；点一下 = 选中'
  }
  if (!canPlay.value) return '现在不是出牌窗口（等服务端下发 UseEffectCardC2S）'
  const why = abilityUseError(abilityOfCard(c.cardId))
  if (why) return nameOf(c) + '：' + why
  return '点一下选中，棋盘上点单位 / 格子选目标，再确认打出；也可直接拖到上方「出牌区」'
}

// ------------------------------------------------------------------ 拖动出牌

/** 手牌根节点：判「拖回手牌」用 */
const rootEl = ref<HTMLElement | null>(null)
const ghost = reactive({
  on: false,
  x: 0,
  y: 0,
  /** 在棋盘上方的「出牌区」上方：这里松手才打出 */
  over: false,
  /** 拖回手牌区：这里松手 = 不打出 */
  back: false,
  card: null as HandCard | null,
})

let downX = 0
let downY = 0
let downUid = 0
let moved = false
let suppressClick = false

function zoneEl() {
  return document.querySelector('.play-zone') as HTMLElement | null
}

function inside(el: HTMLElement | null, x: number, y: number) {
  if (!el) return false
  const r = el.getBoundingClientRect()
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
}

/** 只有地图上方那块「出牌区」才算打出；其它位置（含拖回手牌）都不发 */
function inZone(x: number, y: number) {
  return inside(zoneEl(), x, y)
}

function inHand(x: number, y: number) {
  return inside(rootEl.value, x, y)
}

function onDown(e: PointerEvent, c: HandCard) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  // 不能打的牌不启动拖动：点击仍会走 pickCard 给出原因
  if (!playable(c)) return
  downX = e.clientX
  downY = e.clientY
  downUid = Number(c.uniqueId) || 0
  moved = false
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}

function onMove(e: PointerEvent) {
  if (!downUid) return
  const dx = e.clientX - downX
  const dy = e.clientY - downY
  if (!moved && Math.hypot(dx, dy) < 6) return
  if (!moved) {
    moved = true
    const c = shown.value.find((x) => Number(x.uniqueId) === downUid) || null
    if (!c) { cleanup(); return }
    ghost.card = c
    ghost.on = true
    document.body.classList.add('card-dragging')
  }
  ghost.x = e.clientX
  ghost.y = e.clientY
  const over = inZone(e.clientX, e.clientY)
  ghost.back = !over && inHand(e.clientX, e.clientY)
  if (over !== ghost.over) {
    ghost.over = over
    zoneEl()?.classList.toggle('hot', over)
  }
}

function onUp(e: PointerEvent) {
  const c = ghost.card
  const wasMoved = moved
  const drop = wasMoved && !!c && inZone(e.clientX, e.clientY)
  const backHome = wasMoved && !!c && inHand(e.clientX, e.clientY)
  cleanup()
  if (wasMoved) {
    // 拖动是 pointerdown → pointerup 同一按钮时浏览器还会补一个 click：吃掉它
    suppressClick = true
    window.setTimeout(() => { suppressClick = false }, 350)
  }
  if (backHome) {
    // 拖回手牌 = 不打出；如果拖动的是当前举着的牌，顺手放下
    if (Number(store.selectedCardUid) === Number(c?.uniqueId || 0)) clearSelection()
    toast('已放回手牌，未打出')
    return
  }
  if (!drop || !c) {
    // 松手位置既不是出牌区也不是手牌：不发送，提示正确手势
    if (wasMoved) toast('要拖到上方「出牌区」松手才会打出')
    return
  }
  if (battleView.value) {
    playBattleCard(c)
  } else {
    // 普通牌：用当前已选目标直接发 UseEffectCardC2S（拖到出牌区 = 「确认打出」）
    store.selectedCardUid = c.uniqueId
    releaseSelected()
  }
}

function onCancel() {
  cleanup()
}

function cleanup() {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onCancel)
  const z = zoneEl()
  if (z) z.classList.remove('hot')
  document.body.classList.remove('card-dragging')
  ghost.on = false
  ghost.over = false
  ghost.back = false
  ghost.card = null
  downUid = 0
  moved = false
}

function onClick(c: HandCard) {
  if (suppressClick) { suppressClick = false; return }
  pickCard(c)
}

onBeforeUnmount(cleanup)
</script>

<template>
  <section ref="rootEl" class="hand hand-fan-box">
    <div v-if="shown.length" class="hand-fan">
      <div v-for="(c, i) in shown" :key="c.uniqueId" class="fan-slot" :style="slotStyle(i)">
        <button
          type="button"
          class="hand-card"
          :class="{ ok: canPlay, art: !!cardArt(c.cardId), on: isOn(c), locked: !playable(c) }"
          :style="cardStyle(c.cardId)"
          :title="titleOf(c)"
          @pointerdown="onDown($event, c)"
          @click="onClick(c)"
        >
          <span v-if="badgeOf(c) != null" class="hc-cost">{{ badgeOf(c) }}</span>
          <span v-if="battleView" class="hc-type">{{ battleSide === 'attacker' ? '攻' : '防' }}</span>
          <span class="hc-name">{{ nameOf(c) }}</span>
          <span class="hc-id">#{{ c.cardId }}</span>
          <span v-if="c.temp" class="hc-temp">临时</span>
          <span v-if="isOn(c)" class="hc-sel">选中</span>
        </button>
      </div>
    </div>
    <span v-else class="hand-empty">{{ emptyText }}</span>

    <span v-if="battleView" class="fan-hint" :class="{ on: canBattlePlay, battle: true }">
      {{ barText }}
    </span>
    <span v-else-if="!canPlay && shown.length" class="fan-hint">未开窗</span>
    <span v-else-if="selectedCard" class="fan-hint on">
      已选中《{{ nameOf(selectedCard) }}》· 拖到「出牌区」或按「打出」
    </span>

    <!-- 跟随指针的幽灵卡：拖到上方「出牌区」松手就出牌；拖回手牌不打出 -->
    <Teleport to="body">
      <div
        v-if="ghost.on && ghost.card"
        class="card-ghost"
        :class="{ over: ghost.over, back: ghost.back }"
        :style="{ left: ghost.x + 'px', top: ghost.y + 'px' }"
      >
        <div class="cg-card" :style="cardStyle(ghost.card.cardId)">
          <span v-if="badgeOf(ghost.card) != null" class="cg-cost">{{ badgeOf(ghost.card) }}</span>
          <span class="cg-name">{{ nameOf(ghost.card) }}</span>
        </div>
        <span class="cg-tip">{{ ghost.over ? '松手打出' : ghost.back ? '松开取消，不打出' : '拖到上方「出牌区」' }}</span>
      </div>
    </Teleport>
  </section>
</template>
