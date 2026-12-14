<script setup>
import { Icon } from '@iconify/vue'
import { computed, defineAsyncComponent, inject, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ColumnManagerPopover from '../components/ColumnManagerPopover.vue'
import LiveConnectionTimeoutModal from '../components/LiveConnectionTimeoutModal.vue'
import NodeCard from '../components/NodeCard.vue'
import NodeList from '../components/NodeList.vue'
import OverviewStats from '../components/OverviewStats.vue'
import PingQuickModal from '../components/PingQuickModal.vue'
import ServerDetailModal from '../components/ServerDetailModal.vue'
import { useAdminSession } from '../composables/useAdminSession.js'
import { batchTargets } from '../utils/batchSelection.js'
import { useAdaptiveView, useClientPreferences } from '../composables/useClientPreferences.js'
import { usePerformanceSettings } from '../composables/usePerformanceSettings.js'
import { useThemeOptions } from '../composables/useThemeOptions.js'
import { useVisibilityLifecycle } from '../composables/useVisibilityLifecycle.js'
import { buildServerKey, createLiveSocket, fetchServersAll, getFlagRegionCode, isServerOnline } from '../utils/api.js'
import { buildAdminEntryUrl, getBackendStaticAssetUrl } from '../utils/config.js'
import { currentLang, t } from '../utils/i18n.js'
import { sortServers } from '../utils/nodeSort.js'
import { getRegionDisplayName } from '../utils/regionNames.js'
import { appendLiveLatencyPoint, mergeServerSample } from '../utils/sampleMerge.js'
import { openUrlInNewTab, shouldOpenEditInNewTab } from '../utils/viewport.js'

// Lazy-loaded Admin Modals (zero JS downloaded for unauthenticated visitors!)
const QuickDdnsModal = defineAsyncComponent(() => import('../components/admin/QuickDdnsModal.vue'))
const AddServerModal = defineAsyncComponent(() => import('../components/admin/AddServerModal.vue'))
const EditServerModal = defineAsyncComponent(() => import('../components/admin/EditServerModal.vue'))
const BatchEditModal = defineAsyncComponent(() => import('../components/admin/BatchEditModal.vue'))
const CopyCommandModal = defineAsyncComponent(() => import('../components/admin/CopyCommandModal.vue'))
const AutoDiscoveryModal = defineAsyncComponent(() => import('../components/admin/AutoDiscoveryModal.vue'))
const DeleteServerModal = defineAsyncComponent(() => import('../components/admin/DeleteServerModal.vue'))

const appState = inject('appState')
const route = useRoute()
const router = useRouter()
const {
  visitorPreviewMode,
  selectedApiIndex,
  adminGlobalDdnsEnabled,
  setFleetCounts,
  navigateAdmin,
  showAdminToast
} = useAdminSession()
const { themeOptions } = useThemeOptions()
const { perf } = usePerformanceSettings()
const {
  detailMode: savedDetail,
  rowDensity,
  pinnedColumns,
  hiddenColumns,
  columnWidths,
  sortKey,
  sortDir,
  offlineLast,
  selectedGroup,
  latencyWindow,
  selectSortKey,
  toggleSortDir,
  toggleColumnPin,
  toggleColumnVisibility,
  setColumnWidth,
  resetColumnWidth,
  setLatencyWindow,
  resetColumnPreferences
} = useClientPreferences()

const adminMode = computed(() => Boolean(appState.isLoggedIn.value && !visitorPreviewMode.value))
// Strictly Row-Only ("行风格") when managing servers in Admin Mode
const effectiveViewMode = computed(() => (adminMode.value ? 'list' : viewMode.value))

const root = ref(null)
const { viewMode, preference, band } = useAdaptiveView(root, visitorPreviewMode, appState.embedMode)
const expandedKey = ref('')
// Full tables on smaller layouts require a deliberate choice in this context.
const fullTable = ref(false)
const detailMode = computed({
  get: () => band.value === 'l' ? savedDetail.value : fullTable.value,
  set(value) {
    if (band.value === 'l') savedDetail.value = value
    else fullTable.value = value
  }
})
watch([band, adminMode], () => { fullTable.value = false })
watch([band, adminMode, effectiveViewMode, detailMode], async () => {
  const nodes = () => Array.from(root.value?.querySelectorAll('[data-node]') || [])
  const first = nodes().find(el => el.getBoundingClientRect().bottom > 104)
  if (!first) return
  const offset = first.getBoundingClientRect().top
  if (offset > 160) return
  await nextTick()
  const anchor = nodes().find(el => el.dataset.node === first.dataset.node)
  if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - offset)
})

