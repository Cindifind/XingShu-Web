<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { game, store } from '../store'

/**
 * 对局日志：/api/game 每次只回最近一段（带单调 seq），
 * 前端自己累积并按 seq 去重，上限 400 行。
 */
const box = ref<HTMLElement | null>(null)

watch(() => game.value.logs, (logs) => {
  if (!logs || !logs.length) return
  const items = logs.filter((e) => (e.seq || 0) > store.logSeq)
  if (!items.length) return
  items.forEach((e) => { store.logSeq = Math.max(store.logSeq, e.seq || 0) })
  store.logLines.push(...items)
  if (store.logLines.length > 400) store.logLines.splice(0, store.logLines.length - 400)
  nextTick(() => { if (box.value) box.value.scrollTop = box.value.scrollHeight })
})
</script>

<template>
  <section class="card">
    <h2>对局日志</h2>
    <div ref="box" class="log">
      <div v-if="!store.logLines.length" class="t">还没有日志：对局开始后这里会滚动显示服务端推送。</div>
      <div v-for="(e, i) in store.logLines" :key="i"><span class="t">{{ e.t }}</span>{{ e.msg }}</div>
    </div>
  </section>
</template>
