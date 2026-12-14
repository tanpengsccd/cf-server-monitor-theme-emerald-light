<script setup>
import { Icon } from '@iconify/vue'
import { computed, defineAsyncComponent, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import LiveConnectionTimeoutModal from '../components/LiveConnectionTimeoutModal.vue'
import ServerDetailContent from '../components/ServerDetailContent.vue'
import { showAdminToast } from '../composables/useAdminSession.js'
import { usePerformanceSettings } from '../composables/usePerformanceSettings.js'
import { useVisibilityLifecycle } from '../composables/useVisibilityLifecycle.js'
import { createLiveSocket, fetchServerDetail, isServerOnline } from '../utils/api.js'
import { buildAdminEntryUrl } from '../utils/config.js'
import { currentLang, t } from '../utils/i18n.js'
import { nodeMetrics } from '../utils/metricCatalog.js'
import { TIME } from '../utils/constants.js'
import { mergeServerSample } from '../utils/sampleMerge.js'
import { openUrlInNewTab, shouldOpenEditInNewTab } from '../utils/viewport.js'

// Lazy-loaded EditServerModal (zero admin JS downloaded for unauthenticated visitors!)
const EditServerModal = defineAsyncComponent(() => import('../components/admin/EditServerModal.vue'))

const route = useRoute()
const router = useRouter()
const appState = inject('appState')
const { perf } = usePerformanceSettings()

const server = ref(null)
const loading = ref(true)
const errorMsg = ref('')
const showTimeoutModal = ref(false)
const userDeclinedTimeout = ref(false)
const editServerTarget = ref(null)
const editSettings = ref({})
const editHydrating = ref(false)
const embedMode = computed(() => Boolean(appState?.embedMode?.value))

let socket = null
let pendingSample = null
let flushTimer = null
let destroyed = false
let adminApiModulePromise = null

const getAdminApi = () => {
  if (!adminApiModulePromise) {
    adminApiModulePromise = import('../utils/adminApi.js')
  }
  return adminApiModulePromise
}

const serverId = computed(() => String(route.params.id || '').trim())
const apiIndex = computed(() => {
  const n = Number.parseInt(route.query.apiIndex, 10)
  return Number.isInteger(n) && n >= 0 ? n : 0
})

const mergedSysConfig = computed(() => server.value?.sysConfig || {})

const observedAt = ref(Date.now())
const observedServer = computed(() => server.value && ({
  ...server.value,
  _metrics: nodeMetrics(server.value, mergedSysConfig.value, observedAt.value, currentLang.value)
}))
let boundaryTimer
const observeReport = () => {
  clearTimeout(boundaryTimer)
  observedAt.value = Date.now()
  const metrics = observedServer.value?._metrics
  if (!destroyed && metrics?.online && socket?.isConnected) {
    boundaryTimer = setTimeout(observeReport, Math.max(1, metrics.report + TIME.ONLINE_THRESHOLD_MS - observedAt.value))
  }
}

const editUrl = computed(() =>
  server.value && appState.isLoggedIn.value
    ? buildAdminEntryUrl({ editServerId: server.value.id, apiIndex: apiIndex.value })
    : ''
)

const handleOpenEdit = async () => {
  if (!server.value?.id || !appState.isLoggedIn.value) return
  if (shouldOpenEditInNewTab()) {
    openUrlInNewTab(editUrl.value)
    return
  }
  if (editHydrating.value) return
  editHydrating.value = true
  try {
    const { hydrateAdminServerForEdit } = await getAdminApi()
    const hydrated = await hydrateAdminServerForEdit(server.value, apiIndex.value)
    if (destroyed) return
    if (hydrated.error || !hydrated.server) {
      showAdminToast(hydrated.error || t('loadError'), 'error')
      return
    }
    editSettings.value = hydrated.settings || {}
    editServerTarget.value = hydrated.server
  } catch (err) {
    if (!destroyed) {
      showAdminToast(err?.message || t('loadError'), 'error')
    }
  } finally {
    editHydrating.value = false
  }
}

const handleServerSaved = async () => {
  await loadServer({ initial: false })
}

const closeSocket = () => {
  clearTimeout(boundaryTimer)
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  pendingSample = null
  if (socket) {
    try { socket.close() } catch {}
    socket = null
  }
}

const flushSample = () => {
  flushTimer = null
  if (!pendingSample || !server.value || destroyed) return
  server.value = mergeServerSample(server.value, pendingSample.metrics, pendingSample.ts)
  observeReport()
  pendingSample = null
}

const connectDetailSocket = () => {
  closeSocket()
  if (destroyed || userDeclinedTimeout.value || !serverId.value) return

  // Strictly uses subscribe=<id> on standalone detail page (theme-ai-prompt.md Section 3 Rule 2)
  socket = createLiveSocket(
    serverId.value,
    {
      timeoutMinutes: appState.wsTimeoutMinutes.value || 0,
      onBatchSample: ({ serverId: incomingId, ts, metrics }) => {
        if (String(incomingId) !== serverId.value) return
        pendingSample = pendingSample
          ? { ts, metrics: mergeServerSample(pendingSample.metrics, metrics, ts) }
          : { ts, metrics: { ...metrics } }
        if (!flushTimer) {
          const delay = Math.max(1000, Number(perf.renderThrottleMs) || 1000)
          flushTimer = setTimeout(flushSample, delay)
        }
      },
      onStatus: ({ connected, reason }) => {
        if (connected) observeReport()
        else clearTimeout(boundaryTimer)
        appState.setWsStatus(connected ? 'connected' : (reason === 'reconnecting' ? 'reconnecting' : 'disconnected'))
      },
      onTimeout: () => {
        closeSocket()
        appState.setWsStatus('disconnected')
        showTimeoutModal.value = true
      }
    },
    apiIndex.value
  )
}

const loadServer = async ({ initial = false } = {}) => {
  if (!serverId.value) return
  if (initial) loading.value = true
  errorMsg.value = ''
  try {
    const data = await fetchServerDetail(serverId.value, apiIndex.value)
    if (destroyed) return
    server.value = data
    observedAt.value = Date.now()
    loading.value = false
    appState?.notifyEmbedReady?.({
      serverId: data?.id || serverId.value,
      name: data?.name || '',
      online: isServerOnline(data)
    })
    connectDetailSocket()
  } catch (err) {
    if (destroyed) return
    if (err?.needsTurnstile) {
      loading.value = false
      return
    }
    errorMsg.value = err?.message || t('loadError')
    loading.value = false
  }
}

const handleTimeoutContinue = () => {
  showTimeoutModal.value = false
  userDeclinedTimeout.value = false
  loadServer({ initial: false })
}

const handleTimeoutClose = () => {
  showTimeoutModal.value = false
  userDeclinedTimeout.value = true
  closeSocket()
  appState.setWsStatus('disconnected')
}

// Page visibility stop-loss for standalone detail route
useVisibilityLifecycle({
  onHide: () => {
    closeSocket()
    appState.setWsStatus('paused')
  },
  onShow: () => {
    if (userDeclinedTimeout.value) return
    loadServer({ initial: false })
  }
})

watch([serverId, apiIndex], () => {
  userDeclinedTimeout.value = false
  loadServer({ initial: true })
})

onMounted(() => {
  loadServer({ initial: true })
})

onBeforeUnmount(() => {
  destroyed = true
  closeSocket()
})
</script>

<template>
  <main class="cf-detail mx-auto w-full max-w-[1360px] flex-1 space-y-4" :class="embedMode ? 'px-3.5 py-3' : 'px-4 py-4'">
    <!-- Top Back + Title + Edit bar (hidden in embed=1 mode; on <640px mobile, Back & Edit share row 1 and long node title gets full-width row 2) -->
    <div v-if="!embedMode" class="flex flex-wrap items-center justify-between gap-2">
      <button
        type="button"
        class="order-1 inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-border/70 bg-card px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        @click="router.push('/')"
      >
        <Icon icon="tabler:arrow-left" width="15" height="15" class="shrink-0" />
        <span>{{ t('backHome') }}</span>
      </button>

      <div
        v-if="server"
        class="order-3 flex w-full min-w-0 items-center gap-2 sm:order-2 sm:w-auto sm:flex-1"
      >
        <span
          class="inline-block size-2.5 shrink-0 rounded-full"
          :data-tone="observedServer._metrics.tone" style="background: var(--t-line)"
        />
        <h1 class="min-w-0 break-words text-base font-bold leading-snug text-foreground">{{ server.name }}</h1>
      </div>

      <button
        v-if="editUrl"
        type="button"
        :disabled="editHydrating"
        :title="t('editNodeTip')"
        class="order-2 inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border/70 bg-card px-3 text-xs font-medium text-muted-foreground hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-600 disabled:cursor-wait disabled:opacity-60 sm:order-3 dark:hover:text-emerald-400"
        @click="handleOpenEdit"
      >
        <Icon :icon="editHydrating ? 'tabler:loader-2' : 'tabler:edit'" :class="editHydrating ? 'animate-spin' : ''" width="14" height="14" />
        <span>{{ t('editNode') }}</span>
      </button>
    </div>

    <div v-if="loading" class="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
      <Icon icon="tabler:loader-2" width="22" height="22" class="animate-spin text-emerald-500" />
      <span>{{ t('loading') }}</span>
    </div>

    <div
      v-else-if="errorMsg"
      class="emerald-surface mx-auto max-w-lg space-y-2 rounded-xl border border-rose-500/35 bg-rose-500/8 p-5 text-xs"
    >
      <div class="font-semibold text-rose-500">{{ t('loadError') }}: {{ errorMsg }}</div>
      <button
        type="button"
        class="rounded-md bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
        @click="loadServer({ initial: true })"
      >
        {{ t('retry') }}
      </button>
    </div>

    <ServerDetailContent
      v-else-if="server"
      :server="observedServer"
      :sys-config="mergedSysConfig"
      :is-logged-in="appState.isLoggedIn.value"
    />

    <LiveConnectionTimeoutModal
      :open="showTimeoutModal"
      @close="handleTimeoutClose"
      @continue="handleTimeoutContinue"
    />

    <!-- Lazy Edit Modal (wide viewport in-place editing; zero visitor JS) -->
    <EditServerModal
      v-if="appState.isLoggedIn.value && Boolean(editServerTarget)"
      :open="Boolean(editServerTarget)"
      :server="editServerTarget"
      :settings="editSettings"
      :api-index="apiIndex"
      @close="editServerTarget = null"
      @saved="handleServerSaved"
    />
  </main>
</template>
