<script setup>
import { computed } from 'vue'
import { usePerformanceSettings } from '../composables/usePerformanceSettings.js'
import { t } from '../utils/i18n.js'
import {
  computeCarrierWindowSummary,
  getLatencyBarClass,
  getLatencyToneClass
} from '../utils/latencyTriState.js'
import HoverTooltip from './ui/HoverTooltip.vue'

const { perf } = usePerformanceSettings()

const props = defineProps({
  server: { type: Object, required: true },
  carrierKey: { type: String, required: true },
  carrierLabel: { type: String, required: true },
  carrierColor: { type: String, default: '#10b981' },
  latencyWindow: { type: String, default: 'now' },
  nowTick: { type: Number, default: () => Date.now() }
})

const emit = defineEmits(['open-ping'])

const summary = computed(() =>
  computeCarrierWindowSummary(props.server, props.carrierKey, props.latencyWindow, props.nowTick)
)

const windowLabel = computed(() => {
  switch (props.latencyWindow) {
    case '30m': return t('latencyWindow30m')
    case '1h': return t('latencyWindow1h')
    case '2h': return t('latencyWindow2h')
    default: return t('latencyWindowNow')
  }
})

const headlineText = computed(() => {
  const h = summary.value.headline
  if (!h || h.state === 'disabled') return '--'
  if (h.state === 'timeout') return t('timeout')
  return `${Math.round(h.value)}ms`
})

const lossText = computed(() => {
  const l = summary.value.loss
  if (!l || l.state === 'disabled') return ''
  if (l.state === 'timeout') return t('timeout')
  return `${Number(l.value).toFixed(l.value === 0 ? 0 : 1)}%`
})
</script>

<template>
  <HoverTooltip v-if="summary.active" placement="top" max-width="260px" class="w-full">
    <button
      type="button"
      :data-carrier-cell="carrierKey"
      class="group/ping flex w-full items-center gap-1 rounded px-0.5 py-0.5 text-left transition-colors hover:bg-emerald-500/10"
      :class="perf.showHomeSparklines && summary.bars.length > 0 ? 'justify-between' : 'justify-end'"
      :aria-label="`${server.name} ${carrierLabel}`"
      @click.stop="emit('open-ping', server)"
    >
      <div
        v-if="perf.showHomeSparklines && summary.bars.length > 0"
        class="flex h-3.5 w-11 shrink-0 items-end gap-[1.5px]"
      >
        <span
          v-for="bar in summary.bars"
          :key="bar.key"
          class="flex-1 rounded-[1px]"
          :class="getLatencyBarClass(bar.norm)"
          :style="{ height: `${bar.heightPct}%` }"
        />
      </div>
      <span
        class="w-10 shrink-0 whitespace-nowrap text-right text-[11px] font-medium tabular-nums"
        :class="getLatencyToneClass(summary.headline)"
      >
        {{ headlineText }}
      </span>
    </button>

    <template #content>
      <div class="w-56 space-y-1 text-[11px] tabular-nums">
        <div class="flex items-center justify-between border-b border-border/60 pb-1">
          <span class="flex items-center gap-1.5 font-semibold text-foreground">
            <span class="inline-block size-2 rounded-full" :style="{ backgroundColor: carrierColor }" />
            <span>{{ carrierLabel }}</span>
          </span>
          <span class="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{{ windowLabel }}</span>
        </div>

        <div class="flex items-center justify-between">
          <span class="text-muted-foreground">{{ t('latency') }}</span>
          <span class="font-semibold" :class="getLatencyToneClass(summary.headline)">{{ headlineText }}</span>
        </div>

        <div v-if="summary.minPing !== null && summary.maxPing !== null && summary.sampleCount > 1" class="flex items-center justify-between text-muted-foreground">
          <span>Min / Max</span>
          <span>{{ Math.round(summary.minPing) }}ms / {{ Math.round(summary.maxPing) }}ms</span>
        </div>

        <div v-if="lossText" class="flex items-center justify-between">
          <span class="text-muted-foreground">{{ t('loss') }}</span>
          <span class="font-medium text-foreground/90">{{ lossText }}</span>
        </div>

        <div v-if="summary.timeoutCount > 0" class="flex items-center justify-between text-rose-500">
          <span>{{ t('timeout') }}</span>
          <span>{{ summary.timeoutCount }} / {{ summary.sampleCount }}</span>
        </div>

        <div class="border-t border-border/50 pt-1 text-[10px] text-muted-foreground">
          {{ t('clickToInspect') }}
        </div>
      </div>
    </template>
  </HoverTooltip>
</template>
