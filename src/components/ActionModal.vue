<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { game, myActions, store } from '../store'
import { actionMeta } from '../domain/actionMeta'
import ActionBlock from './ActionBlock.vue'
import Btn from './Btn.vue'

/**
 * 待处理弹窗：服务端下发需要我回应的协议时，直接弹在地图上方。
 *
 * <p>以前这些表单摆在右侧操作台「待处理」一整块里，既占版面又要自己去找；
 * 现在下发即弹出、处理完（pending 变了 / 空了）自动收起，关掉后还能点地图顶部的
 * 「待处理」徽标、或右下角主圆钮重开。
 *
 * <p>两类不自动弹：
 * <ul>
 *   <li>MoveC2S / ChoiceDirectionC2S —— 在棋盘上点粉色虚线圈，弹窗只会挡住棋盘；</li>
 *   <li>战斗四协议（应战 / 闪避 / 战斗掷骰 / 战斗出牌）—— 快捷动作在底部操作栏，
 *       出牌改成从底部手牌拖到棋盘上，不再有单独的战斗出牌页面。</li>
 * </ul>
 * 弹窗本身也不带遮罩、不锁页面：用牌窗口里照样能点手牌、点棋盘选目标。
 */
const list = computed(() => myActions.value)
const state = computed(() => Number(game.value.state || 0))
const inMatch = computed(() => state.value === 25)

/** 战斗协议：不自动弹窗（底部快捷区 / 拖牌处理） */
const BATTLE_PROTOS = new Set([
  'AskBattleC2S', 'BattleChoiceC2S', 'BattleThrowDiceC2S', 'BattleUseCardC2S',
])

const idx = ref(0)
const a = computed(() => list.value[Math.min(idx.value, Math.max(0, list.value.length - 1))] || null)
const meta = computed(() => actionMeta(a.value?.name || ''))

/** 这一批待处理的身份：网关不下发 sn，用协议名 + 参数摘要判断换没换 */
const sig = computed(() =>
  list.value
    .map((x) => (x.name || '') + '#' + Number(x.playerId || 0) + ':' + JSON.stringify(x.data || {}))
    .join('|'))

/** 关掉时记下的批次：同一批不再自动弹，等下一批（或用户自己点徽标） */
const dismissed = ref('')

watch(sig, (s) => {
  idx.value = 0
  if (!s) {
    store.actionOpen = false
    return
  }
  const names = list.value.map((x) => x.name)
  const onlyBoard = names.every((n) =>
    n === 'MoveC2S' || n === 'ChoiceDirectionC2S' || BATTLE_PROTOS.has(n))
  if (onlyBoard) {
    // 战斗 / 移动都不需要弹窗：已经开着的旧弹窗也收起来，别挡住棋盘
    store.actionOpen = false
    return
  }
  if (s === dismissed.value) return
  store.actionOpen = true
}, { immediate: true })

// 离开对局（结算 / 退房）：不留下一个过期的弹窗
watch(inMatch, (v) => { if (!v) store.actionOpen = false }, { immediate: true })

function close() {
  dismissed.value = sig.value
  store.actionOpen = false
}

// ---- 常驻掷骰：pending 里还没有 ThrowDiceC2S 时也能推进回合
const throwInfo = computed(() => {
  if (list.value.some((x) => x.name === 'ThrowDiceC2S')) return null
  const cur = Number(game.value.curPlayerId || 0)
  const cp = cur ? (game.value.players || []).find((p) => p.id === cur) : null
  const myTurn = !cur || cur === Number(game.value.myPlayerId || 0)
  const blocker = list.value[0]
  const ok = myTurn && !blocker
  let why = ''
  if (blocker) why = '先处理「' + actionMeta(blocker.name).title + '」，处理完服务端才下发掷骰'
  else if (!myTurn) why = '当前行动：' + (cp ? (cp.nick || cp.id) : cur) + '（不是你）'
  return { ok, why }
})

const lastErr = computed(() => game.value.lastError || null)
</script>

<template>
  <section v-if="inMatch && store.actionOpen && a" class="amodal" :class="'tone-' + meta.tone">
    <header class="amodal-head">
      <span class="ico" :class="meta.tone">{{ meta.icon }}</span>
      <b class="amodal-title">{{ meta.title }}</b>
      <span class="amodal-proto">{{ a.name }}</span>
      <span class="spacer" />
      <span v-if="list.length > 1" class="amodal-count">{{ idx + 1 }} / {{ list.length }}</span>
      <button
        type="button" class="amodal-x"
        title="收起弹窗（地图顶部的「待处理」徽标可重开）"
        @click="close"
      >×</button>
    </header>

    <div v-if="list.length > 1" class="amodal-tabs">
      <button
        v-for="(x, i) in list" :key="i + ':' + x.name"
        type="button" :class="{ on: i === idx }"
        @click="idx = i"
      >{{ actionMeta(x.name).title }}</button>
    </div>

    <div class="amodal-body">
      <ActionBlock :a="a" />

      <p v-if="lastErr && lastErr.err" class="amodal-err">
        上一次 {{ lastErr.proto || '请求' }} 被服务端拒绝：err={{ lastErr.err }}{{ lastErr.msg ? '（' + lastErr.msg + '）' : '' }}
      </p>

      <div v-if="throwInfo" class="amodal-throw">
        <Btn
          :payload="{ action: 'throwDice' }"
          :primary="throwInfo.ok"
          :ghost="!throwInfo.ok"
          :disabled="!throwInfo.ok"
        >掷骰（当前回合）</Btn>
        <p v-if="throwInfo.why" class="hint">{{ throwInfo.why }}</p>
      </div>
    </div>
  </section>
</template>
