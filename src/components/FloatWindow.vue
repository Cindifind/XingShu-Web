<script setup lang="ts">
import { onMounted, ref } from 'vue'

/**
 * 可拖动的悬浮窗（战况 / 日志这类辅助信息）。
 *
 * <p>操作台挪到画面中央后，侧栏就没地方放「顺便看一眼」的东西了；
 * 日志、玩家状态这类不常点、但想随时瞄一眼的内容做成浮窗：
 * 按住标题栏拖走，位置存 localStorage，下次打开还在原处；标题栏右侧 × 关闭。
 *
 * <p>只认指针事件（鼠标 / 触屏同一套），拖动范围夹在视口内，别拖出去找不回来。
 */
const props = withDefaults(defineProps<{
  /** localStorage 的位置键，不同浮窗各存各的 */
  id: string
  title: string
  /** 宽度（px），窄屏自动收到视口宽度 */
  w?: number
  /** 初始角落：tr 右上 / br 右下 / bl 左下 */
  corner?: 'tr' | 'br' | 'bl'
  /** 内容区最大高度（vh） */
  maxH?: number
}>(), { w: 400, corner: 'tr', maxH: 58 })

const emit = defineEmits<{ close: [] }>()

const pos = ref({ x: 16, y: 96 })
const drag = { on: false, dx: 0, dy: 0 }
const key = 'xingshu.float.' + props.id

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}

function place(x: number, y: number) {
  pos.value = {
    x: clamp(x, 6, Math.max(6, window.innerWidth - 120)),
    y: clamp(y, 6, Math.max(6, window.innerHeight - 52)),
  }
}

function defaultPos() {
  const w = Math.min(props.w, window.innerWidth - 16)
  if (props.corner === 'bl') return { x: 16, y: Math.max(70, window.innerHeight - 570) }
  if (props.corner === 'br') return { x: window.innerWidth - w - 16, y: Math.max(70, window.innerHeight - 420) }
  return { x: window.innerWidth - w - 16, y: 92 }
}

function save() {
  try { localStorage.setItem(key, JSON.stringify(pos.value)) } catch { /* 隐身模式存不了就算了 */ }
}

function start(e: PointerEvent) {
  if ((e.target as HTMLElement).closest('.fw-x')) return
  drag.on = true
  drag.dx = e.clientX - pos.value.x
  drag.dy = e.clientY - pos.value.y
  // 合成事件（自检 / 自动化）没有真实指针，捕获会报 NotFoundError，不影响拖动逻辑
  try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* 忽略 */ }
}

function move(e: PointerEvent) {
  if (!drag.on) return
  place(e.clientX - drag.dx, e.clientY - drag.dy)
}

function end() {
  if (!drag.on) return
  drag.on = false
  save()
}

onMounted(() => {
  let saved: { x?: number; y?: number } | null = null
  try { saved = JSON.parse(localStorage.getItem(key) || 'null') } catch { saved = null }
  const ok = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
  const p = ok ? { x: Number(saved!.x), y: Number(saved!.y) } : defaultPos()
  place(p.x, p.y)
})
</script>

<template>
  <section
    class="fw"
    :style="{ left: pos.x + 'px', top: pos.y + 'px', width: 'min(' + w + 'px, calc(100vw - 12px))' }"
  >
    <header
      class="fw-head"
      :title="title + '：按住标题栏拖动'"
      @pointerdown="start"
      @pointermove="move"
      @pointerup="end"
      @pointercancel="end"
    >
      <span class="fw-grip">⠿</span>
      <span class="fw-title">{{ title }}</span>
      <button type="button" class="fw-x" title="关闭" @click="emit('close')">×</button>
    </header>
    <div class="fw-body" :style="{ maxHeight: maxH + 'vh' }">
      <slot />
    </div>
  </section>
</template>
