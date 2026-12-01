<script setup lang="ts">
import { computed } from 'vue'
import { game, mePlayer } from '../store'
import { STATE_TEXT } from '../domain/lands'
import { heroLabel } from '../domain/catalog'

const cells = computed(() => {
  const g = game.value
  const me = mePlayer.value
  const dice = g.lastDice
  const list: Array<{ k: string; v: string | number; cls?: string }> = [
    { k: '房间', v: g.roomId ? '#' + g.roomId : '—' },
    // 观战码：Room.watchCode，对局开始后才下发
    { k: '观战码', v: g.watchCode || '—', cls: g.watchCode ? 'watch' : '' },
    { k: '模式', v: g.modeName || (g.mode ? '模式' + g.mode : '—') },
    { k: '状态', v: STATE_TEXT[g.state] ?? String(g.state) },
    { k: '回合', v: g.round || '—' },
    { k: '金币', v: me ? (me.gold as number) : '—', cls: 'gold' },
    { k: '血量', v: me ? (me.hp + '/' + (me.maxHp || me.hp)) : '—', cls: 'hp' },
    { k: '手牌', v: me ? ((me.cards || []).length + ' 张') : '—' },
    { k: '骰子', v: dice && dice.playerId ? (dice.vals || []).join('+') + '=' + dice.point : '—' },
    { k: '英雄', v: heroLabel(me && me.heroId) },
    { k: '地图', v: g.mapName || g.mapKey || '—' },
  ]
  return list
})
</script>

<template>
  <div class="stats">
    <div v-for="c in cells" :key="c.k" class="kv">
      <div class="k">{{ c.k }}</div>
      <div class="v" :class="c.cls">{{ c.v }}</div>
    </div>
  </div>
</template>
