<script setup>
import { Icon } from '@iconify/vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePerformanceSettings } from '../composables/usePerformanceSettings.js'
import { getFlagRegionCode, isServerOnline } from '../utils/api.js'
import { buildAdminEntryUrl, getBackendStaticAssetUrl } from '../utils/config.js'
import {
  formatBytes,
  formatBytesCompact,
  formatMb,
  formatMbCompact,
  formatSpeed,
  formatSpeedCompact,
  getUsageTone,
  hasValidDiskIo,
  parseGpuInfo,
  parseLoadAvg
} from '../utils/format.js'
import { currentLang, t } from '../utils/i18n.js'
import { getLatencyToneClass, normalizeProbeValue } from '../utils/latencyTriState.js'
import { getOSDisplayName, getOSIconPath } from '../utils/osIcon.js'
import { getRegionDisplayName } from '../utils/regionNames.js'
import { computeExpireSummary, formatServerPrice, isStringFlagEnabled, parseTags } from '../utils/server.js'
import { clampColumnWidth, getColumnLabel, getColumnPurpose, resolveTableLayout } from '../utils/tableColumns.js'
import { formatDateTime, formatShortDate, formatUptime } from '../utils/time.js'
import { computeTrafficForecast, formatDaysLeft, formatTrafficInlineSummary } from '../utils/trafficForecast.js'
import ThreeNetSparkline from './ThreeNetSparkline.vue'
import TrafficTooltipContent from './TrafficTooltipContent.vue'
import HoverTooltip from './ui/HoverTooltip.vue'
import ProgressBar from './ui/ProgressBar.vue'

const props = defineProps({
  servers: { type: Array, required: true },
  allServers: { type: Array, default: () => [] },
  sysConfig: { type: Object, default: () => ({}) },
  isLoggedIn: { type: Boolean, default: false },
  detailMode: { type: Boolean, default: false },
  rowDensity: { type: String, default: 'single' },
  pinnedColumns: { type: Array, default: () => [] },
  hiddenColumns: { type: Array, default: () => [] },
  columnWidths: { type: Object, default: () => ({}) },
  sortKey: { type: String, default: 'default' },
  sortDir: { type: Number, default: 1 },
  nowTick: { type: Number, default: () => Date.now() }
})

const emit = defineEmits(['select-node', 'open-ping', 'sort', 'toggle-pin', 'resize-column', 'reset-column-width', 'layout-meta'])

const { perf } = usePerformanceSettings()
const scrollContainerRef = ref(null)
const containerWidth = ref(1440)
const resizingKey = ref('')
let resizeObserver = null
let activeDragCleanup = null

const stopColumnResize = () => {
  if (activeDragCleanup) {
    activeDragCleanup()
    activeDragCleanup = null
  }
  resizingKey.value = ''
}

const startColumnResize = (col, event) => {
  if (!col.resizable) return
  event.stopPropagation()
  event.preventDefault()
  stopColumnResize()

  const headerCell = event.currentTarget?.parentElement
  const startX = event.clientX
  const startWidth = headerCell ? Math.round(headerCell.getBoundingClientRect().width) : col.effectiveWidthPx
  resizingKey.value = col.key

  let rafId = null
  let pendingWidth = startWidth

  const applyPending = () => {
    rafId = null
    const clamped = clampColumnWidth(col, pendingWidth)
    if (clamped !== null) {
      emit('resize-column', { key: col.key, width: clamped })
    }
  }

  const onMove = (e) => {
    pendingWidth = startWidth + (e.clientX - startX)
    if (!rafId) {
      rafId = requestAnimationFrame(applyPending)
    }
  }

  const onUp = () => {
    if (rafId) {
      cancelAnimationFrame(rafId)
      applyPending()
    }
    stopColumnResize()
  }

  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)

  activeDragCleanup = () => {
    if (rafId) cancelAnimationFrame(rafId)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
  }
}

const measureContainer = () => {
  if (scrollContainerRef.value) {
    const w = scrollContainerRef.value.clientWidth
    if (w > 0) containerWidth.value = w
  }
}

onMounted(() => {
  measureContainer()
  if (typeof ResizeObserver !== 'undefined' && scrollContainerRef.value) {
    resizeObserver = new ResizeObserver(() => measureContainer())
    resizeObserver.observe(scrollContainerRef.value)
  } else if (typeof window !== 'undefined') {
    window.addEventListener('resize', measureContainer)
  }
})

onBeforeUnmount(() => {
  stopColumnResize()
  if (resizeObserver) resizeObserver.disconnect()
  else if (typeof window !== 'undefined') window.removeEventListener('resize', measureContainer)
})

const isMultiLine = computed(() => props.detailMode && props.rowDensity === 'multi')

const layout = computed(() =>
  resolveTableLayout({
    detailMode: props.detailMode,
    rowDensity: props.rowDensity,
    allServers: props.allServers.length > 0 ? props.allServers : props.servers,
    sysConfig: props.sysConfig,
    showHomeSparklines: perf.showHomeSparklines,
    isLoggedIn: props.isLoggedIn,
    pinnedKeys: props.pinnedColumns,
    hiddenKeys: props.hiddenColumns,
    columnWidths: props.columnWidths,
    containerWidth: containerWidth.value
  })
)