const tableLayoutMeta = ref({ availableColumns: [], narrowGuardActive: false })
const selectedRegion = ref('')

const loading = ref(true)
const loadError = ref('')
const hasCorsError = ref(false)
const fleet = ref([])
const servers = computed(() => adminMode.value
  ? fleet.value.filter(s => s.apiIndex === selectedApiIndex.value && s._adminHydrated)
  : fleet.value.filter(s => !Number(s.is_hidden)))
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

// Admin-only management state (only populated when adminMode is true or hydrated on demand)
const adminApiSecret = ref('')
const adminSettings = ref({})
const adminSettingsLoaded = ref(false)
const editHydrating = ref(false)
const batchMode = ref(false)
const selectedIds = ref([])
const ddnsBusyMap = reactive({})
const syncingAllDdns = ref(false)
const refreshingCache = ref(false)

// Lazy admin modal states
const showAddModal = ref(false)
const showAutoDiscoveryModal = ref(false)
const showBatchEditModal = ref(false)
const quickDdnsServer = ref(null)
const quickDdnsAutoEnable = ref(false)
const editServerTarget = ref(null)
const copyCmdServer = ref(null)
const deleteServerTarget = ref(null)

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

const selectedServersForBatch = computed(() =>
  batchTargets(servers.value, selectedIds.value, selectedApiIndex.value))
const hiddenCount = computed(() => selectedIds.value.length -
  displayServers.value.filter(s => selectedIds.value.includes(s._key)).length)
const allSelected = computed(() => displayServers.value.length > 0 &&
  displayServers.value.every(s => selectedIds.value.includes(s._key)))
const canReorder = computed(() => adminMode.value && batchMode.value &&
  sortKey.value === 'default' && sortDir.value === 1 && !offlineLast.value &&
  !selectedRegion.value && !searchQuery.value.trim() && selectedGroup.value === 'all')

const hasAnyEnabledDdnsNode = computed(() =>
  servers.value.some(s => Boolean(s.ddns?.enabled))
)

// WS lifecycle & throttled batch buffer (at most 1 reactive flush per perf.renderThrottleMs >= 1000ms)
const liveSockets = new Map()
let serverIdsByApiIndex = new Map()
const pendingSamples = new Map()
let flushTimer = null
const showTimeoutModal = ref(false)
const userDeclinedTimeout = ref(false)
let destroyed = false
let adminApiModulePromise = null

const getAdminApi = () => {
  if (!adminApiModulePromise) {
    adminApiModulePromise = import('../utils/adminApi.js')
  }
  return adminApiModulePromise
}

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
  setFleetCounts({ online, total: list.length })
}

const flushPendingSamples = () => {
  flushTimer = null
  if (destroyed || pendingSamples.size === 0) return

  const now = Date.now()
  nowTick.value = now
  const maxPoints = sysConfig.value?.latency_window?.points || 20
  const showThreeNet = sysConfig.value?.show_three_net_details === true
  const nextList = [...fleet.value]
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
    fleet.value = nextList
    recomputeLiveStats(servers.value, now)
  }
}

const enqueueSample = ({ apiIndex, serverId, ts, metrics }) => {
  const key = buildServerKey(serverId, apiIndex)
  const existing = pendingSamples.get(key)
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
  for (const sock of liveSockets.values()) {
    try { sock.close() } catch {}
  }
  liveSockets.clear()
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

  for (const [apiIndex, ids] of serverIdsByApiIndex.entries()) {
    if (!ids || (!ids.length && !adminMode.value)) continue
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
    liveSockets.set(apiIndex, sock)
  }
}

const openDeepLinkEditIfNeeded = () => {
  const editId = String(route.query?.edit || '').trim()
  if (!editId || !adminMode.value) return
  const target = servers.value.find(s => String(s.id) === editId)
  if (target) {
    editServerTarget.value = target
    const nextQuery = { ...route.query }
    delete nextQuery.edit
    router.replace({ path: route.path, query: nextQuery }).catch(() => {})
  }
}

