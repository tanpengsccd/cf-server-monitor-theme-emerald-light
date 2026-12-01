<script setup>
import { Icon } from '@iconify/vue'
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ColumnManagerPopover from '../components/ColumnManagerPopover.vue'
import LiveConnectionTimeoutModal from '../components/LiveConnectionTimeoutModal.vue'
import NodeCard from '../components/NodeCard.vue'
import NodeList from '../components/NodeList.vue'
import OverviewStats from '../components/OverviewStats.vue'
import PingQuickModal from '../components/PingQuickModal.vue'
import ServerDetailModal from '../components/ServerDetailModal.vue'
import { useClientPreferences } from '../composables/useClientPreferences.js'
import { usePerformanceSettings } from '../composables/usePerformanceSettings.js'
import { useThemeOptions } from '../composables/useThemeOptions.js'
import { useVisibilityLifecycle } from '../composables/useVisibilityLifecycle.js'
import { buildServerKey, createLiveSocket, fetchServersAll, isServerOnline } from '../utils/api.js'
import { currentLang, t } from '../utils/i18n.js'
import { sortServers } from '../utils/nodeSort.js'
import { getRegionDisplayName } from '../utils/regionNames.js'
import { appendLiveLatencyPoint, mergeServerSample } from '../utils/sampleMerge.js'

const appState = inject('appState')
const { themeOptions } = useThemeOptions()
const { perf } = usePerformanceSettings()
const {
  viewMode,
  detailMode,
  rowDensity,
  pinnedColumns,
  hiddenColumns,
  columnWidths,
  sortKey,
  sortDir,
  offlineLast,
  selectedGroup,
  latencyWindow,
  editOpenMode,
  selectSortKey,
  toggleSortDir,
  toggleDetailMode,
  toggleRowDensity,
  toggleColumnPin,
  toggleColumnVisibility,
  setColumnWidth,
  resetColumnWidth,
  setLatencyWindow,
  toggleEditOpenMode,
  resetColumnPreferences
} = useClientPreferences()

const tableLayoutMeta = ref({ availableColumns: [], narrowGuardActive: false })
const selectedRegion = ref('')

const loading = ref(true)
const loadError = ref('')
const hasCorsError = ref(false)
const servers = ref([])
const stats = ref({
  total: 0,
  online: 0,
  offline: 0,
  globalSpeedIn: 0,
  globalSpeedOut: 0,
  globalNetTx: 0,
  globalNetRx: 0
})
const regionStats = ref({})
const sysConfig = ref({
  show_price: true,
  show_expire: true,
  show_tf: true,
  show_three_net_details: true
})
const searchQuery = ref('')
const nowTick = ref(Date.now())

// Detail Modal & Ping Quick Modal state (both reuse homepage subscribe=all WS!)
const activeDetailKey = ref('')
const activePingKey = ref('')

const detailModalOpen = computed({
  get: () => Boolean(activeDetailKey.value),
  set: (v) => { if (!v) activeDetailKey.value = '' }
})

const pingModalOpen = computed({
  get: () => Boolean(activePingKey.value),
  set: (v) => { if (!v) activePingKey.value = '' }
})

const activeDetailServer = computed(() =>
  activeDetailKey.value ? servers.value.find(s => s._key === activeDetailKey.value) || null : null
)

const activePingServer = computed(() =>
  activePingKey.value ? servers.value.find(s => s._key === activePingKey.value) || null : null
)

const mergedSysConfig = computed(() => ({
  ...sysConfig.value,
  ...(appState.probeNameConfig.value || {})
}))

// WS lifecycle & throttled batch buffer (at most 1 reactive flush per perf.renderThrottleMs >= 1000ms)
let liveSockets = []
let serverIdsByApiIndex = new Map()
const pendingSamples = new Map()
let flushTimer = null
const showTimeoutModal = ref(false)
const userDeclinedTimeout = ref(false)
let destroyed = false

const clearFlushTimer = () => {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
}

