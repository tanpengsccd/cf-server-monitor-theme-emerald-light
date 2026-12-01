<script setup>
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { useClientPreferences } from '../composables/useClientPreferences.js'
import { usePerformanceSettings } from '../composables/usePerformanceSettings.js'
import { getFlagRegionCode, isServerOnline } from '../utils/api.js'
import { buildAdminEntryUrl, getBackendStaticAssetUrl } from '../utils/config.js'
import { formatBytesCompact, formatMb, formatMbCompact, formatSpeedCompact, getUsageTone, parseLoadAvg } from '../utils/format.js'
import { currentLang, t } from '../utils/i18n.js'
import { getOSDisplayName, getOSIconPath } from '../utils/osIcon.js'
import { getRegionDisplayName } from '../utils/regionNames.js'
import { computeExpireSummary, formatServerPrice, parseTags } from '../utils/server.js'
import { formatDateTime, formatUptime } from '../utils/time.js'
import { computeTrafficForecast, formatTrafficInlineSummary } from '../utils/trafficForecast.js'
import ThreeNetSparkline from './ThreeNetSparkline.vue'
import TrafficTooltipContent from './TrafficTooltipContent.vue'
import HoverTooltip from './ui/HoverTooltip.vue'
import ProgressBar from './ui/ProgressBar.vue'

const props = defineProps({
  server: { type: Object, required: true },
  sysConfig: { type: Object, default: () => ({}) },
  isLoggedIn: { type: Boolean, default: false },
  nowTick: { type: Number, default: () => Date.now() }
})

const emit = defineEmits(['select-node', 'open-ping'])

const { perf } = usePerformanceSettings()
const { openEditUrl } = useClientPreferences()

const online = computed(() => isServerOnline(props.server, props.nowTick))
const cpuPct = computed(() => Math.max(0, Math.min(100, Number(props.server.cpu) || 0)))
const load = computed(() => parseLoadAvg(props.server.load_avg))
const ramPct = computed(() => {
  const total = Number(props.server.ram_total) || 0
  return total > 0 ? Math.min(100, ((Number(props.server.ram_used) || 0) / total) * 100) : 0
})
const diskPct = computed(() => {
  const total = Number(props.server.disk_total) || 0
  return total > 0 ? Math.min(100, ((Number(props.server.disk_used) || 0) / total) * 100) : 0
})
const forecast = computed(() => computeTrafficForecast(props.server, props.nowTick))
const trafficSummary = computed(() => formatTrafficInlineSummary(forecast.value, currentLang.value))

const flagCode = computed(() => getFlagRegionCode(props.server.region))
const flagUrl = computed(() => flagCode.value ? getBackendStaticAssetUrl(`flags/${flagCode.value}.svg`, props.server.apiIndex || 0) : '')
const osUrl = computed(() => getBackendStaticAssetUrl(getOSIconPath(props.server.os), props.server.apiIndex || 0))
const osName = computed(() => getOSDisplayName(props.server.os))
const regionName = computed(() => getRegionDisplayName(props.server.region, currentLang.value))

const showTraffic = computed(() => props.sysConfig?.show_tf !== false)
const showLatency = computed(() => props.sysConfig?.show_three_net_details === true && perf.showHomeSparklines)
const canShowPrice = computed(() => props.sysConfig?.show_price !== false || props.isLoggedIn)
const priceText = computed(() => canShowPrice.value ? formatServerPrice(props.server, currentLang.value) : '')
const expireInfo = computed(() => props.sysConfig?.show_expire !== false ? computeExpireSummary(props.server.expire_date, currentLang.value, props.nowTick) : { configured: false })
const tags = computed(() => parseTags(props.server.tags))

const editUrl = computed(() =>
  props.isLoggedIn ? buildAdminEntryUrl({ editServerId: props.server.id, apiIndex: props.server.apiIndex || 0 }) : ''
)

