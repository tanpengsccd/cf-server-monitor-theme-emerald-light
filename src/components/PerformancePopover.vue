<script setup>
import { Icon } from '@iconify/vue'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { usePerformanceSettings } from '../composables/usePerformanceSettings.js'
import { t } from '../utils/i18n.js'

const { perf, isLightweightMode, throttleOptions } = usePerformanceSettings()
const open = ref(false)
const panelRef = ref(null)

const onDocumentClick = (e) => {
  if (!open.value || !panelRef.value) return
  if (!panelRef.value.contains(e.target)) {
    open.value = false
  }
}

onMounted(() => document.addEventListener('click', onDocumentClick))
onBeforeUnmount(() => document.removeEventListener('click', onDocumentClick))
</script>

<template>
  <div ref="panelRef" class="relative">
    <button
      type="button"
      class="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors"
      :class="isLightweightMode
        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
        : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground'"
      :title="t('perfSettings')"
      :aria-expanded="open"
      @click.stop="open = !open"
    >
      <Icon icon="tabler:bolt" width="16" height="16" />
      <span class="hidden md:inline">{{ t('perfSettings') }}</span>
    </button>

    <div
      v-if="open"
      class="absolute right-0 top-10 z-40 w-80 rounded-xl border border-border bg-popover p-3.5 text-xs text-popover-foreground shadow-xl shadow-black/15 dark:shadow-black/45"
    >
      <div class="mb-2.5 flex items-center justify-between border-b border-border/60 pb-2">
        <div class="flex items-center gap-1.5 font-semibold text-foreground">
          <Icon icon="tabler:bolt" width="15" height="15" class="text-emerald-500" />
          <span>{{ t('perfSettings') }}</span>
        </div>
        <button
          type="button"
          class="text-muted-foreground hover:text-foreground"
          @click="open = false"
        >
          <Icon icon="tabler:x" width="15" height="15" />
        </button>
      </div>

      <!-- One-click Lightweight / Eco Preset -->
      <label class="mb-3 flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-emerald-500/25 bg-emerald-500/8 p-2.5">
        <div class="space-y-0.5">
          <div class="font-semibold text-foreground">{{ t('perfLightweight') }}</div>
          <div class="text-[11px] leading-snug text-muted-foreground">{{ t('perfLightweightDesc') }}</div>
        </div>
        <input
          v-model="isLightweightMode"
          type="checkbox"
          class="mt-0.5 size-4 shrink-0 accent-emerald-600"
        >
      </label>

      <!-- Granular Toggles -->
      <div class="space-y-2">
        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span>{{ t('perfWorldMap') }}</span>
          <input v-model="perf.showWorldMap" type="checkbox" class="size-4 accent-emerald-600">
        </label>

        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span>{{ t('perfBackdropBlur') }}</span>
          <input v-model="perf.enableBackdropBlur" type="checkbox" class="size-4 accent-emerald-600">
        </label>

        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span>{{ t('perfAnimations') }}</span>
          <input v-model="perf.enableAnimations" type="checkbox" class="size-4 accent-emerald-600">
        </label>

        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span>{{ t('perfHomeSparklines') }}</span>
          <input v-model="perf.showHomeSparklines" type="checkbox" class="size-4 accent-emerald-600">
        </label>

        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span>{{ t('perfChartAnimation') }}</span>
          <input v-model="perf.enableChartAnimation" type="checkbox" class="size-4 accent-emerald-600">
        </label>

        <div class="flex items-center justify-between gap-2 pt-1">
          <span>{{ t('perfThrottle') }}</span>
          <div class="flex gap-1 rounded-md bg-muted p-0.5">
            <button
              v-for="ms in throttleOptions"
              :key="ms"
              type="button"
              class="rounded px-2 py-0.5 text-[11px] font-medium tabular-nums"
              :class="perf.renderThrottleMs === ms
                ? 'bg-emerald-500 text-white'
                : 'text-muted-foreground hover:text-foreground'"
              @click="perf.renderThrottleMs = ms"
            >
              {{ ms / 1000 }}s
            </button>
          </div>
        </div>
      </div>

      <div class="mt-3 border-t border-border/60 pt-2 text-[10px] text-muted-foreground">
        {{ t('perfStoredLocally') }}
      </div>
    </div>
  </div>
</template>