const recomputeLiveStats = (list, now) => {
  let online = 0
  let speedIn = 0
  let speedOut = 0
  let netRx = 0
  let netTx = 0

  for (const s of list) {
    const isUp = isServerOnline(s, now)
    if (isUp) {
      online += 1
      speedIn += Number(s.net_in_speed) || 0
      speedOut += Number(s.net_out_speed) || 0
    }
    netRx += Number(s.net_rx) || 0
    netTx += Number(s.net_tx) || 0
  }

  stats.value = {
    total: list.length,
    online,
    offline: list.length - online,
    globalSpeedIn: speedIn,
    globalSpeedOut: speedOut,
    globalNetRx: netRx,
    globalNetTx: netTx
  }
}

const flushPendingSamples = () => {
  flushTimer = null
  if (destroyed || pendingSamples.size === 0) return

  const now = Date.now()
  nowTick.value = now
  const maxPoints = sysConfig.value?.latency_window?.points || 20
  const showThreeNet = sysConfig.value?.show_three_net_details === true
  const nextList = [...servers.value]
  const indexByKey = new Map(nextList.map((s, idx) => [s._key, idx]))
  let mutated = false

  for (const [key, entry] of pendingSamples.entries()) {
    const idx = indexByKey.get(key)
    if (idx === undefined) continue
    let updated = mergeServerSample(nextList[idx], entry.metrics, entry.ts)
    if (showThreeNet) {
      updated = appendLiveLatencyPoint(updated, entry.metrics, entry.ts, maxPoints)
    }
    nextList[idx] = updated
    mutated = true
  }

  pendingSamples.clear()

  if (mutated) {
    servers.value = nextList
    recomputeLiveStats(nextList, now)
  }
}

const enqueueSample = ({ apiIndex, serverId, ts, metrics }) => {
  const key = buildServerKey(serverId, apiIndex)
  const existing = pendingSamples.get(key)
  // Keep latest values within the throttle window by incrementally merging into the pending sample
  if (existing) {
    existing.metrics = { ...existing.metrics, ...metrics }
    existing.ts = ts
  } else {
    pendingSamples.set(key, { ts, metrics: { ...metrics } })
  }

  if (!flushTimer) {
    const delay = Math.max(1000, Number(perf.renderThrottleMs) || 1000)
    flushTimer = setTimeout(flushPendingSamples, delay)
  }
}

const closeAllSockets = () => {
  clearFlushTimer()
  pendingSamples.clear()
  for (const sock of liveSockets) {
    try { sock.close() } catch {}
  }
  liveSockets = []
}

const connectSockets = () => {
  closeAllSockets()
  if (destroyed || userDeclinedTimeout.value) return
  if (serverIdsByApiIndex.size === 0) return

  const statusMap = new Map()
  const syncOverallStatus = () => {
    const values = Array.from(statusMap.values())
    if (values.some(v => v === 'connected')) appState.setWsStatus('connected')
    else if (values.some(v => v === 'reconnecting')) appState.setWsStatus('reconnecting')
    else appState.setWsStatus('disconnected')
  }

  const timeoutMinutes = appState.wsTimeoutMinutes.value || 0

  // Multi-apiBase rule: each backend WS subscribes ONLY to its own server IDs!
  for (const [apiIndex, ids] of serverIdsByApiIndex.entries()) {
    if (!ids || ids.length === 0) continue
    const sock = createLiveSocket(
      'all',
      {
        timeoutMinutes,
        onBatchSample: enqueueSample,
        onStatus: ({ connected, reason }) => {
          statusMap.set(apiIndex, connected ? 'connected' : (reason === 'reconnecting' ? 'reconnecting' : 'disconnected'))
          syncOverallStatus()
        },
        onTimeout: () => {
          closeAllSockets()
          appState.setWsStatus('disconnected')
          showTimeoutModal.value = true
        }
      },
      apiIndex,
      ids
    )
    liveSockets.push(sock)
  }
}

const loadDashboard = async ({ initial = false } = {}) => {
  if (initial) loading.value = true
  loadError.value = ''
  hasCorsError.value = false

  const data = await fetchServersAll()
  if (destroyed) return

  if (data.servers.length === 0 && data.errors.length > 0) {
    const firstErr = data.errors[0]
    if (firstErr.needsTurnstile) {
      // TurnstileGate is triggered by http.js 403 handler
      loading.value = false
      return
    }
    loadError.value = firstErr.error || t('loadError')
    hasCorsError.value = data.errors.some(e => e.corsError)
    loading.value = false
    return
  }

  servers.value = data.servers
  stats.value = data.stats
  regionStats.value = data.regionStats
  sysConfig.value = data.sysConfig
  serverIdsByApiIndex = data.serverIdsByApiIndex
  nowTick.value = Date.now()
  loading.value = false

  connectSockets()
}