const loadAdminOverlay = async () => {
  if (!adminMode.value || destroyed) return
  const apiIdx = selectedApiIndex.value || 0
  try {
    const { adminPost, mergeAdminServerFields } = await getAdminApi()
    const [listRes, cfgRes] = await Promise.all([
      adminPost({ action: 'list' }, apiIdx),
      adminPost({ action: 'get_settings' }, apiIdx)
    ])
    if (destroyed || !adminMode.value || selectedApiIndex.value !== apiIdx) return

    if (!cfgRes.error && cfgRes.data) {
      adminApiSecret.value = cfgRes.data.api_secret || ''
      adminSettings.value = cfgRes.data.settings || {}
      adminSettingsLoaded.value = true
      adminGlobalDdnsEnabled.value = Boolean(
        adminSettings.value.cf_dns_enabled === true ||
        adminSettings.value.cf_dns_enabled === 'true'
      )
    }

    if (!listRes.error && Array.isArray(listRes.data?.servers)) {
      const adminRows = listRes.data.servers
      const existingByKey = new Map(fleet.value.map(s => [s._key, s]))
      const mergedList = []
      const seenKeys = new Set()

      // First merge all servers belonging to the selected admin site in admin sort_order
      adminRows.forEach((adminSrv, idx) => {
        const key = buildServerKey(adminSrv.id, apiIdx)
        seenKeys.add(key)
        const live = existingByKey.get(key)
        mergedList.push(mergeAdminServerFields(live, adminSrv, {
          apiIndex: apiIdx,
          key,
          fallbackSortOrder: idx
        }))
      })

      // Keep any servers from other apiIndex backends (multi-site setups)
      for (const s of fleet.value) {
        if (!seenKeys.has(s._key) && (s.apiIndex || 0) !== apiIdx) {
          mergedList.push(s)
        }
      }

      fleet.value = mergedList
      // Ensure hidden servers also receive live WS telemetry
      const idList = mergedList.filter(s => (s.apiIndex || 0) === apiIdx).map(s => s.id)
      const prevIds = serverIdsByApiIndex.get(apiIdx) || []
      const hasNewIds = idList.some(id => !prevIds.includes(id))
      serverIdsByApiIndex.set(apiIdx, idList)
      recomputeLiveStats(servers.value, Date.now())
      if (hasNewIds) liveSockets.get(apiIdx)?.updateIds(idList)
      openDeepLinkEditIfNeeded()
    }
  } catch {
    // Non-fatal: visitor telemetry remains functional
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
      loading.value = false
      return
    }
    loadError.value = firstErr.error || t('loadError')
    hasCorsError.value = data.errors.some(e => e.corsError)
    loading.value = false
    return
  }

  fleet.value = data.servers
  stats.value = data.stats
  regionStats.value = data.regionStats
  sysConfig.value = data.sysConfig
  serverIdsByApiIndex = data.serverIdsByApiIndex
  nowTick.value = Date.now()
  setFleetCounts({ online: data.stats.online, total: data.stats.total })
  loading.value = false

  connectSockets()

  if (adminMode.value) {
    await loadAdminOverlay()
  }
}

const handleManualRefresh = async () => {
  if (refreshingCache.value) return
  refreshingCache.value = true
  try {
    await loadDashboard({ initial: false })
  } finally {
    refreshingCache.value = false
  }
}

// React to switching between Admin Mode & Visitor Preview (or login state / selected site change)
watch([adminMode, selectedApiIndex], () => {
  selectedIds.value = []
  batchMode.value = false
  showBatchEditModal.value = false
  quickDdnsServer.value = copyCmdServer.value = deleteServerTarget.value = editServerTarget.value = null
  adminSettingsLoaded.value = false
  adminSettings.value = {}
  adminApiSecret.value = ''
  recomputeLiveStats(servers.value, nowTick.value)
  if (adminMode.value) loadAdminOverlay()
}, { flush: 'sync' })

watch(() => route.query?.edit, () => {
  if (adminMode.value && servers.value.length > 0) {
    openDeepLinkEditIfNeeded()
  }
})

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
  if (servers.value.length && selectedGroup.value !== 'all' && !list.includes(selectedGroup.value)) {
    selectedGroup.value = 'all'
  }
})

