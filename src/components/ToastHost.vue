<script setup lang="ts">
import { toastState } from '../api'
</script>

<template>
  <div class="toast" :class="{ show: toastState.show }">{{ toastState.msg }}</div>
</template>