watch(
  () => ({
    availableColumns: layout.value.availableColumns,
    narrowGuardActive: layout.value.narrowGuardActive
  }),
  meta => emit('layout-meta', meta),
  { immediate: true }
)

const hasAnyCustomWidth = computed(() => layout.value.columns.some(c => c.hasCustomWidth))

// Compute CSS grid template: in Compact mode without custom widths, stretch nicely to 100%;
// once resized or in Detail mode, honor exact px widths for pixel-perfect sticky offsets & drag resizing!
const gridStyle = computed(() => {
  const cols = layout.value.columns
  if (!props.detailMode && !hasAnyCustomWidth.value) {
    const tracks = cols.map((col) => {
      if (col.key === 'name') return `minmax(${col.effectiveWidthPx}px, 1.6fr)`
      if (col.key === 'traffic') return `minmax(${col.effectiveWidthPx}px, 1fr)`
      return `${col.effectiveWidthPx}px`
    })
    return {
      gridTemplateColumns: tracks.join(' '),
      minWidth: `${Math.max(820, layout.value.totalWidthPx)}px`
    }
  }
  return {
    gridTemplateColumns: cols.map(c => `${c.effectiveWidthPx}px`).join(' '),
    width: `${layout.value.totalWidthPx}px`,
    minWidth: '100%'
  }
})

const isHorizontalScroll = computed(() => layout.value.totalWidthPx > containerWidth.value + 1)

const cellStickyStyle = (col) => {
  if (col.isSticky) {
    return {
      position: 'sticky',
      left: `${col.stickyLeft}px`
    }
  }
  if (col.isStickyRight) {
    return {
      position: 'sticky',
      right: `${col.stickyRight ?? 0}px`
    }
  }
  return {}
}

const stickyHeaderClass = (col) => {
  if (col.isSticky) {
    return [
      'z-20 bg-muted',
      col.isLastSticky && 'border-r border-emerald-500/35 shadow-[6px_0_14px_-4px_rgba(0,0,0,0.38)]'
    ]
  }
  if (col.isStickyRight) {
    return [
      'z-20 bg-muted',
      isHorizontalScroll.value && 'border-l border-emerald-500/35 shadow-[-6px_0_14px_-4px_rgba(0,0,0,0.34)]'
    ]
  }
  return ''
}

const stickyCellClass = (col, online) => {
  const surface = online ? 'row-surface-online' : 'row-surface-offline'
  if (col.isSticky) {
    return [
      'z-10 transition-colors',
      surface,
      col.isLastSticky && 'border-r border-emerald-500/30 shadow-[6px_0_14px_-4px_rgba(0,0,0,0.34)]'
    ]
  }
  if (col.isStickyRight) {
    return [
      'z-10 transition-colors',
      surface,
      isHorizontalScroll.value && 'border-l border-emerald-500/30 shadow-[-6px_0_14px_-4px_rgba(0,0,0,0.30)]'
    ]
  }
  return ''
}

const columnDividerClass = (col, idx, total) => {
  if (col.isLastSticky || col.isStickyRight || idx === total - 1) return ''
  return 'border-r border-border/55 dark:border-white/[0.07]'
}

const rowViewModels = computed(() => {
  const now = props.nowTick
  const lang = currentLang.value
  const canShowPrice = props.sysConfig?.show_price !== false || props.isLoggedIn
  const canShowExpire = props.sysConfig?.show_expire !== false

  return props.servers.map((server) => {
    const online = isServerOnline(server, now)
    const cpuPct = Math.max(0, Math.min(100, Number(server.cpu) || 0))
    const cores = Number(server.cpu_cores) || 0
    const load = parseLoadAvg(server.load_avg)
    const ramTotal = Number(server.ram_total) || 0
    const ramUsed = Number(server.ram_used) || 0
    const ramPct = ramTotal > 0 ? Math.min(100, (ramUsed / ramTotal) * 100) : 0
    const swapTotal = Number(server.swap_total) || 0
    const swapUsed = Number(server.swap_used) || 0
    const swapPct = swapTotal > 0 ? Math.min(100, (swapUsed / swapTotal) * 100) : 0
    const diskTotal = Number(server.disk_total) || 0
    const diskUsed = Number(server.disk_used) || 0
    const diskPct = diskTotal > 0 ? Math.min(100, (diskUsed / diskTotal) * 100) : 0
    const diskIoValid = hasValidDiskIo(server.disk)
    const gpus = parseGpuInfo(server.gpu_info)
    const forecast = computeTrafficForecast(server, now)
    const trafficInline = formatTrafficInlineSummary(forecast, lang)
    const flagCode = getFlagRegionCode(server.region)
    const hasV4 = isStringFlagEnabled(server.ip_v4)
    const hasV6 = isStringFlagEnabled(server.ip_v6)
    const ipLabel = `${hasV4 ? 'v4' : ''}${hasV4 && hasV6 ? '+' : ''}${hasV6 ? 'v6' : ''}`
    const uptimeText = server.boot_time ? formatUptime(server.boot_time, lang, now) : ''
    const joinTs = server.created_timestamp || server.timestamp
    const joinDateText = joinTs ? formatShortDate(joinTs) : ''
    const priceText = canShowPrice ? formatServerPrice(server, lang) : ''
    const expireInfo = canShowExpire ? computeExpireSummary(server.expire_date, lang, now) : { configured: false }
    const tags = parseTags(server.tags)
    const editUrl = props.isLoggedIn
      ? buildAdminEntryUrl({ editServerId: server.id, apiIndex: server.apiIndex || 0 })
      : ''

    // Build normalized probe lookup per probe key (strictly false=blank, null=Timeout, 0=valid)
    const probes = {}
    for (const key of ['ct', 'cu', 'cm', 'bd', 'node_1', 'node_2', 'node_3', 'node_4']) {
      const ping = normalizeProbeValue(server[`ping_${key}`])
      const loss = normalizeProbeValue(server[`loss_${key}`])
      probes[key] = {
        active: ping.state !== 'disabled' || loss.state !== 'disabled',
        ping,
        loss
      }
    }

    return {
      key: server._key || `${server.apiIndex || 0}:${server.id}`,
      server,
      online,
      cpuPct,
      cores,
      load,
      ramPct,
      ramUsed,
      ramTotal,
      swapUsed,
      swapTotal,
      swapPct,
      diskPct,
      diskUsed,
      diskTotal,
      diskIoValid,
      gpus,
      forecast,
      trafficInline,
      flagCode,
      flagUrl: flagCode ? getBackendStaticAssetUrl(`flags/${flagCode}.svg`, server.apiIndex || 0) : '',
      osUrl: getBackendStaticAssetUrl(getOSIconPath(server.os), server.apiIndex || 0),
      osName: getOSDisplayName(server.os),
      regionName: getRegionDisplayName(server.region, lang),
      hasV4,
      hasV6,
      ipLabel,
      uptimeText: uptimeText === '--' ? '' : uptimeText,
      joinTs,
      joinDateText: joinDateText === '--' ? '' : joinDateText,
      priceText,
      expireInfo,
      tags,
      probes,
      editUrl
    }
  })
})

