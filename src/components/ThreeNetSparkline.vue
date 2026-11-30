<script setup>
import { computed } from 'vue'
import { t } from '../utils/i18n.js'
import {
  extractActiveProbes,
  getLatencyBarClass,
  getLatencyToneClass,
  normalizeProbeValue,
  THREE_NET_KEYS
} from '../utils/latencyTriState.js'
import HoverTooltip from './ui/HoverTooltip.vue'

const props = defineProps({
  server: { type: Object, required: true },
  sysConfig: { type: Object, default: () => ({}) },
  compact: { type: Boolean, default: false }
})

const emit = defineEmits(['open-ping'])

const activeProbes = computed(() => extractActiveProbes(props.server, props.sysConfig, { onlyThreeNet: true }))

/**
 * Strictly consumes servers[].ping / servers[].loss returned by /api/servers.
 * Never fetches per-server history. Hidden when show_three_net_details !== true or array empty.
 */
const sparkBars = computed(() => {
  if (props.sysConfig?.show_three_net_details !== true) return []
  const pingWindow = Array.isArray(props.server?.ping) ? props.server.ping : []
  if (pingWindow.length === 0) return []

  return pingWindow.slice(-16).map((pt, idx) => {
    const vals = []
    let hasTimeout = false
    for (const k of THREE_NET_KEYS) {
      const norm = normalizeProbeValue(pt?.[k])
      if (norm.state === 'ok') vals.push(norm.value)
      else if (norm.state === 'timeout') hasTimeout = true
    }
    if (vals.length === 0) {
      return {
        key: `${pt?.ts ?? idx}-${idx}`,
        norm: hasTimeout ? { state: 'timeout', value: null } : { state: 'disabled', value: null },
        heightPct: hasTimeout ? 100 : 20
      }
    }
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length
    return {
      key: `${pt?.ts ?? idx}-${idx}`,
      norm: { state: 'ok', value: avg },
      heightPct: Math.max(22, Math.min(100, Math.round((avg / 260) * 100)))
    }
  })
})

const hasAnyDisplay = computed(() => sparkBars.value.length > 0 || activeProbes.value.length > 0)

const headlineProbe = computed(() => {
  const probes = activeProbes.value
  if (probes.length === 0) return null
  const okProbes = probes.filter(p => p.ping.state === 'ok')
  if (okProbes.length > 0) {
    const avg = okProbes.reduce((s, p) => s + p.ping.value, 0) / okProbes.length
    return { text: `${Math.round(avg)}ms`, norm: { state: 'ok', value: avg } }
  }
  if (probes.some(p => p.ping.state === 'timeout')) {
    return { text: t('timeout'), norm: { state: 'timeout', value: null } }
  }
  return null
})
</script>

<template>
  <HoverTooltip v-if="hasAnyDisplay" placement="top" max-width="260px" :class="compact && 'w-full'">
    <button
      type="button"
      class="group/ping flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left transition-colors hover:bg-emerald-500/10"
      :class="compact ? 'justify-between' : 'justify-end gap-2'"
      :aria-label="`${server.name} ${t('colLatency')}`"
      @click.stop="emit('open-ping', server)"
    >
      <div
        v-if="sparkBars.length > 0"
        class="flex h-4 w-16 shrink-0 items-end gap-[2px]"
      >
        <span
          v-for="bar in sparkBars"
          :key="bar.key"
          class="flex-1 rounded-[1px]"
          :class="getLatencyBarClass(bar.norm)"
          :style="{ height: `${bar.heightPct}%` }"
        />
      </div>
      <span
        v-if="headlineProbe"
        class="shrink-0 whitespace-nowrap text-[11px] font-medium tabular-nums"
        :class="[getLatencyToneClass(headlineProbe.norm), compact && 'w-11 text-right']"
      >
        {{ headlineProbe.text }}
      </span>
    </button>

    <template #content>
      <div class="space-y-1 text-[11px] tabular-nums">
        <div class="font-semibold text-foreground">
          {{ t('specPing') }}
        </div>
        <div
          v-for="probe in activeProbes"
          :key="probe.key"
          class="flex items-center justify-between gap-4"
        >
          <span class="flex items-center gap-1.5 text-muted-foreground">
            <span class="inline-block size-2 rounded-full" :style="{ backgroundColor: probe.color }" />
            {{ probe.label }}
          </span>
          <span class="font-medium" :class="getLatencyToneClass(probe.ping)">
            <template v-if="probe.ping.state === 'timeout'">{{ t('timeout') }}</template>
            <template v-else-if="probe.ping.state === 'ok'">{{ Math.round(probe.ping.value) }}ms</template>
            <template v-else>--</template>
            <template v-if="probe.loss.state === 'timeout'"> · {{ t('timeout') }}</template>
            <template v-else-if="probe.loss.state === 'ok'"> · {{ Number(probe.loss.value).toFixed(probe.loss.value === 0 ? 0 : 1) }}%</template>
          </span>
        </div>
        <div v-if="activeProbes.length === 0" class="text-muted-foreground">
          {{ t('clickToInspect') }}
        </div>
      </div>
    </template>
  </HoverTooltip>
  <span v-else class="text-[11px] text-muted-foreground/60">--</span>
</template>
