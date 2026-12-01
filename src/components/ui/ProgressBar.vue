<script setup>
import { computed } from 'vue'

const props = defineProps({
  percentage: { type: Number, default: 0 },
  tone: { type: String, default: 'ok' },
  height: { type: Number, default: 4 }
})

const clamped = computed(() => {
  const n = Number(props.percentage)
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(100, n))
})

const fillClass = computed(() => {
  switch (props.tone) {
    case 'danger':
    case 'exhausted':
    case 'error':
      return 'bg-rose-500'
    case 'warn':
    case 'warning':
      return 'bg-amber-500'
    case 'info':
      return 'bg-sky-500/85 dark:bg-sky-400/85'
    case 'unlimited':
      return 'bg-slate-400/60 dark:bg-slate-500/60'
    case 'ok':
    case 'success':
    default:
      return 'bg-emerald-500'
  }
})
</script>

<template>
  <div
    class="w-full overflow-hidden rounded-full bg-muted"
    :style="{ height: `${height}px` }"
  >
    <div
      class="h-full rounded-full transition-[width] duration-200"
      :class="fillClass"
      :style="{ width: `${clamped}%` }"
    />
  </div>
</template>