const handleTimeoutContinue = () => {
  showTimeoutModal.value = false
  userDeclinedTimeout.value = false
  loadDashboard({ initial: false })
}

const handleTimeoutClose = () => {
  showTimeoutModal.value = false
  userDeclinedTimeout.value = true
  closeAllSockets()
  appState.setWsStatus('disconnected')
}

// Page visibility stop-loss (theme-ai-prompt.md Section 3 Rule 6)
useVisibilityLifecycle({
  onHide: () => {
    closeAllSockets()
    appState.setWsStatus('paused')
  },
  onShow: () => {
    if (userDeclinedTimeout.value) return
    loadDashboard({ initial: false })
  }
})

onMounted(() => {
  loadDashboard({ initial: true })
})

onBeforeUnmount(() => {
  destroyed = true
  closeAllSockets()
})

// Groups
const groups = computed(() => {
  const seen = new Set()
  for (const s of servers.value) {
    const g = String(s.server_group || '').trim()
    if (g) seen.add(g)
  }
  return ['all', ...Array.from(seen)]
})

watch(groups, (list) => {
  if (selectedGroup.value !== 'all' && !list.includes(selectedGroup.value)) {
    selectedGroup.value = 'all'
  }
})

// Filtered + 9-way sorted list
const displayServers = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const lang = currentLang.value
  const regionFilter = selectedRegion.value.trim().toUpperCase()

  const filtered = servers.value.filter((srv) => {
    if (selectedGroup.value !== 'all' && String(srv.server_group || '').trim() !== selectedGroup.value) {
      return false
    }
    if (regionFilter && String(srv.region || '').trim().toUpperCase() !== regionFilter) {
      return false
    }
    if (!q) return true
    const fields = [
      srv.name,
      srv.region,
      getRegionDisplayName(srv.region, lang),
      srv.os,
      srv.server_group,
      srv.tags,
      srv.arch,
      srv.ip_v4_address,
      srv.ip_v6_address,
      srv.ip_v4,
      srv.ip_v6
    ]
    return fields.some(f => String(f || '').toLowerCase().includes(q))
  })

  return sortServers(filtered, {
    sortKey: sortKey.value,
    sortDir: sortDir.value,
    offlineLast: offlineLast.value,
    isOnlineFn: isServerOnline,
    now: nowTick.value
  })
})

const sortOptions = computed(() => [
  { key: 'default', label: t('sortDefault') },
  { key: 'joinTime', label: t('sortJoinTime') },
  { key: 'name', label: t('sortName') },
  { key: 'trafficUsed', label: t('sortTrafficUsed') },
  { key: 'trafficRemaining', label: t('sortTrafficRemaining') },
  { key: 'disk', label: t('sortDisk') },
  { key: 'memory', label: t('sortMemory') },
  { key: 'cpu', label: t('sortCpu') },
  { key: 'load', label: t('sortLoad') }
])

const handleSelectNode = (server) => {
  activeDetailKey.value = server._key || buildServerKey(server.id, server.apiIndex || 0)
}

const handleOpenPing = (server) => {
  activePingKey.value = server._key || buildServerKey(server.id, server.apiIndex || 0)
}

const handleSelectRegion = (code) => {
  const normalized = String(code || '').trim().toUpperCase()
  selectedRegion.value = (!normalized || selectedRegion.value === normalized) ? '' : normalized
}
</script>

