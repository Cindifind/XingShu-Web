<script setup lang="ts">
import { act } from '../api'

/**
 * 统一动作按钮：payload 直接就是 /api/act 的请求体。
 *
 * <p>不传 run 时点一下就发协议；传了 run 就只跑本地逻辑（查房间列表之类）。
 * disabled 时连 act 都不进，避免误发一条过期 sn。
 */
const props = defineProps<{
  payload?: Record<string, any>
  run?: () => unknown
  primary?: boolean
  ghost?: boolean
  danger?: boolean
  disabled?: boolean
  title?: string
  cls?: string
}>()

function onClick() {
  if (props.disabled) return
  if (props.run) { props.run(); return }
  if (props.payload) act(props.payload)
}
</script>

<template>
  <button
    :class="[cls, { primary, ghost, danger }]"
    :disabled="disabled"
    :title="title"
    type="button"
    @click="onClick"
  ><slot /></button>
</template>