// Region quick filter chips for Admin Mode (matching Stitch Screen 1)
const regionChips = computed(() => {
  const counts = new Map()
  for (const s of servers.value) {
    const code = String(s.region || '').trim().toUpperCase()
    if (!code) continue
    counts.set(code, (counts.get(code) || 0) + 1)
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([code, count]) => {
      const flagCode = getFlagRegionCode(code)
      return {
        code,
        count,
        flagUrl: flagCode ? getBackendStaticAssetUrl(`flags/${flagCode}.svg`, selectedApiIndex.value || 0) : ''
      }
    })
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
      srv.ip_v6,
      adminMode.value && srv.ddns?.domain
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

// ==================== ADMIN ACTIONS (Per-Node DDNS, Batch, Reorder, CRUD) ====================
const handleToggleDdns = async (server) => {
  if (!server?.id) return
  // Unbound server -> open Quick DDNS modal pre-checked to enable
  if (!server.ddns?.domain) {
    quickDdnsAutoEnable.value = true
    quickDdnsServer.value = server
    return
  }

  const prevEnabled = Boolean(server.ddns.enabled)
  const nextEnabled = !prevEnabled
  const nextCfg = {
    enabled: nextEnabled,
    domain: server.ddns.domain,
    record_types: server.ddns.record_types || 'both',
    proxied: Boolean(server.ddns.proxied),
    ttl: Number(server.ddns.ttl) || 1,
    zone_id: server.ddns.zone_id || ''
  }

  // Optimistic toggle
  server.ddns = { ...server.ddns, enabled: nextEnabled }
  ddnsBusyMap[server.id] = true
  try {
    const { adminPost } = await getAdminApi()
    const res = await adminPost({
      action: 'ddns_save',
      server_id: server.id,
      config: nextCfg
    }, server.apiIndex ?? selectedApiIndex.value ?? 0)
    if (res.error) {
      server.ddns = { ...server.ddns, enabled: prevEnabled }
      showAdminToast(res.error, 'error')
      return
    }
    if (res.data?.config) {
      server.ddns = { ...server.ddns, ...res.data.config }
    }
    showAdminToast(t('ddnsSavedToast'), 'success')
  } finally {
    ddnsBusyMap[server.id] = false
  }
}

const handleEditDdns = (server) => {
  quickDdnsAutoEnable.value = false
  quickDdnsServer.value = server
}

const handleSyncDdns = async (server) => {
  if (!server?.id || ddnsBusyMap[server.id]) return
  ddnsBusyMap[server.id] = true
  try {
    const { adminPost } = await getAdminApi()
    const res = await adminPost({
      action: 'ddns_sync',
      server_id: server.id,
      force: true
    }, server.apiIndex ?? selectedApiIndex.value ?? 0)
    if (res.error || res.data?.ok === false) {
      const detail = res.data?.results?.[0]?.error || res.error || t('ddnsError')
      showAdminToast(detail, 'error')
    } else {
      const comment = res.data?.results?.[0]?.comment
      showAdminToast(comment ? `${t('ddnsSyncSuccessToast')} (${comment})` : t('ddnsSyncSuccessToast'), 'success')
    }
    await loadAdminOverlay()
  } finally {
    ddnsBusyMap[server.id] = false
  }
}

const handleSyncAllDdns = async () => {
  if (syncingAllDdns.value) return
  const enabledCount = servers.value.filter(s => s.ddns?.enabled && String(s.ddns?.domain || '').trim()).length
  if (enabledCount === 0) {
    showAdminToast(t('ddnsSyncAllNoEnabled'), 'error')
    return
  }
  const confirmMsg = String(t('ddnsSyncAllConfirm') || '').replace('{count}', String(enabledCount))
  if (typeof window !== 'undefined' && confirmMsg && !window.confirm(confirmMsg)) {
    return
  }
  syncingAllDdns.value = true
  try {
    const { adminPost } = await getAdminApi()
    const res = await adminPost({ action: 'ddns_sync', force: true }, selectedApiIndex.value || 0)
    if (res.error) {
      showAdminToast(res.error, 'error')
      return
    }
    const count = Array.isArray(res.data?.results) ? res.data.results.length : 0
    showAdminToast(`${t('ddnsSyncAllDoneToast')}${count ? ` (${count})` : ''}`, 'success')
    await loadAdminOverlay()
  } finally {
    syncingAllDdns.value = false
  }
}

const toggleBatchMode = () => {
  batchMode.value = !batchMode.value
  if (!batchMode.value) {
    selectedIds.value = []
  }
}

const handleToggleSelect = (id) => {
  const idx = selectedIds.value.indexOf(id)
  if (idx >= 0) selectedIds.value.splice(idx, 1)
  else selectedIds.value.push(id)
}

const handleToggleSelectAll = () => {
  const keys = new Set(selectedIds.value)
  const remove = allSelected.value
  for (const s of displayServers.value) {
    if (remove) keys.delete(s._key)
    else keys.add(s._key)
  }
  selectedIds.value = [...keys]
}

const handleBatchDelete = async () => {
  const { adminPost } = await getAdminApi()
  const targets = selectedServersForBatch.value
  const site = selectedApiIndex.value
  if (!batchMode.value || !targets.length) return
  const names = targets.map(s => s.name || s.id).join(' · ')
  if (!window.confirm(`${t('batchDeleteBtn')} (${targets.length}) · ${t('siteNumber')} ${site + 1}
${names}`)) return
  const res = await adminPost({
    action: 'batch_delete',
    ids: targets.map(s => s.id)
  }, site)
  if (site !== selectedApiIndex.value) return
  if (res.error) {
    showAdminToast(res.error, 'error')
    return
  }
  selectedIds.value = []
  showAdminToast(`${t('batchDeleteBtn')} ✓`, 'success')
  await loadDashboard({ initial: false })
}

const handleReorder = async keys => {
  const { adminPost } = await getAdminApi()
  const site = selectedApiIndex.value
  if (!canReorder.value || keys.length !== servers.value.length) return
  const targets = batchTargets(servers.value, keys, site)
  if (!targets.length) return
  const rank = new Map(keys.map((key, i) => [key, i]))
  fleet.value = fleet.value.map(s => rank.has(s._key) ? { ...s, sort_order: rank.get(s._key) } : s)
  const res = await adminPost({ action: 'save_order', orders: targets.map(s => s.id) }, site)
  if (site !== selectedApiIndex.value) return
  if (res.error) {
    showAdminToast(res.error, 'error')
    await loadAdminOverlay()
    return
  }
  showAdminToast(t('orderSaved'), 'success')
}

const handleGoCloudflareSettings = () => {
  navigateAdmin('settings', 'cloudflare')
  if (route.path !== '/admin') {
    router.push({ path: '/admin', query: { tab: 'settings', section: 'cloudflare' } })
  }
}

const handleServerMutated = async () => {
  await loadDashboard({ initial: false })
}

// Unified modal-first node editor entrypoint (narrow viewport / touch -> new Tab)
const handleOpenEditServer = async (server) => {
  if (!appState.isLoggedIn.value || !server?.id) return
  const apiIdx = server.apiIndex ?? selectedApiIndex.value ?? 0

  if (shouldOpenEditInNewTab()) {
    const url = buildAdminEntryUrl({ editServerId: server.id, apiIndex: apiIdx })
    openUrlInNewTab(url)
    return
  }

  if (
    adminMode.value &&
    server._adminHydrated &&
    adminSettingsLoaded.value &&
    apiIdx === (selectedApiIndex.value || 0)
  ) {
    editServerTarget.value = server
    return
  }

  if (editHydrating.value) return
  editHydrating.value = true
  try {
    const { hydrateAdminServerForEdit } = await getAdminApi()
    const hydrated = await hydrateAdminServerForEdit(server, apiIdx)
    if (destroyed) return
    if (hydrated.error || !hydrated.server) {
      showAdminToast(hydrated.error || t('loadError'), 'error')
      return
    }
    if (hydrated.settings) {
      adminSettings.value = hydrated.settings
      if (apiIdx === (selectedApiIndex.value || 0)) {
        adminSettingsLoaded.value = true
      }
      adminGlobalDdnsEnabled.value = Boolean(
        hydrated.settings.cf_dns_enabled === true ||
        hydrated.settings.cf_dns_enabled === 'true'
      )
    }
    editServerTarget.value = hydrated.server
  } catch (err) {
    if (!destroyed) {
      showAdminToast(err?.message || t('loadError'), 'error')
    }
  } finally {
    editHydrating.value = false
  }
}
</script>

<template>
  <main ref="root" :data-band="band" class="cf-dashboard min-w-0 mx-auto w-full max-w-[1360px] flex-1 space-y-4 px-4 py-4">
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

      <!-- Subtle Reminder if nodes have DDNS enabled while global DDNS is OFF -->
      <div
        v-if="adminMode && !adminGlobalDdnsEnabled && hasAnyEnabledDdnsNode"
        class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/8 px-3.5 py-2 text-xs text-amber-700 dark:text-amber-300"
      >
        <div class="flex items-center gap-2">
          <Icon icon="tabler:info-circle" width="15" height="15" class="shrink-0" />
          <span>{{ t('ddnsGlobalDisabledBanner') }}</span>
        </div>
        <button
          type="button"
          class="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-500/40 bg-background px-2.5 text-[11px] font-semibold text-amber-700 transition-colors hover:bg-amber-500/10 dark:text-amber-300"
          @click="handleGoCloudflareSettings"
        >
          <span>{{ t('navSettingsCloudflare') }}</span>
          <Icon icon="tabler:arrow-right" width="12" height="12" />
        </button>
      </div>

      <!-- ==================== ADMIN ACTION & REGION FILTER BAR (Logged-in Admin Mode) ==================== -->
      <div v-if="adminMode" class="space-y-2">
        <!-- Row 1: Region Filter Chips (shown when World Map is disabled to avoid duplicate rows; active filter badge shown when map is ON) + Admin Actions -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <!-- Region Flag Quick Chips (fallback when World Map is hidden) -->
          <div v-if="!perf.showWorldMap" class="flex max-w-full flex-wrap items-center gap-1.5">
            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors"
              :class="!selectedRegion
                ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'border-border/70 bg-card text-muted-foreground hover:text-foreground'"
              @click="selectedRegion = ''"
            >
              <span>{{ t('allNodes') }}</span>
              <span class="rounded-full bg-muted px-1.5 text-[10.5px] font-semibold tabular-nums">{{ servers.length }}</span>
            </button>
            <button
              v-for="chip in regionChips"
              :key="chip.code"
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors"
              :class="selectedRegion === chip.code
                ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'border-border/70 bg-card text-muted-foreground hover:text-foreground'"
              @click="handleSelectRegion(chip.code)"
            >
              <img v-if="chip.flagUrl" :src="chip.flagUrl" :alt="chip.code" class="size-3.5 rounded-[2px] object-cover" loading="lazy">
              <span>{{ chip.code }}</span>
              <span class="text-[10.5px] opacity-75 tabular-nums">{{ chip.count }}</span>
            </button>
          </div>
          <div v-else class="flex flex-wrap items-center gap-1.5">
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

          <!-- Primary & Secondary Admin Action Buttons -->
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
              @click="showAddModal = true"
            >
              <Icon icon="tabler:plus" width="14" height="14" />
              <span>{{ t('addServerBtn') }}</span>
            </button>

            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              @click="showAutoDiscoveryModal = true"
            >
              <Icon icon="tabler:radar" width="14" height="14" class="text-emerald-600 dark:text-emerald-400" />
              <span class="hidden sm:inline">{{ t('autoDiscoveryBtn') }}</span>
            </button>

            <button
              type="button"
              :disabled="syncingAllDdns"
              :title="t('syncAllDdnsTip')"
              class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-55"
              @click="handleSyncAllDdns"
            >
              <Icon icon="tabler:world-upload" width="14" height="14" :class="syncingAllDdns ? 'animate-spin text-emerald-500' : 'text-emerald-600 dark:text-emerald-400'" />
              <span class="hidden sm:inline">{{ t('syncAllDdnsBtn') }}</span>
            </button>

            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors"
              :class="batchMode
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'border-border/70 bg-card text-foreground hover:bg-muted'"
              @click="toggleBatchMode"
            >
              <Icon icon="tabler:checklist" width="14" height="14" />
              <span>{{ batchMode ? t('exitBatchSortBtn') : t('batchSortBtn') }}</span>
            </button>

            <button
              type="button"
              :disabled="refreshingCache"
              class="inline-flex size-8 items-center justify-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-55"
              :title="t('refreshCacheBtn')"
              @click="handleManualRefresh"
            >
              <Icon icon="tabler:refresh" width="14" height="14" :class="refreshingCache ? 'animate-spin text-emerald-500' : ''" />
            </button>
          </div>
        </div>

        <!-- Contextual Batch / Drag-Sort Action Bar (Only when Batch/Sort is ON) -->
        <div
          v-if="batchMode"
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/8 px-3.5 py-2 text-xs"
        >
          <div class="flex flex-wrap items-center gap-2.5">
            <span class="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
              {{ t('selectedCount') }}: {{ selectedIds.length }}
            </span>
            <button
              type="button"
              class="rounded-md border border-border/70 bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
              @click="handleToggleSelectAll"
            >
              {{ allSelected ? t('clearSelectionBtn') : t('selectAllBtn') }}
            </button>
            <span class="hidden items-center gap-1 text-[11px] text-muted-foreground md:inline-flex">
              <Icon icon="tabler:grip-vertical" width="13" height="13" />
              <span>{{ canReorder ? t('dragSortHint') : t('sortLocked') }}</span>
            </span>
          </div>

          <div class="basis-full break-all">
            {{ t('siteNumber') }} {{ selectedApiIndex + 1 }} · {{ selectedServersForBatch.map(s => s.name || s.id).join(' · ') }}
            <strong v-if="hiddenCount">{{ t('hiddenSelected') }} {{ hiddenCount }}</strong>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              :disabled="!selectedServersForBatch.length"
              class="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 dark:bg-emerald-500 dark:text-slate-950"
              @click="showBatchEditModal = true"
            >
              <Icon icon="tabler:pencil" width="13" height="13" />
              <span>{{ t('batchEditBtn') }}</span>
            </button>
            <button
              type="button"
              :disabled="!selectedServersForBatch.length"
              class="inline-flex h-7 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-45"
              @click="handleBatchDelete"
            >
              <Icon icon="tabler:trash" width="13" height="13" />
              <span>{{ t('batchDeleteBtn') }}</span>
            </button>
            <button
              type="button"
              class="inline-flex h-7 items-center rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
              @click="toggleBatchMode"
            >
              {{ t('exitBatchSortBtn') }}
            </button>
          </div>
        </div>
      </div>

      <!-- Unified 2-Row Zero-Jump Toolbar: Mode Controls + Left-Aligned Search -->
      <div class="space-y-2">
        <!-- Row 1: Cascading Row-Table Controls + Sort -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <!-- 1. Card View vs Row View (Hidden in Admin Mode: strictly Row-Only) -->
            <div
              v-if="!adminMode"
              role="group"
              data-toolbar-view="true"
              class="inline-flex h-8 items-center overflow-hidden rounded-lg border border-border/70 bg-card p-0.5 text-xs"
            >
              <button type="button" class="h-full rounded-md px-2.5" :aria-pressed="!preference"
                :class="!preference && 'bg-emerald-500/15 text-foreground'" @click="viewMode = null">
                {{ t('autoView') }}
              </button>
              <button
                type="button"
                class="inline-flex h-full items-center gap-1 rounded-md px-2.5 font-medium transition-colors"
                :class="preference === 'card'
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
                :class="preference === 'list'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'text-muted-foreground hover:text-foreground'"
                :title="t('viewList')"
                @click="viewMode = 'list'"
              >
                <Icon icon="tabler:table" width="14" height="14" />
                <span>{{ t('viewList') }}</span>
              </button>
            </div>

            <!-- 2. Compact vs Detail Left-Right Segmented Switch -->
            <template v-if="effectiveViewMode === 'list'">
              <span v-if="!adminMode" class="hidden h-4 w-px bg-border/70 sm:inline-block" aria-hidden="true" />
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

              <!-- 3. Single-Line vs Multi-Line Segmented Switch -->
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

                <!-- 4. Column Pinning & Visibility Manager -->
                <ColumnManagerPopover
                  data-toolbar-colmanager="true"
                  :available-columns="tableLayoutMeta.availableColumns"
                  :pinned-columns="pinnedColumns"
                  :hidden-columns="hiddenColumns"
                  :narrow-guard-active="tableLayoutMeta.narrowGuardActive"
                  :is-logged-in="appState.isLoggedIn.value"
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

        <!-- Row 2: Left-Aligned Search + Group Tabs -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex w-full max-w-full flex-wrap items-center gap-2 sm:w-auto">
            <!-- Left-Aligned Search -->
            <div data-toolbar-search="true" class="relative w-full shrink-0 sm:w-auto">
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
                class="h-8 w-full rounded-lg border border-border/70 bg-card pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-emerald-500/60 focus:outline-none sm:w-64"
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

            <!-- Active Region Filter Chip (Visitor Mode: set by clicking a country/pin on the 2D World Map) -->
            <button
              v-if="selectedRegion && !adminMode"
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
        v-else-if="effectiveViewMode === 'list'"
        :servers="displayServers"
        :all-servers="servers"
        :sys-config="mergedSysConfig"
        :is-logged-in="appState.isLoggedIn.value"
        :admin-mode="adminMode"
        :batch-mode="batchMode"
        :can-reorder="canReorder"
        :band="band"
        v-model:expanded-key="expandedKey"
        :selected-ids="selectedIds"
        :ddns-busy-map="ddnsBusyMap"
        :detail-mode="detailMode"
        :row-density="rowDensity"
        :pinned-columns="pinnedColumns"
        :hidden-columns="hiddenColumns"
        :column-widths="columnWidths"
        :latency-window="latencyWindow"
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
        @layout-meta="meta => { tableLayoutMeta = meta }"
        @toggle-ddns="handleToggleDdns"
        @edit-ddns="handleEditDdns"
        @sync-ddns="handleSyncDdns"
        @copy-cmd="srv => { copyCmdServer = srv }"
        @edit-server="handleOpenEditServer"
        @delete-server="srv => { deleteServerTarget = srv }"
        @toggle-select="handleToggleSelect"
        @toggle-select-all="handleToggleSelectAll"
        @reorder="handleReorder"
      />

      <!-- Card Grid View (Visitor Mode only) -->
      <div
        v-else
        class="cf-cards"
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
          @edit-server="handleOpenEditServer"
        />
      </div>
    </template>

    <!-- Homepage Full Detail Modal (reuses subscribe=all WS, zero extra WS) -->
    <ServerDetailModal
      v-model:open="detailModalOpen"
      :server="activeDetailServer"
      :sys-config="mergedSysConfig"
      :is-logged-in="appState.isLoggedIn.value"
      :edit-loading="editHydrating"
      @edit-node="handleOpenEditServer"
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

    <!-- Lazy Edit Modal (available for logged-in users in both Admin Mode & Visitor Preview; zero visitor JS) -->
    <EditServerModal
      v-if="appState.isLoggedIn.value && Boolean(editServerTarget)"
      :open="Boolean(editServerTarget)"
      :server="editServerTarget"
      :settings="adminSettings"
      :api-index="editServerTarget?.apiIndex ?? selectedApiIndex"
      @close="editServerTarget = null"
      @saved="handleServerMutated"
    />

    <!-- Lazy Admin Modals (mounted strictly when logged in & in adminMode) -->
    <template v-if="adminMode">
      <QuickDdnsModal
        :open="Boolean(quickDdnsServer)"
        :server="quickDdnsServer"
        :auto-enable="quickDdnsAutoEnable"
        :api-index="quickDdnsServer?.apiIndex ?? selectedApiIndex"
        @close="quickDdnsServer = null"
        @updated="loadAdminOverlay"
      />
      <AddServerModal
        :open="showAddModal"
        :groups="groups.filter(g => g !== 'all')"
        :api-index="selectedApiIndex"
        @close="showAddModal = false"
        @created="handleServerMutated"
      />
      <BatchEditModal
        :open="showBatchEditModal"
        :servers="selectedServersForBatch"
        :api-index="selectedApiIndex"
        @close="showBatchEditModal = false"
        @saved="handleServerMutated"
      />
      <CopyCommandModal
        :open="Boolean(copyCmdServer)"
        :server="copyCmdServer"
        :api-secret="adminApiSecret"
        :site-ua="adminSettings.ua || 'cfsm'"
        :api-index="copyCmdServer?.apiIndex ?? selectedApiIndex"
        @close="copyCmdServer = null"
        @open-edit="srv => { copyCmdServer = null; handleOpenEditServer(srv) }"
      />
      <AutoDiscoveryModal
        :open="showAutoDiscoveryModal"
        :enabled="Boolean(adminSettings.auto_discovery === true || adminSettings.auto_discovery === 'true')"
        :api-secret="adminApiSecret"
        :site-ua="adminSettings.ua || 'cfsm'"
        :api-index="selectedApiIndex"
        @close="showAutoDiscoveryModal = false"
      />
      <DeleteServerModal
        :open="Boolean(deleteServerTarget)"
        :server="deleteServerTarget"
        :api-index="deleteServerTarget?.apiIndex ?? selectedApiIndex"
        @close="deleteServerTarget = null"
        @deleted="handleServerMutated"
      />
    </template>
  </main>
</template>
