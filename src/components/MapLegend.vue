<script setup lang="ts">
import { computed } from 'vue'
import { game } from '../store'
import { LAND_GROUPS, landGroupOf, landNameOf } from '../domain/lands'

/**
 * 落点类型图例：颜色 = LAND_GROUPS 分组，悬停看具体类型。
 * 只在「当前这张图真的出现了该分组」时列出，避免 8 行常驻噪声。
 */
const items = computed(() => {
  const lands = game.value.lands || []
  const seen: Record<string, { n: number; types: Set<string> }> = {}
  lands.forEach((l) => {
    const gr = landGroupOf(l.landType)
    const it = seen[gr.key] = seen[gr.key] || { n: 0, types: new Set<string>() }
    it.n++
    it.types.add(landNameOf(l.landType))
  })
  return LAND_GROUPS.filter((gr) => seen[gr.key]).map((gr) => {
    const it = seen[gr.key]
    return {
      key: gr.key,
      name: gr.name,
      color: gr.color,
      n: it.n,
      tip: gr.name + '：' + [...it.types].join('、') + '，共 ' + it.n + ' 格',
    }
  })
})

const mapLabel = computed(() => {
  const g = game.value
  if (g.mapKey) {
    const pct = g.mapMatch ? ' ' + Math.round(g.mapMatch * 100) + '%' : ''
    return { text: g.mapKey + pct, tip: '网关按 lands 匹配到的客户端地图资源' }
  }
  if ((g.lands || []).length) {
    return {
      text: '未匹配地图资源（按 id 排列）',
      tip: '没有任何 map-graphs/*.json 命中这张图，坐标不可用，暂时按 nodeId 排成一圈',
    }
  }
  return null
})
</script>

<template>
  <div class="legend">
    <span v-for="it in items" :key="it.key" class="lg-item" :title="it.tip">
      <i :style="{ background: it.color }" />{{ it.name }} {{ it.n }}
    </span>
    <span v-if="mapLabel" class="lg-item lg-map" :title="mapLabel.tip">{{ mapLabel.text }}</span>
  </div>
</template>