const forecastToneClass = computed(() => {
  switch (forecast.value.status) {
    case 'danger':
    case 'exhausted':
      return 'text-rose-600 dark:text-rose-400'
    case 'warn':
      return 'text-amber-600 dark:text-amber-400'
    case 'ok':
      return 'text-emerald-600 dark:text-emerald-400'
    default:
      return 'text-muted-foreground'
  }
})

const openEdit = () => {
  if (editUrl.value) openEditUrl(editUrl.value)
}
</script>

<template>
  <div
    role="button"
    tabindex="0"
    class="emerald-surface group relative flex h-full flex-col justify-between gap-3 rounded-xl border border-border/70 p-3.5 text-left transition-all duration-200 hover:border-emerald-500/40 hover:bg-card hover:shadow-lg hover:shadow-emerald-600/10 tabular-nums"
    :class="!online && 'border-rose-500/30'"
    @click="emit('select-node', server)"
    @keydown.enter.prevent="emit('select-node', server)"
  >
    <!-- Header -->
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <span class="relative inline-flex size-2 shrink-0 rounded-full" :class="online ? 'bg-emerald-500' : 'bg-rose-500'">
          <span
            v-if="perf.enableAnimations && online"
            class="animate-ping absolute inset-0 rounded-full bg-emerald-500 opacity-50"
          />
        </span>
        <span class="truncate text-sm font-bold text-foreground">{{ server.name }}</span>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <HoverTooltip v-if="isLoggedIn" placement="top">
          <button
            type="button"
            class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400"
            :aria-label="`${t('editNode')} ${server.name}`"
            @click.stop="openEdit"
          >
            <Icon icon="tabler:edit" width="14" height="14" />
          </button>
          <template #content>
            <span class="whitespace-nowrap text-[11px]">{{ t('editNodeTip') }}</span>
          </template>
        </HoverTooltip>
        <img :src="osUrl" :alt="osName" class="size-4 shrink-0" loading="lazy">
        <img
          v-if="flagUrl"
          :src="flagUrl"
          :alt="regionName"
          class="size-4 shrink-0 rounded-[2px] object-cover"
          loading="lazy"
        >
      </div>
    </div>

    <!-- 2x2 Metrics Grid (fixed heights to prevent layout shift) -->
    <div class="grid grid-cols-2 gap-x-3 gap-y-2">
      <!-- CPU -->
      <div class="space-y-1">
        <div class="flex items-center justify-between text-[11px]">
          <span class="text-muted-foreground">CPU</span>
          <span class="font-semibold">{{ cpuPct.toFixed(1) }}%</span>
        </div>
        <ProgressBar :percentage="cpuPct" :tone="getUsageTone(cpuPct)" :height="4" />
        <div class="truncate text-[10px] text-muted-foreground">
          {{ load.load1.toFixed(2) }}, {{ load.load5.toFixed(2) }}, {{ load.load15.toFixed(2) }}
        </div>
      </div>

      <!-- RAM -->
      <div class="space-y-1">
        <div class="flex items-center justify-between text-[11px]">
          <span class="text-muted-foreground">{{ t('colMemory') }}</span>
          <span class="font-semibold">{{ ramPct.toFixed(1) }}%</span>
        </div>
        <ProgressBar :percentage="ramPct" :tone="getUsageTone(ramPct)" :height="4" />
        <HoverTooltip placement="top" :disabled="!(server.swap_total > 0)">
          <div class="truncate text-[10px] text-muted-foreground">
            {{ formatMbCompact(server.ram_used) }} / {{ formatMbCompact(server.ram_total) }}
          </div>
          <template #content>
            <span class="whitespace-nowrap text-[11px]">
              Swap: {{ formatMb(server.swap_used) }} / {{ formatMb(server.swap_total) }}
            </span>
          </template>
        </HoverTooltip>
      </div>

      <!-- Disk -->
      <div class="space-y-1">
        <div class="flex items-center justify-between text-[11px]">
          <span class="text-muted-foreground">{{ t('colDisk') }}</span>
          <span class="font-semibold">{{ diskPct.toFixed(1) }}%</span>
        </div>
        <ProgressBar :percentage="diskPct" :tone="getUsageTone(diskPct)" :height="4" />
        <div class="truncate text-[10px] text-muted-foreground">
          {{ formatMbCompact(server.disk_used) }} / {{ formatMbCompact(server.disk_total) }}
        </div>
      </div>

      <!-- Enhanced Traffic + Reset Day + Forecast -->
      <div v-if="showTraffic" class="space-y-1">
        <HoverTooltip placement="top" max-width="340px" class="w-full">
          <div class="w-full space-y-1">
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-muted-foreground">{{ t('trafficResetDayFmt', { day: forecast.resetDay }) }}</span>
              <span class="font-semibold" :class="forecastToneClass">{{ trafficSummary.pctText }}</span>
            </div>
            <ProgressBar
              :percentage="forecast.hasLimit ? forecast.usagePercent : 0"
              :tone="forecast.status"
              :height="4"
            />
            <div class="truncate text-[10px] text-muted-foreground">
              <template v-if="forecast.hasLimit">
                {{ formatBytesCompact(forecast.remainingBytes) }} ·
                <span :class="forecastToneClass">{{ trafficSummary.forecastBadge }}</span>
              </template>
              <template v-else>
                {{ formatBytesCompact(forecast.usedBytes) }} / ∞
              </template>
            </div>
          </div>
          <template #content>
            <TrafficTooltipContent :forecast="forecast" />
          </template>
        </HoverTooltip>
      </div>
    </div>

    <!-- Footer telemetry lines (fixed layout even when offline) -->
    <div class="relative space-y-1.5 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
      <div
        v-if="!online"
        class="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-md bg-background/75 text-center"
      >
        <span class="text-xs font-semibold text-rose-500">{{ t('offline') }}</span>
        <span class="text-[10px] text-muted-foreground">{{ formatDateTime(server.last_updated) }}</span>
      </div>

      <div class="flex items-center justify-between gap-2">
        <span>{{ t('colRate') }}</span>
        <div class="flex items-center gap-2 font-medium">
          <span class="text-emerald-600 dark:text-emerald-400">↑{{ formatSpeedCompact(server.net_out_speed) }}</span>
          <span class="text-sky-600 dark:text-sky-400">↓{{ formatSpeedCompact(server.net_in_speed) }}</span>
        </div>
      </div>

      <div class="flex items-center justify-between gap-2">
        <span>{{ t('uptime') }}</span>
        <span class="truncate text-foreground/85">{{ formatUptime(server.boot_time, currentLang, nowTick) }}</span>
      </div>

      <div v-if="priceText || expireInfo.configured" class="flex items-center justify-between gap-2">
        <span>{{ t('price') }}</span>
        <span class="truncate">
          <span v-if="priceText" class="text-foreground/85">{{ priceText }}</span>
          <span v-if="priceText && expireInfo.configured" class="mx-1 opacity-50">·</span>
          <span
            v-if="expireInfo.configured"
            :class="expireInfo.status === 'expired' || expireInfo.status === 'danger' ? 'text-rose-500 font-medium' : expireInfo.status === 'warning' ? 'text-amber-500 font-medium' : ''"
          >
            {{ expireInfo.label }}
          </span>
        </span>
      </div>

      <div v-if="showLatency" class="flex items-center justify-between gap-2 pt-0.5">
        <span class="shrink-0">{{ t('colLatency') }}</span>
        <div class="min-w-0 flex-1 flex justify-end">
          <ThreeNetSparkline
            :server="server"
            :sys-config="sysConfig"
            @open-ping="emit('open-ping', $event)"
          />
        </div>
      </div>
    </div>

    <!-- Tags -->
    <div v-if="tags.length > 0" class="flex flex-wrap gap-1 pt-0.5">
      <span
        v-for="tag in tags"
        :key="tag"
        class="rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground"
      >
        {{ tag }}
      </span>
    </div>
  </div>
</template>
