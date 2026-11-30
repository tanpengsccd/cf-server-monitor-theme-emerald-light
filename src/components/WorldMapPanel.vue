<script setup>
import { computed } from 'vue'
import VChart from 'vue-echarts'
import { usePerformanceSettings } from '../composables/usePerformanceSettings.js'
import { useTheme } from '../composables/useTheme.js'
import { isServerOnline } from '../utils/api.js'
import '../utils/echarts.js'
import { currentLang, t } from '../utils/i18n.js'
import { getRegionCoord, getRegionDisplayName } from '../utils/regionNames.js'

const props = defineProps({
  servers: { type: Array, default: () => [] }
})

const { isDark } = useTheme()
const { perf } = usePerformanceSettings()

const regionPoints = computed(() => {
  const byCode = new Map()
  const now = Date.now()
  for (const srv of props.servers) {
    const code = String(srv.region || '').trim().toUpperCase()
    if (!code) continue
    const coord = getRegionCoord(code)
    if (!coord) continue
    const online = isServerOnline(srv, now)
    const item = byCode.get(code) || {
      code,
      name: getRegionDisplayName(code, currentLang.value),
      coord,
      online: 0,
      offline: 0,
      total: 0
    }
    item.total += 1
    if (online) item.online += 1
    else item.offline += 1
    byCode.set(code, item)
  }
  return Array.from(byCode.values())
})

// Ultra-lightweight coordinate scatter plot (zero external GeoJSON fetch or WebGL shader loop)
const option = computed(() => {
  const dark = isDark.value
  const gridColor = dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)'
  const labelColor = dark ? 'rgba(255,255,255,0.65)' : 'rgba(15,23,42,0.65)'

  return {
    animation: perf.enableChartAnimation,
    tooltip: {
      trigger: 'item',
      backgroundColor: dark ? 'rgba(24,24,27,0.95)' : 'rgba(255,255,255,0.96)',
      borderColor: dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
      textStyle: { color: dark ? '#f4f4f5' : '#18181b', fontSize: 12 },
      formatter(params) {
        const d = params.data
        return `<strong>${d.name} (${d.code})</strong><br/>${t('online')}: ${d.online} · ${t('offline')}: ${d.offline}`
      }
    },
    grid: { top: 16, right: 20, bottom: 20, left: 20 },
    xAxis: {
      type: 'value',
      min: -140,
      max: 180,
      show: false,
      splitLine: { show: true, lineStyle: { color: gridColor } }
    },
    yAxis: {
      type: 'value',
      min: -50,
      max: 72,
      show: false,
      splitLine: { show: true, lineStyle: { color: gridColor } }
    },
    series: [
      {
        type: 'scatter',
        symbolSize: val => Math.min(28, 10 + val[2] * 3),
        label: {
          show: true,
          position: 'right',
          formatter: params => `${params.data.code} (${params.data.total})`,
          color: labelColor,
          fontSize: 10
        },
        itemStyle: {
          color: params => (params.data.online > 0 ? '#10b981' : '#f43f5e'),
          shadowBlur: perf.enableAnimations ? 10 : 0,
          shadowColor: 'rgba(16, 185, 129, 0.35)'
        },
        data: regionPoints.value.map(p => ({
          name: p.name,
          code: p.code,
          online: p.online,
          offline: p.offline,
          total: p.total,
          value: [p.coord[0], p.coord[1], p.total]
        }))
      }
    ]
  }
})
</script>

<template>
  <div class="emerald-surface overflow-hidden rounded-xl border border-border/70 p-3">
    <div class="mb-1 flex items-center justify-between text-xs text-muted-foreground">
      <span class="font-medium text-foreground">{{ t('worldMapTitle') }}</span>
      <span>{{ regionPoints.length }} {{ t('worldMapRegions') }}</span>
    </div>
    <div class="h-44 w-full">
      <VChart :option="option" autoresize class="h-full w-full" />
    </div>
  </div>
</template>
