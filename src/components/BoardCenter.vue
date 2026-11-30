<script setup lang="ts">
import { computed } from 'vue'
import { game } from '../store'
import { hasRealLayout } from '../domain/board'

/**
 * 棋盘中心面板：回合数、上次骰子、当前行动者、格子数 / 地图 key。
 * 有真实坐标的图会铺满画布，这里让路到左上角（.corner），否则盖住棋盘。
 */
const g = game
const real = computed(() => hasRealLayout(game.value))
/** 没有落点时 SVG 里已经写了「等待服务器下发棋盘…」，这里再盖上回合数会叠字 */
const hasLands = computed(() => (game.value.lands || []).length > 0)
const dice = computed(() => game.value.lastDice)
const turn = computed(() => {
  const cur = game.value.curPlayerId
  return (game.value.players || []).find((p) => p.id === cur)
})
const turnText = computed(() => (turn.value ? '轮到 ' + turn.value.nick : ''))
const nodesText = computed(() => {
  const me = (game.value.players || []).find((p) => p.isSelf)
  return (game.value.lands || []).length + ' 格' +
    (game.value.mapKey ? ' · ' + game.value.mapKey : '') +
    (me ? ' · 我在 ' + me.nodeId : '')
})
</script>

<template>
  <div v-if="hasLands" class="center" :class="{ corner: real }">
    <div class="round">第 {{ g.round || 0 }} 回合</div>
    <div v-if="dice && dice.playerId" class="dice">{{ (dice.vals || []).join(' + ') }} = {{ dice.point }} 点</div>
    <div class="turn">{{ turnText }}</div>
    <div class="nodes">{{ nodesText }}</div>
  </div>
</template>