const forecastBadgeClass = (status) => {
  switch (status) {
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
}

const handleHeaderSort = (col) => {
  if (!col.sortable || !col.sortKey) return
  emit('sort', col.sortKey)
}

const openEdit = (vm) => {
  if (!vm.editUrl) return
  window.location.assign(vm.editUrl)
}
</script>

<template>
  <div class="space-y-1.5">
    <!-- Narrow-screen guard alert (only shown when triggered) -->
    <div v-if="detailMode && layout.narrowGuardActive" class="flex items-center gap-1.5 px-1 text-[11px] text-amber-500">
      <Icon icon="tabler:device-tablet" width="13" height="13" />
      <span>{{ t('colNarrowGuardTip') }}</span>
    </div>

    <!-- Scrollable Freeze-Pane Table Container -->
    <div
      ref="scrollContainerRef"
      data-table-scroller="true"
      class="w-full overflow-x-auto rounded-xl border border-border/70 bg-card"
    >
      <div
        class="divide-y divide-border/50"
        :style="{
          width: (detailMode || hasAnyCustomWidth) ? `${layout.totalWidthPx}px` : undefined,
          minWidth: (detailMode || hasAnyCustomWidth) ? '100%' : `${Math.max(820, layout.totalWidthPx)}px`
        }"
      >
        <!-- ==================== TABLE HEADER ==================== -->
        <div
          class="grid items-center bg-muted text-[11px] font-medium text-muted-foreground select-none"
          :style="gridStyle"
        >
          <div
            v-for="(col, colIdx) in layout.columns"
            :key="col.key"
            class="group/th relative flex h-9 items-center gap-1 whitespace-nowrap"
            :class="[
              ['os', 'actions'].includes(col.key) ? 'justify-center px-1' : 'justify-between px-2',
              columnDividerClass(col, colIdx, layout.columns.length),
              stickyHeaderClass(col)
            ]"
            :style="cellStickyStyle(col)"
          >
            <HoverTooltip placement="top" max-width="260px" class="min-w-0">
              <button
                type="button"
                class="flex min-w-0 items-center gap-1 text-left"
                :class="col.sortable ? 'cursor-pointer hover:text-foreground' : 'cursor-default'"
                @click="handleHeaderSort(col)"
              >
                <span class="truncate">{{ getColumnLabel(col, sysConfig, t) }}</span>
                <span
                  v-if="col.sortable && sortKey === col.sortKey"
                  class="shrink-0 text-emerald-600 dark:text-emerald-400"
                >
                  {{ sortDir === 1 ? '↑' : '↓' }}
                </span>
              </button>
              <template #content>
                <div class="w-56 space-y-1 text-[11px] leading-relaxed">
                  <div class="font-semibold text-foreground">{{ getColumnLabel(col, sysConfig, t) }}</div>
                  <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                </div>
              </template>
            </HoverTooltip>

            <!-- Inline Pin/Unpin button in Detail Mode -->
            <button
              v-if="detailMode && col.pinnable"
              type="button"
              class="inline-flex size-5 shrink-0 items-center justify-center rounded transition-colors"
              :class="col.isPinnedPref
                ? 'text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400'
                : 'text-muted-foreground/45 hover:bg-muted hover:text-foreground'"
              :title="t('colPinTip')"
              :aria-label="`${t('colPinTip')} ${getColumnLabel(col, sysConfig, t)}`"
              @click.stop="emit('toggle-pin', col.key)"
            >
              <Icon :icon="col.isPinnedPref ? 'tabler:pin-filled' : 'tabler:pin'" width="12" height="12" />
            </button>

            <!-- Column Resize Handle (drag to resize, double-click to reset width) -->
            <div
              v-if="col.resizable"
              role="separator"
              aria-orientation="vertical"
              :data-resize-handle="col.key"
              :title="t('colResizeTip')"
              class="absolute right-0 top-0 bottom-0 z-30 flex w-2.5 cursor-col-resize items-center justify-end pr-[1px] touch-none"
              @pointerdown="startColumnResize(col, $event)"
              @click.stop
              @dblclick.stop="emit('reset-column-width', col.key)"
            >
              <span
                class="w-[2px] rounded-full transition-colors"
                :class="resizingKey === col.key
                  ? 'h-full bg-emerald-500'
                  : 'h-4 bg-transparent group-hover/th:bg-emerald-500/75'"
              />
            </div>
          </div>
        </div>

        <!-- ==================== DATA ROWS ==================== -->
        <div
          v-for="vm in rowViewModels"
          :key="vm.key"
          role="button"
          tabindex="0"
          :data-row-status="vm.online ? 'online' : 'offline'"
          class="group grid cursor-pointer items-stretch text-xs transition-colors tabular-nums"
          :class="[
            isMultiLine ? 'min-h-[56px]' : 'h-11',
            vm.online ? 'row-surface-online' : 'row-surface-offline'
          ]"
          :style="gridStyle"
          @click="emit('select-node', vm.server)"
          @keydown.enter.prevent="emit('select-node', vm.server)"
        >
          <div
            v-for="(col, colIdx) in layout.columns"
            :key="col.key"
            class="flex min-w-0 items-center"
            :class="[
              ['os', 'actions'].includes(col.key) ? 'justify-center px-1' : 'justify-start px-2',
              columnDividerClass(col, colIdx, layout.columns.length),
              stickyCellClass(col, vm.online)
            ]"
            :style="cellStickyStyle(col)"
          >
            <!-- 1. OS -->
            <template v-if="col.key === 'os'">
              <img :src="vm.osUrl" :alt="vm.osName" class="size-4 shrink-0" loading="lazy">
            </template>

            <!-- 3. NODE NAME (+ Line 2 Group/Region in Multi-line Detail) -->
            <template v-else-if="col.key === 'name'">
              <div class="flex min-w-0 w-full flex-col justify-center">
                <div class="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
                  <img
                    v-if="vm.flagUrl"
                    :src="vm.flagUrl"
                    :alt="vm.regionName"
                    class="size-4 shrink-0 rounded-[2px] object-cover"
                    loading="lazy"
                  >
                  <span class="truncate font-semibold text-foreground">{{ vm.server.name }}</span>
                  <span
                    v-if="!vm.online"
                    class="shrink-0 rounded bg-rose-500/15 px-1 py-0.5 text-[10px] font-medium text-rose-500"
                  >
                    {{ t('offline') }}
                  </span>
                </div>
                <div
                  v-if="isMultiLine"
                  class="mt-0.5 truncate text-[10px] text-muted-foreground"
                >
                  <template v-if="vm.server.server_group || vm.regionName">
                    {{ [vm.server.server_group, vm.regionName].filter(Boolean).join(' · ') }}
                  </template>
                </div>
              </div>
            </template>

            <!-- 4. CPU (+ Line 2 Load 1/5/15 in Multi-line Detail) -->
            <template v-else-if="col.key === 'cpu'">
              <HoverTooltip placement="top" class="w-full">
                <div class="flex w-full flex-col justify-center">
                  <div class="flex w-full items-center gap-1.5 whitespace-nowrap">
                    <span class="w-8 shrink-0 text-right text-[11px] font-medium tabular-nums">{{ vm.cpuPct.toFixed(0) }}%</span>
                    <ProgressBar :percentage="vm.cpuPct" :tone="getUsageTone(vm.cpuPct)" :height="4" />
                  </div>
                  <div v-if="isMultiLine" class="mt-0.5 truncate text-right text-[10px] text-muted-foreground tabular-nums">
                    {{ vm.load.load1.toFixed(2) }}/{{ vm.load.load5.toFixed(2) }}/{{ vm.load.load15.toFixed(2) }}
                  </div>
                </div>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px] tabular-nums">
                    <div class="font-semibold text-foreground">CPU: {{ vm.cpuPct.toFixed(1) }}% {{ vm.cores ? `(${vm.cores}C)` : '' }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1 text-foreground/90">
                      Load: {{ vm.load.load1.toFixed(2) }} / {{ vm.load.load5.toFixed(2) }} / {{ vm.load.load15.toFixed(2) }}
                      <div v-if="vm.server.cpu_info" class="truncate text-muted-foreground">{{ vm.server.cpu_info }}</div>
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- 5. MEMORY (+ Line 2 Used/Total in Multi-line Detail) -->
            <template v-else-if="col.key === 'memory'">
              <HoverTooltip placement="top" class="w-full">
                <div class="flex w-full flex-col justify-center">
                  <div class="flex w-full items-center gap-1.5 whitespace-nowrap">
                    <span class="w-8 shrink-0 text-right text-[11px] font-medium tabular-nums">{{ vm.ramPct.toFixed(0) }}%</span>
                    <ProgressBar :percentage="vm.ramPct" :tone="getUsageTone(vm.ramPct)" :height="4" />
                  </div>
                  <div v-if="isMultiLine" class="mt-0.5 truncate text-right text-[10px] text-muted-foreground tabular-nums">
                    {{ formatMbCompact(vm.ramUsed) }} / {{ formatMbCompact(vm.ramTotal) }}
                  </div>
                </div>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px] tabular-nums">
                    <div class="font-semibold text-foreground">{{ t('colMemory') }}: {{ vm.ramPct.toFixed(1) }}%</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      <div>RAM: {{ formatMb(vm.ramUsed) }} / {{ formatMb(vm.ramTotal) }}</div>
                      <div v-if="vm.swapTotal > 0" class="text-muted-foreground">Swap: {{ formatMb(vm.swapUsed) }} / {{ formatMb(vm.swapTotal) }}</div>
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- 6. DISK (+ Line 2 Used/Total in Multi-line Detail) -->
            <template v-else-if="col.key === 'disk'">
              <HoverTooltip placement="top" class="w-full">
                <div class="flex w-full flex-col justify-center">
                  <div class="flex w-full items-center gap-1.5 whitespace-nowrap">
                    <span class="w-8 shrink-0 text-right text-[11px] font-medium tabular-nums">{{ vm.diskPct.toFixed(0) }}%</span>
                    <ProgressBar :percentage="vm.diskPct" :tone="getUsageTone(vm.diskPct)" :height="4" />
                  </div>
                  <div v-if="isMultiLine" class="mt-0.5 truncate text-right text-[10px] text-muted-foreground tabular-nums">
                    {{ formatMbCompact(vm.diskUsed) }} / {{ formatMbCompact(vm.diskTotal) }}
                  </div>
                </div>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px] tabular-nums">
                    <div class="font-semibold text-foreground">{{ t('colDisk') }}: {{ vm.diskPct.toFixed(1) }}%</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      {{ formatMb(vm.diskUsed) }} / {{ formatMb(vm.diskTotal) }}
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- 7. TRAFFIC (5-slot aligned sub-grid + Line 2 aligned breakdown in Multi-line Detail) -->
            <template v-else-if="col.key === 'traffic'">
              <HoverTooltip placement="top" max-width="340px" class="w-full">
                <div class="flex w-full min-w-0 flex-col justify-center">
                  <div
                    data-traffic-grid="true"
                    class="grid w-full min-w-0 grid-cols-[46px_30px_54px_28px_minmax(0,1fr)] items-center gap-1.5 whitespace-nowrap tabular-nums"
                  >
                    <span class="truncate text-right text-[11px] font-semibold" :class="forecastBadgeClass(vm.forecast.status)">
                      {{ vm.trafficInline.pctText }}
                    </span>
                    <ProgressBar
                      :percentage="vm.forecast.hasLimit ? vm.forecast.usagePercent : 0"
                      :tone="vm.forecast.status"
                      :height="4"
                    />
                    <span class="truncate text-right text-[11px] text-muted-foreground">
                      {{ vm.trafficInline.remainText }}
                    </span>
                    <span class="truncate text-right text-[11px] text-muted-foreground/80">
                      {{ vm.trafficInline.resetText }}
                    </span>
                    <span class="truncate text-left text-[11px] font-medium" :class="forecastBadgeClass(vm.forecast.status)">
                      {{ vm.trafficInline.forecastBadge }}
                    </span>
                  </div>
                  <div
                    v-if="isMultiLine"
                    class="mt-0.5 grid w-full min-w-0 grid-cols-[62px_62px_minmax(0,1fr)] items-center gap-1.5 text-[10px] text-muted-foreground tabular-nums"
                  >
                    <span class="truncate">↑{{ formatBytesCompact(vm.forecast.txMonthly) }}</span>
                    <span class="truncate">↓{{ formatBytesCompact(vm.forecast.rxMonthly) }}</span>
                    <span class="truncate text-right">
                      {{ formatBytesCompact(vm.forecast.dailyAvgBytes) }}/{{ t('trafficDayUnit') }} · {{ formatDaysLeft(vm.forecast.daysUntilReset, currentLang) }}
                    </span>
                  </div>
                </div>
                <template #content>
                  <TrafficTooltipContent :forecast="vm.forecast" />
                </template>
              </HoverTooltip>
            </template>

            <!-- 8. RATE (2-column aligned up/down sub-grid + Line 2 Cumulative Traffic in Multi-line Detail) -->
            <template v-else-if="col.key === 'rate'">
              <div class="flex w-full min-w-0 flex-col justify-center whitespace-nowrap">
                <div data-rate-grid="true" class="grid w-full grid-cols-2 gap-1.5 text-[11px] tabular-nums">
                  <span class="truncate text-emerald-600 dark:text-emerald-400">
                    ↑{{ formatSpeedCompact(vm.server.net_out_speed) }}
                  </span>
                  <span class="truncate text-sky-600 dark:text-sky-400">
                    ↓{{ formatSpeedCompact(vm.server.net_in_speed) }}
                  </span>
                </div>
                <div v-if="isMultiLine" class="mt-0.5 grid w-full grid-cols-2 gap-1.5 text-[10px] text-muted-foreground tabular-nums">
                  <span class="truncate">Σ↑{{ formatBytesCompact(vm.server.net_tx) }}</span>
                  <span class="truncate">↓{{ formatBytesCompact(vm.server.net_rx) }}</span>
                </div>
              </div>
            </template>

            <!-- 9. LATENCY SPARKLINE -->
            <template v-else-if="col.key === 'latency'">
              <ThreeNetSparkline
                :server="vm.server"
                :sys-config="sysConfig"
                compact
                @open-ping="emit('open-ping', $event)"
              />
            </template>

            <!-- ==================== EXTENDED DETAIL COLUMNS (MISSING = PURE BLANK!) ==================== -->

            <!-- Load 1/5/15 (Single-line Detail only) -->
            <template v-else-if="col.key === 'load'">
              <HoverTooltip placement="top" class="w-full">
                <div
                  class="grid w-full grid-cols-3 gap-1 text-right text-[11px] font-medium tabular-nums"
                  :class="(vm.cores > 0 && vm.load.load1 >= vm.cores) ? 'text-amber-500' : 'text-foreground/90'"
                >
                  <span class="truncate">{{ vm.load.load1.toFixed(2) }}</span>
                  <span class="truncate opacity-80">{{ vm.load.load5.toFixed(2) }}</span>
                  <span class="truncate opacity-70">{{ vm.load.load15.toFixed(2) }}</span>
                </div>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colLoad') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      1m: {{ vm.load.load1.toFixed(2) }} · 5m: {{ vm.load.load5.toFixed(2) }} · 15m: {{ vm.load.load15.toFixed(2) }}
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Cores / Arch -->
            <template v-else-if="col.key === 'coresArch'">
              <HoverTooltip v-if="vm.cores || vm.server.arch" placement="top">
                <span class="truncate text-[11px] text-muted-foreground">
                  {{ [vm.cores ? `${vm.cores}C` : '', vm.server.arch].filter(Boolean).join(' · ') }}
                </span>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colCoresArch') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      {{ vm.server.cpu_info || `${vm.cores}C` }} {{ vm.server.arch ? `(${vm.server.arch})` : '' }}
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- RAM Used / Total (Single-line Detail) -->
            <template v-else-if="col.key === 'ramDetail'">
              <HoverTooltip v-if="vm.ramTotal > 0" placement="top">
                <span class="truncate text-[11px] text-muted-foreground">
                  {{ formatMbCompact(vm.ramUsed) }} / {{ formatMbCompact(vm.ramTotal) }}
                </span>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colRamDetail') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">{{ formatMb(vm.ramUsed) }} / {{ formatMb(vm.ramTotal) }} ({{ vm.ramPct.toFixed(1) }}%)</div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Swap (Blank if no Swap configured) -->
            <template v-else-if="col.key === 'swap'">
              <HoverTooltip v-if="vm.swapTotal > 0 || vm.swapUsed > 0" placement="top">
                <span class="truncate text-[11px]" :class="vm.swapPct >= 80 ? 'text-amber-500' : 'text-muted-foreground'">
                  {{ formatMbCompact(vm.swapUsed) }} / {{ formatMbCompact(vm.swapTotal) }}
                </span>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">Swap</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">{{ formatMb(vm.swapUsed) }} / {{ formatMb(vm.swapTotal) }} ({{ vm.swapPct.toFixed(1) }}%)</div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Disk Used / Total (Single-line Detail) -->
            <template v-else-if="col.key === 'diskDetail'">
              <HoverTooltip v-if="vm.diskTotal > 0" placement="top">
                <span class="truncate text-[11px] text-muted-foreground">
                  {{ formatMbCompact(vm.diskUsed) }} / {{ formatMbCompact(vm.diskTotal) }}
                </span>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colDiskDetail') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">{{ formatMb(vm.diskUsed) }} / {{ formatMb(vm.diskTotal) }} ({{ vm.diskPct.toFixed(1) }}%)</div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Disk IO (Pure blank when node has no Disk IO) -->
            <template v-else-if="col.key === 'diskIo'">
              <HoverTooltip v-if="vm.diskIoValid" placement="top" class="w-full">
                <div class="grid w-full grid-cols-2 gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                  <span class="truncate">R {{ formatSpeedCompact(vm.server.disk.read_bps) }}</span>
                  <span class="truncate">W {{ formatSpeedCompact(vm.server.disk.write_bps) }}</span>
                </div>
                <template #content>
                  <div class="w-60 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colDiskIo') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1 font-mono text-[10.5px]">
                      <div>Read: {{ formatSpeed(vm.server.disk.read_bps) }} ({{ Math.round(vm.server.disk.read_iops || 0) }} IOPS)</div>
                      <div>Write: {{ formatSpeed(vm.server.disk.write_bps) }} ({{ Math.round(vm.server.disk.write_iops || 0) }} IOPS)</div>
                      <div>Await: {{ Number(vm.server.disk.await_ms || 0).toFixed(1) }}ms · Util: {{ Number(vm.server.disk.util || 0).toFixed(1) }}%</div>
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- GPU (Pure blank when node has no GPU) -->
            <template v-else-if="col.key === 'gpu'">
              <HoverTooltip v-if="vm.gpus.length > 0" placement="top">
                <span class="truncate rounded bg-sky-500/10 px-1.5 py-0.5 text-[11px] font-medium text-sky-600 dark:text-sky-300">
                  {{ vm.gpus.length === 1 && vm.gpus[0].info != null ? `${vm.gpus[0].name || 'GPU'} ${Number(vm.gpus[0].info).toFixed(0)}%` : `GPU ×${vm.gpus.length}` }}
                </span>
                <template #content>
                  <div class="w-60 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colGpu') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      <div v-for="g in vm.gpus" :key="`${g.id}-${g.name}`">
                        {{ g.name || `GPU ${g.id}` }}<template v-if="g.info != null"> · {{ Number(g.info).toFixed(1) }}%</template>
                      </div>
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Monthly Up/Down Breakdown (Single-line Detail) -->
            <template v-else-if="col.key === 'trafficDetail'">
              <HoverTooltip placement="top" max-width="340px" class="w-full">
                <div class="grid w-full grid-cols-2 gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                  <span class="truncate">↑{{ formatBytesCompact(vm.forecast.txMonthly) }}</span>
                  <span class="truncate">↓{{ formatBytesCompact(vm.forecast.rxMonthly) }}</span>
                </div>
                <template #content>
                  <TrafficTooltipContent :forecast="vm.forecast" />
                </template>
              </HoverTooltip>
            </template>

            <!-- Daily Burn & Days Until Reset (Single-line Detail) -->
            <template v-else-if="col.key === 'trafficDaily'">
              <HoverTooltip placement="top" max-width="340px" class="w-full">
                <div class="flex w-full items-center justify-between gap-1 text-[11px] text-muted-foreground tabular-nums">
                  <span class="truncate">{{ formatBytesCompact(vm.forecast.dailyAvgBytes) }}/{{ t('trafficDayUnit') }}</span>
                  <span class="shrink-0 text-right opacity-85">{{ formatDaysLeft(vm.forecast.daysUntilReset, currentLang) }}</span>
                </div>
                <template #content>
                  <TrafficTooltipContent :forecast="vm.forecast" />
                </template>
              </HoverTooltip>
            </template>

            <!-- Cumulative Net TX/RX (Single-line Detail) -->
            <template v-else-if="col.key === 'netTotal'">
              <HoverTooltip placement="top" class="w-full">
                <div class="grid w-full grid-cols-2 gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                  <span class="truncate">↑{{ formatBytesCompact(vm.server.net_tx) }}</span>
                  <span class="truncate">↓{{ formatBytesCompact(vm.server.net_rx) }}</span>
                </div>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colNetTotal') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      ↑ {{ formatBytes(vm.server.net_tx) }} · ↓ {{ formatBytes(vm.server.net_rx) }}
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- TCP / UDP Connections -->
            <template v-else-if="col.key === 'connections'">
              <HoverTooltip v-if="(vm.server.tcp_conn || 0) > 0 || (vm.server.udp_conn || 0) > 0" placement="top" class="w-full">
                <div class="grid w-full grid-cols-2 gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                  <span class="truncate">T {{ vm.server.tcp_conn || 0 }}</span>
                  <span class="truncate">U {{ vm.server.udp_conn || 0 }}</span>
                </div>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colConnections') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      TCP: {{ (vm.server.tcp_conn || 0).toLocaleString() }} · UDP: {{ (vm.server.udp_conn || 0).toLocaleString() }}
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Processes -->
            <template v-else-if="col.key === 'processes'">
              <HoverTooltip v-if="(vm.server.processes || 0) > 0" placement="top">
                <span class="truncate text-[11px] text-muted-foreground">{{ vm.server.processes }}</span>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colProcesses') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">{{ vm.server.processes }}</div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- IPv4 / IPv6 Stack (Pure blank if neither available) -->
            <template v-else-if="col.key === 'ipStack'">
              <HoverTooltip v-if="vm.ipLabel" placement="top">
                <span class="rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {{ vm.ipLabel }}
                </span>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colIpStack') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      IPv4: {{ vm.hasV4 ? '✓' : '✗' }} · IPv6: {{ vm.hasV6 ? '✓' : '✗' }}
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Uptime (Pure blank if missing) -->
            <template v-else-if="col.key === 'uptime'">
              <HoverTooltip v-if="vm.uptimeText" placement="top">
                <span class="truncate text-[11px] text-muted-foreground">{{ vm.uptimeText }}</span>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colUptime') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">{{ vm.uptimeText }} ({{ formatDateTime(vm.server.boot_time) }})</div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Join Time (Pure blank if missing) -->
            <template v-else-if="col.key === 'joinTime'">
              <HoverTooltip v-if="vm.joinDateText" placement="top">
                <span class="truncate text-[11px] text-muted-foreground">{{ vm.joinDateText }}</span>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colJoinTime') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">{{ formatDateTime(vm.joinTs) }}</div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- OS & Kernel -->
            <template v-else-if="col.key === 'osKernel'">
              <HoverTooltip v-if="vm.server.os || vm.server.kernel_version" placement="top" class="w-full">
                <div class="flex w-full min-w-0 flex-col justify-center">
                  <span class="truncate text-[11px] text-foreground/85">{{ vm.server.os || vm.osName }}</span>
                  <span v-if="isMultiLine && vm.server.kernel_version" class="mt-0.5 truncate text-[10px] text-muted-foreground">
                    {{ vm.server.kernel_version }}
                  </span>
                </div>
                <template #content>
                  <div class="w-60 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colOsKernel') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      <div v-if="vm.server.os">OS: {{ vm.server.os }}</div>
                      <div v-if="vm.server.kernel_version">Kernel: {{ vm.server.kernel_version }}</div>
                      <div v-if="vm.server.agent_version">Agent: v{{ vm.server.agent_version }}</div>
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Billing / Expire (Pure blank if neither configured) -->
            <template v-else-if="col.key === 'billing'">
              <HoverTooltip v-if="vm.priceText || vm.expireInfo.configured" placement="top" class="w-full">
                <div class="flex w-full min-w-0 flex-col justify-center">
                  <span class="truncate text-[11px]">
                    <span v-if="vm.priceText" class="text-foreground/85">{{ vm.priceText }}</span>
                    <span v-if="!isMultiLine && vm.priceText && vm.expireInfo.configured" class="mx-1 opacity-50">·</span>
                    <span
                      v-if="!isMultiLine && vm.expireInfo.configured"
                      :class="vm.expireInfo.status === 'expired' || vm.expireInfo.status === 'danger' ? 'text-rose-500 font-medium' : vm.expireInfo.status === 'warning' ? 'text-amber-500 font-medium' : 'text-muted-foreground'"
                    >
                      {{ vm.expireInfo.label }}
                    </span>
                  </span>
                  <span
                    v-if="isMultiLine && vm.expireInfo.configured"
                    class="mt-0.5 truncate text-[10px]"
                    :class="vm.expireInfo.status === 'expired' || vm.expireInfo.status === 'danger' ? 'text-rose-500 font-medium' : vm.expireInfo.status === 'warning' ? 'text-amber-500 font-medium' : 'text-muted-foreground'"
                  >
                    {{ vm.expireInfo.date }} ({{ vm.expireInfo.label }})
                  </span>
                </div>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colBilling') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      <div v-if="vm.priceText">{{ t('price') }}: {{ vm.priceText }}</div>
                      <div v-if="vm.expireInfo.configured">{{ t('expire') }}: {{ vm.expireInfo.date }} ({{ vm.expireInfo.label }})</div>
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Individual Probe Columns (ct, cu, cm, bd, node_1..4): false -> PURE BLANK, null -> Timeout, 0 -> valid! -->
            <template v-else-if="col.probeKey">
              <HoverTooltip v-if="vm.probes[col.probeKey]?.active" placement="top" class="w-full">
                <div class="flex w-full items-center justify-between gap-1 text-[11px] tabular-nums">
                  <span class="truncate font-medium" :class="getLatencyToneClass(vm.probes[col.probeKey].ping)">
                    <template v-if="vm.probes[col.probeKey].ping.state === 'timeout'">{{ t('timeout') }}</template>
                    <template v-else-if="vm.probes[col.probeKey].ping.state === 'ok'">{{ Math.round(vm.probes[col.probeKey].ping.value) }}ms</template>
                    <template v-else>--</template>
                  </span>
                  <span
                    v-if="vm.probes[col.probeKey].loss.state !== 'disabled'"
                    class="shrink-0 text-right text-[10px] text-muted-foreground"
                  >
                    {{ vm.probes[col.probeKey].loss.state === 'timeout' ? t('timeout') : `${Number(vm.probes[col.probeKey].loss.value).toFixed(vm.probes[col.probeKey].loss.value === 0 ? 0 : 1)}%` }}
                  </span>
                </div>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ getColumnLabel(col, sysConfig, t) }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">
                      {{ t('latency') }}:
                      {{ vm.probes[col.probeKey].ping.state === 'timeout' ? t('timeout') : vm.probes[col.probeKey].ping.state === 'ok' ? `${Math.round(vm.probes[col.probeKey].ping.value)}ms` : '--' }}
                      <template v-if="vm.probes[col.probeKey].loss.state !== 'disabled'">
                        · {{ t('loss') }}:
                        {{ vm.probes[col.probeKey].loss.state === 'timeout' ? t('timeout') : `${Number(vm.probes[col.probeKey].loss.value).toFixed(vm.probes[col.probeKey].loss.value === 0 ? 0 : 1)}%` }}
                      </template>
                    </div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Custom Tags (Pure blank when empty) -->
            <template v-else-if="col.key === 'tags'">
              <HoverTooltip v-if="vm.tags.length > 0" placement="top" class="w-full">
                <div class="flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap">
                  <span
                    v-for="tag in vm.tags.slice(0, 2)"
                    :key="tag"
                    class="truncate rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                  >
                    {{ tag }}
                  </span>
                  <span v-if="vm.tags.length > 2" class="shrink-0 text-[10px] text-muted-foreground">
                    +{{ vm.tags.length - 2 }}
                  </span>
                </div>
                <template #content>
                  <div class="w-56 space-y-1 text-[11px]">
                    <div class="font-semibold">{{ t('colTags') }}</div>
                    <p class="text-muted-foreground">{{ getColumnPurpose(col, currentLang) }}</p>
                    <div class="border-t border-border/60 pt-1">{{ vm.tags.join(' · ') }}</div>
                  </div>
                </template>
              </HoverTooltip>
            </template>

            <!-- Logged-in Edit Action -->
            <template v-else-if="col.key === 'actions'">
              <HoverTooltip placement="top">
                <button
                  type="button"
                  class="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400"
                  :aria-label="`${t('editNode')} ${vm.server.name}`"
                  @click.stop="openEdit(vm)"
                >
                  <Icon icon="tabler:edit" width="15" height="15" />
                </button>
                <template #content>
                  <span class="whitespace-nowrap text-[11px]">{{ t('editNodeTip') }}</span>
                </template>
              </HoverTooltip>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
