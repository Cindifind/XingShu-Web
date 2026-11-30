<script setup lang="ts">
import { computed } from 'vue'
import { game } from '../store'
import { playerColor } from '../domain/lands'
import { heroNameOf } from '../domain/catalog'
import { heroArt } from '../domain/art'

/**
 * 玩家 / 怪物列表。
 *
 * <p>怪兽也是 Room.monsters 里的 Player：必须一起列出来，
 * 否则完全看不到场上还剩几只、分别在哪一格。
 *
 * <p>玩家头像用客户端英雄立绘，没立绘时退回颜色圆点。
 */
const rows = computed(() => {
  const g = game.value
  const out: Array<{
    key: string
    color: string
    face: string
    name: string
    meta: string
    tags: Array<{ text: string; cls?: string }>
    self: boolean
    heroTag?: boolean
  }> = []
  ;(g.players || []).forEach((p) => {
    const tags: Array<{ text: string; cls?: string }> = []
    if (p.heroId) tags.push({ text: heroNameOf(p.heroId) || String(p.heroId), cls: 'hero' })
    if (p.isBot) tags.push({ text: '机器人' })
    if (p.ready) tags.push({ text: '已准备', cls: 'ready' })
    if (p.id === g.curPlayerId) tags.push({ text: '行动中', cls: 'turn' })
    out.push({
      key: 'p' + p.id,
      color: playerColor(g, p.id),
      face: heroArt(p.heroId),
      name: (p.isSelf ? '我 · ' : '') + (p.nick || p.id),
      meta: 'HP ' + p.hp + ' · 金 ' + p.gold + ' · 格 ' + p.nodeId,
      tags,
      self: !!p.isSelf,
    })
  })
  ;(g.monsters || []).forEach((m) => {
    // nick 服务端不填，真名由网关从 gameCatalog 怪物表补在 name 里
    out.push({
      key: 'm' + m.id,
      color: '#ef4b6b',
      face: '',
      name: String(m.name || m.nick || m.heroName || '怪物'),
      meta: 'HP ' + m.hp + (m.maxHp ? '/' + m.maxHp : '') +
        (m.attack != null ? ' · 攻 ' + m.attack : '') +
        (m.defense != null ? ' · 防 ' + m.defense : '') + ' · 格 ' + m.nodeId,
      tags: [
        ...(m.title ? [{ text: m.title, cls: 'mon' }] : []),
        { text: '怪物 #' + m.id, cls: 'mon' },
      ],
      self: false,
    })
  })
  return out
})
</script>

<template>
  <div>
    <div v-for="r in rows" :key="r.key" class="panel-row" :class="{ self: r.self }">
      <span v-if="r.face" class="hero-face" :style="{ backgroundImage: 'url(' + r.face + ')' }" />
      <span v-else class="dot" :style="{ background: r.color }" />
      <span class="nm">{{ r.name }}</span>
      <span class="meta">{{ r.meta }}</span>
      <span
        v-for="t in r.tags"
        :key="t.text"
        class="tag"
        :class="t.cls"
        :style="t.cls === 'mon' ? { color: '#ff9b9b', borderColor: '#6f2727' } : undefined"
      >{{ t.text }}</span>
    </div>
    <p v-if="!rows.length" class="hint">还没有玩家</p>
  </div>
</template>
