<script setup lang="ts">
import { computed } from 'vue'
import { game, mePlayer, store } from '../store'
import { heroLabel } from '../domain/catalog'
import { heroArt } from '../domain/art'
import { STATE_TEXT } from '../domain/lands'

/**
 * 顶部 HUD：把原来 10 格仪表盘压成一条游戏状态栏。
 *
 * <p>谁是「我」、多少血、多少钱、第几回合、上一次骰子 —— 这几项在对局里要一直看得见；
 * 地图名 / 房间号 / 连接详情这类低频信息退到小字，鼠标悬停能看到完整内容。
 */
const props = defineProps<{
  connLine: string
  phase: string
  phaseText: string
  live: boolean
  gateHref: string
}>()

const me = computed(() => mePlayer.value)
const g = game
const nick = computed(() => me.value?.nick || store.view?.nick || '未入局')
const hero = computed(() => heroLabel(me.value?.heroId))
/** 头像直接用客户端英雄立绘（裁到头部），没立绘时退回名字首字 */
const avatarArt = computed(() => heroArt(me.value?.heroId))
const avatarStyle = computed(() =>
  avatarArt.value ? { backgroundImage: 'url("' + avatarArt.value + '")' } : undefined)
const initial = computed(() => {
  const h = hero.value
  if (h && h !== '—') return h.slice(0, 1)
  const n = nick.value
  return n && n !== '未入局' ? n.slice(0, 1) : '星'
})
/** 英雄 · 房间 · 模式；一项都没有时明说未进房间 */
const roleText = computed(() => {
  const parts: string[] = []
  const h = hero.value
  if (h && h !== '—') parts.push(h)
  if (g.value.roomId) parts.push('#' + g.value.roomId)
  // 观战码：对局开始后才有，放在房号后面，人类看顶部就知道怎么观战
  if (g.value.watchCode) parts.push('观战码 ' + g.value.watchCode)
  if (g.value.modeName) parts.push(g.value.modeName)
  return parts.length ? parts.join(' · ') : '未进房间'
})

const hp = computed(() => Number(me.value?.hp || 0))
const maxHp = computed(() => Number(me.value?.maxHp || 0) || hp.value)
const hpPct = computed(() =>
  maxHp.value > 0 ? Math.max(0, Math.min(100, (hp.value / maxHp.value) * 100)) : 0)
const lowHp = computed(() => hpPct.value > 0 && hpPct.value <= 30)

const gold = computed(() => Number(me.value?.gold || 0))
const dice = computed(() => {
  const d = game.value.lastDice
  if (!d || !d.playerId) return ''
  return (d.vals || []).join('+') + ' = ' + d.point
})
const stateText = computed(() => STATE_TEXT[Number(game.value.state || 0)] || '')
const badgeCls = computed(() => ({
  on: props.phase === 'connected',
  err: props.phase === 'error',
  wait: props.phase !== 'connected' && props.phase !== 'error',
}))
</script>

<template>
  <header class="hud">
    <div class="hud-who" :title="connLine">
      <div class="avatar" :class="{ art: !!avatarArt }" :style="avatarStyle">
        <template v-if="!avatarArt">{{ initial }}</template>
      </div>
      <div class="who-text">
        <div class="nick">{{ nick }}</div>
        <div class="role">{{ roleText }}</div>
      </div>
    </div>

    <div class="hud-bars">
      <template v-if="me">
        <div class="hpbar" :class="{ low: lowHp }" :title="'血量 ' + hp + ' / ' + maxHp">
          <i :style="{ width: hpPct + '%' }" />
          <span>HP {{ hp }}<template v-if="maxHp">/{{ maxHp }}</template></span>
        </div>
        <div class="pill gold" title="金币"><b>{{ gold }}</b><em>金</em></div>
        <div class="pill" title="回合数">第 <b>{{ g.round || 0 }}</b> 回合</div>
        <div v-if="dice" class="pill dice" title="上一次骰子">骰 {{ dice }}</div>
      </template>
      <div v-else class="pill">未进房间 · 在中间的卡片里选个模式建房</div>
    </div>

    <span class="spacer" />

    <span class="hud-conn">{{ connLine }}</span>
    <span class="badge" :class="{ on: live, wait: !live }">{{ live ? '推送' : '轮询' }}</span>
    <span class="badge" :class="badgeCls">{{ stateText || phaseText }}</span>
    <a class="link" :href="gateHref">网关</a>
  </header>
</template>