<template>
  <main class="mx-auto w-full max-w-[1360px] flex-1 space-y-4 px-4 py-4">
    <!-- Optional Server-Configured Announcement Banner (theme_options) -->
    <div
      v-if="themeOptions.alertEnabled && (themeOptions.alertTitle || themeOptions.alertContent)"
      class="emerald-surface rounded-xl border border-emerald-500/25 px-4 py-3 text-xs"
    >
      <div v-if="themeOptions.alertTitle" class="mb-0.5 font-semibold text-foreground">
        {{ themeOptions.alertTitle }}
      </div>
      <div v-if="themeOptions.alertContent" class="whitespace-pre-line text-muted-foreground">
        {{ themeOptions.alertContent }}
      </div>
    </div>

    <!-- Loading State -->
    <div v-if="loading" class="flex flex-col items-center justify-center gap-2 py-20 text-xs text-muted-foreground">
      <Icon icon="tabler:loader-2" width="24" height="24" class="animate-spin text-emerald-500" />
      <span>{{ t('loading') }}</span>
    </div>

    <!-- Explicit Error State (never silent redirect) -->
    <div
      v-else-if="loadError"
      class="emerald-surface mx-auto max-w-xl space-y-2 rounded-xl border border-rose-500/35 bg-rose-500/8 p-5 text-xs"
    >
      <div class="flex items-center gap-2 font-semibold text-rose-500">
        <Icon icon="tabler:alert-triangle" width="18" height="18" />
        <span>{{ t('loadError') }}: {{ loadError }}</span>
      </div>
      <p v-if="hasCorsError" class="text-muted-foreground">{{ t('corsHint') }}</p>
      <button
        type="button"
        class="rounded-md bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
        @click="loadDashboard({ initial: true })"
      >
        {{ t('retry') }}
      </button>
    </div>

    <template v-else>
      <!-- Overview KPI Cards + Optional 2D World Map with Country Outlines -->
      <OverviewStats
        :stats="stats"
        :servers="servers"
        :region-stats="regionStats"
        :selected-region="selectedRegion"
        @select-region="handleSelectRegion"
      />

      <!-- Unified 2-Row Zero-Jump Toolbar: Big -> Small Mode Controls + Left-Aligned Search -->
      <div class="space-y-2">
        <!-- Row 1: Big -> Small Cascading Controls (Left-Anchored, Zero Jump) + Sort (Right-Anchored) -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <!-- 1. Big: Card View vs Row View (Always leftmost, fixed position) -->
            <div
              role="group"
              data-toolbar-view="true"
              class="inline-flex h-8 items-center overflow-hidden rounded-lg border border-border/70 bg-card p-0.5 text-xs"
            >
              <button
                type="button"
                class="inline-flex h-full items-center gap-1 rounded-md px-2.5 font-medium transition-colors"
                :class="viewMode === 'card'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'text-muted-foreground hover:text-foreground'"
                :title="t('viewCard')"
                @click="viewMode = 'card'"
              >
                <Icon icon="tabler:layout-grid" width="14" height="14" />
                <span>{{ t('viewCard') }}</span>
              </button>
              <button
                type="button"
                class="inline-flex h-full items-center gap-1 rounded-md px-2.5 font-medium transition-colors"
                :class="viewMode === 'list'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'text-muted-foreground hover:text-foreground'"
                :title="t('viewList')"
                @click="viewMode = 'list'"
              >
                <Icon icon="tabler:table" width="14" height="14" />
                <span>{{ t('viewList') }}</span>
              </button>
            </div>

            <!-- 2. Medium (Row View child): Compact vs Detail Left-Right Segmented Switch -->
            <template v-if="viewMode === 'list'">
              <span class="hidden h-4 w-px bg-border/70 sm:inline-block" aria-hidden="true" />
              <div
                role="group"
                data-toolbar-detail="true"
                class="inline-flex h-8 items-center overflow-hidden rounded-lg border border-border/70 bg-card p-0.5 text-xs"
                :title="t('detailModeTip')"
              >
                <button
                  type="button"
                  class="inline-flex h-full items-center gap-1 rounded-md px-2.5 font-medium transition-colors"
                  :class="!detailMode
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'text-muted-foreground hover:text-foreground'"
                  @click="detailMode = false"
                >
                  <Icon icon="tabler:list" width="14" height="14" />
                  <span>{{ t('compactMode') }}</span>
                </button>
                <button
                  type="button"
                  class="inline-flex h-full items-center gap-1 rounded-md px-2.5 font-medium transition-colors"
                  :class="detailMode
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'text-muted-foreground hover:text-foreground'"
                  @click="detailMode = true"
                >
                  <Icon icon="tabler:list-details" width="14" height="14" />
                  <span>{{ t('detailMode') }}</span>
                </button>
              </div>

              <!-- 3. Small (Detail Mode child): Single-Line vs Multi-Line Segmented Switch -->
              <template v-if="detailMode">
                <span class="hidden h-4 w-px bg-border/70 sm:inline-block" aria-hidden="true" />
                <div
                  role="group"
                  data-toolbar-density="true"
                  class="inline-flex h-8 items-center overflow-hidden rounded-lg border border-border/70 bg-card p-0.5 text-xs"
                  :title="t('rowDensityTip')"
                >
                  <button
                    type="button"
                    class="inline-flex h-full items-center rounded-md px-2.5 font-medium transition-colors"
                    :class="rowDensity === 'single'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'text-muted-foreground hover:text-foreground'"
                    @click="rowDensity = 'single'"
                  >
                    {{ t('rowSingleLine') }}
                  </button>
                  <button
                    type="button"
                    class="inline-flex h-full items-center rounded-md px-2.5 font-medium transition-colors"
                    :class="rowDensity === 'multi'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'text-muted-foreground hover:text-foreground'"
                    @click="rowDensity = 'multi'"
                  >
                    {{ t('rowMultiLine') }}
                  </button>
                </div>

                <!-- 4. Fine (Detail Mode child): Column Pinning & Visibility Manager -->
                <ColumnManagerPopover
                  data-toolbar-colmanager="true"
                  :available-columns="tableLayoutMeta.availableColumns"
                  :pinned-columns="pinnedColumns"
                  :hidden-columns="hiddenColumns"
                  :narrow-guard-active="tableLayoutMeta.narrowGuardActive"
                  :sys-config="mergedSysConfig"
                  @toggle-pin="toggleColumnPin"
                  @toggle-hide="toggleColumnVisibility"
                  @reset="resetColumnPreferences"
                />
              </template>
            </template>
          </div>

          <!-- 9-Dimension Sort Selector + Direction + Offline Last (Right-Anchored) -->
          <div
            data-toolbar-sort="true"
            class="ml-auto flex h-8 shrink-0 items-center overflow-hidden rounded-lg border border-border/70 bg-card text-xs"
          >
            <select
              :value="sortKey"
              :aria-label="t('sortLabel')"
              class="h-full bg-transparent pl-2.5 pr-1 text-xs font-medium text-foreground focus:outline-none"
              @change="e => selectSortKey(e.target.value)"
            >
              <option v-for="opt in sortOptions" :key="opt.key" :value="opt.key" class="bg-popover text-popover-foreground">
                {{ opt.label }}
              </option>
            </select>
            <button
              type="button"
              class="inline-flex h-full w-7 items-center justify-center border-l border-border/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              :title="sortDir === 1 ? t('sortAsc') : t('sortDesc')"
              @click="toggleSortDir"
            >
              <Icon :icon="sortDir === 1 ? 'tabler:sort-ascending' : 'tabler:sort-descending'" width="15" height="15" />
            </button>
            <button
              type="button"
              class="inline-flex h-full items-center gap-1 border-l border-border/60 px-2 text-[11px] font-medium transition-colors"
              :class="offlineLast
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'text-muted-foreground hover:bg-muted'"
              :title="t('offlineLast')"
              @click="offlineLast = !offlineLast"
            >
              <Icon icon="tabler:arrow-bar-to-down" width="13" height="13" />
              <span class="hidden sm:inline">{{ t('offlineLast') }}</span>
            </button>
          </div>
        </div>

        <!-- Row 2: Left-Aligned Search + Group Tabs + Optional Inline Detail Tip -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex max-w-full flex-wrap items-center gap-2">
            <!-- Left-Aligned Search -->
            <div data-toolbar-search="true" class="relative shrink-0">
              <Icon
                icon="tabler:search"
                width="14"
                height="14"
                class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                v-model="searchQuery"
                type="text"
                :placeholder="t('searchPlaceholder')"
                class="h-8 w-56 rounded-lg border border-border/70 bg-card pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-emerald-500/60 focus:outline-none sm:w-64"
              >
            </div>

            <!-- Group Tabs -->
            <div class="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-border/70 bg-muted/45 p-0.5">
              <button
                v-for="group in groups"
                :key="group"
                type="button"
                class="h-7 shrink-0 rounded-md px-2.5 text-xs font-medium transition-colors"
                :class="selectedGroup === group
                  ? 'bg-background text-emerald-600 shadow-xs dark:text-emerald-400'
                  : 'text-muted-foreground hover:text-foreground'"
                @click="selectedGroup = group"
              >
                {{ group === 'all' ? t('allNodes') : group }}
              </button>
            </div>

            <!-- Active Region Filter Chip (set by clicking a country/pin on the 2D World Map) -->
            <button
              v-if="selectedRegion"
              type="button"
              data-region-filter-chip="true"
              class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/12 px-2.5 text-xs font-medium text-emerald-600 transition-colors hover:bg-emerald-500/20 dark:text-emerald-400"
              :title="t('clearFilter')"
              @click="selectedRegion = ''"
            >
              <Icon icon="tabler:map-pin" width="13" height="13" />
              <span>{{ t('regionFilterLabel') }}: {{ getRegionDisplayName(selectedRegion, currentLang) }}</span>
              <Icon icon="tabler:x" width="13" height="13" />
            </button>
          </div>

          <!-- Inline Detail Mode Hint (Desktop Right, Zero Vertical Jump) -->
          <span
            v-if="viewMode === 'list' && detailMode"
            class="hidden items-center gap-1 text-[11px] text-muted-foreground xl:inline-flex"
          >
            <Icon icon="tabler:pin" width="12" height="12" class="text-emerald-500" />
            <span>{{ t('colManagerDesc') }}</span>
          </span>
        </div>
      </div>

      <!-- Empty state -->
      <div
        v-if="displayServers.length === 0"
        class="emerald-surface rounded-xl border border-border/70 py-14 text-center text-xs text-muted-foreground"
      >
        {{ t('noNodes') }}
      </div>

      <!-- Row View (Compact Single-Line OR Freeze-Pane Detail Table: 1-Line / 2-Line) -->
      <NodeList
        v-else-if="viewMode === 'list'"
        :servers="displayServers"
        :all-servers="servers"
        :sys-config="mergedSysConfig"
        :is-logged-in="appState.isLoggedIn.value"
        :detail-mode="detailMode"
        :row-density="rowDensity"
        :pinned-columns="pinnedColumns"
        :hidden-columns="hiddenColumns"
        :column-widths="columnWidths"
        :latency-window="latencyWindow"
        :edit-open-mode="editOpenMode"
        :sort-key="sortKey"
        :sort-dir="sortDir"
        :now-tick="nowTick"
        @select-node="handleSelectNode"
        @open-ping="handleOpenPing"
        @sort="selectSortKey"
        @toggle-pin="toggleColumnPin"
        @resize-column="({ key, width }) => setColumnWidth(key, width)"
        @reset-column-width="resetColumnWidth"
        @change-latency-window="setLatencyWindow"
        @toggle-edit-open-mode="toggleEditOpenMode"
        @layout-meta="meta => { tableLayoutMeta = meta }"
      />

      <!-- Card Grid View -->
      <div
        v-else
        class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      >
        <NodeCard
          v-for="srv in displayServers"
          :key="srv._key"
          :server="srv"
          :sys-config="mergedSysConfig"
          :is-logged-in="appState.isLoggedIn.value"
          :now-tick="nowTick"
          @select-node="handleSelectNode"
          @open-ping="handleOpenPing"
        />
      </div>
    </template>

    <!-- Homepage Full Detail Modal (reuses subscribe=all WS, zero extra WS) -->
    <ServerDetailModal
      v-model:open="detailModalOpen"
      :server="activeDetailServer"
      :sys-config="mergedSysConfig"
      :is-logged-in="appState.isLoggedIn.value"
    />

    <!-- Homepage Quick Ping Modal (reuses subscribe=all WS, single /api/history/all) -->
    <PingQuickModal
      v-model:open="pingModalOpen"
      :server="activePingServer"
      :sys-config="mergedSysConfig"
      :is-logged-in="appState.isLoggedIn.value"
    />

    <!-- Live WS Timeout Continuation Modal -->
    <LiveConnectionTimeoutModal
      :open="showTimeoutModal"
      @close="handleTimeoutClose"
      @continue="handleTimeoutContinue"
    />
  </main>
</template>
