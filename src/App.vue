<script setup>
import { Icon } from '@iconify/vue'
import { computed, defineAsyncComponent, onMounted, provide, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppFooter from './components/AppFooter.vue'
import AppHeader from './components/AppHeader.vue'
import TurnstileGate from './components/TurnstileGate.vue'
import { useAdminSession } from './composables/useAdminSession.js'
import { applyServerClientDefaults } from './composables/useClientPreferences.js'
import { applyServerPerfDefaults } from './composables/usePerformanceSettings.js'
import { applyDefaultTheme, useTheme } from './composables/useTheme.js'
import { applyServerThemeOptions } from './composables/useThemeOptions.js'
import { loadSiteConfigsOnce, normalizeLiveSocketTimeoutMinutes, resetConfigCache } from './utils/api.js'
import { getInitialTitle, hasMultipleApiBases } from './utils/config.js'
import { DEFAULT_SITE_TITLE } from './utils/constants.js'
import { registerTurnstileChallengeHandler } from './utils/http.js'
import { applyDefaultLanguage, t } from './utils/i18n.js'
import { isTruthyConfig } from './utils/turnstile.js'

// Lazy-loaded Admin Sidebar & Cmd+K Palette (zero JS downloaded for unauthenticated visitors!)
const AdminSidebar = defineAsyncComponent(() => import('./components/admin/AdminSidebar.vue'))
const SettingsCommandPalette = defineAsyncComponent(() => import('./components/admin/SettingsCommandPalette.vue'))

useTheme()

const route = useRoute()
const router = useRouter()
const {
  sidebarExpanded,
  visitorPreviewMode,
  selectedApiIndex,
  toastState,
  navigateAdmin
} = useAdminSession()

const configReady = ref(false)
const configError = ref('')
const needsTurnstile = ref(false)
const turnstileSiteKey = ref('')
const turnstileLoginEnabled = ref(false)
const siteTitle = ref(getInitialTitle() || DEFAULT_SITE_TITLE)
const serverVersion = ref('')
const isLoggedIn = ref(false)
const wsTimeoutMinutes = ref(0)
const wsStatus = ref('disconnected')
const probeNameConfig = ref({})
const routeRefreshKey = ref(0)

const setWsStatus = (status) => {
  wsStatus.value = status
}

const applyConfigResults = (configs) => {
  const valid = configs.filter(c => c.data)
  if (valid.length === 0) {
    configError.value = configs[0]?.error || t('loadError')
    return false
  }

  const primary = valid[0].data
  serverVersion.value = valid.map(c => c.data.version).filter(Boolean).join(' / ')
  isLoggedIn.value = valid.some(c => Boolean(c.data.authorization))
  wsTimeoutMinutes.value = normalizeLiveSocketTimeoutMinutes(primary.frontend_ws_timeout_minutes)
  turnstileSiteKey.value = String(primary.turnstile_site_key || '').trim()
  turnstileLoginEnabled.value = isTruthyConfig(primary.turnstile_login_enabled) || isTruthyConfig(primary.turnstile_enabled)

  // Title, theme, language, and probe labels strictly driven by /api/config
  if (!hasMultipleApiBases() && primary.site_title) {
    siteTitle.value = primary.site_title
    document.title = primary.site_title
  }
  applyDefaultTheme(primary.preferred_theme)
  applyDefaultLanguage(primary.default_language)

  applyServerThemeOptions(primary.theme_options)
  applyServerClientDefaults(primary.theme_options)
  applyServerPerfDefaults(primary.theme_options)

  probeNameConfig.value = {
    custom_ct_name: primary.custom_ct_name || '电信',
    custom_cu_name: primary.custom_cu_name || '联通',
    custom_cm_name: primary.custom_cm_name || '移动',
    custom_bd_name: primary.custom_bd_name || 'BGP',
    node_1_name: primary.node_1_name || 'Node 1',
    node_2_name: primary.node_2_name || 'Node 2',
    node_3_name: primary.node_3_name || 'Node 3',
    node_4_name: primary.node_4_name || 'Node 4'
  }

  // Private site check: route in-SPA to /admin login without infinite reload loop!
  const isPublic = isTruthyConfig(primary.is_public)
  if (!isPublic && !isLoggedIn.value) {
    needsTurnstile.value = false
    if (route.path !== '/admin') {
      router.replace('/admin').catch(() => {})
    }
    return true
  }

  // Global Turnstile check for visitor routes (admin login page handles its own Turnstile widget)
  const turnstileOn = isTruthyConfig(primary.turnstile_enabled)
  if (turnstileOn && primary.verified !== true && route.path !== '/admin') {
    if (!turnstileSiteKey.value) {
      configError.value = 'Turnstile is enabled but site key is missing.'
      return false
    }
    needsTurnstile.value = true
    return false
  }

  needsTurnstile.value = false
  return true
}

const bootstrap = async ({ forceVerify = false } = {}) => {
  configError.value = ''
  const configs = await loadSiteConfigsOnce({ forceVerify })
  const ready = applyConfigResults(configs)
  configReady.value = ready
  if (ready && forceVerify) {
    routeRefreshKey.value += 1
  }
}

const onAdminLoggedIn = async () => {
  resetConfigCache()
  visitorPreviewMode.value = false
  navigateAdmin('servers')
  await bootstrap({ forceVerify: false })
  isLoggedIn.value = true
  routeRefreshKey.value += 1
}

const onAdminLogout = async () => {
  try {
    const { adminLogout } = await import('./utils/adminApi.js')
    await adminLogout(selectedApiIndex.value || 0)
  } catch {
    // ignore
  }
  isLoggedIn.value = false
  visitorPreviewMode.value = false
  resetConfigCache()
  await bootstrap({ forceVerify: false })
  routeRefreshKey.value += 1
}

provide('appState', {
  isLoggedIn,
  siteTitle,
  turnstileSiteKey,
  turnstileLoginEnabled,
  wsTimeoutMinutes,
  wsStatus,
  setWsStatus,
  serverVersion,
  probeNameConfig,
  onAdminLoggedIn,
  onAdminLogout
})

const handleTurnstileVerified = async () => {
  await bootstrap({ forceVerify: true })
}

registerTurnstileChallengeHandler(() => {
  if (route.path === '/admin') return
  if (turnstileSiteKey.value) {
    needsTurnstile.value = true
    configReady.value = false
  } else {
    resetConfigCache()
    bootstrap({ forceVerify: false })
  }
})

onMounted(() => {
  bootstrap({ forceVerify: false })
})

const showApp = computed(() => configReady.value && !needsTurnstile.value && !configError.value)
const showAdminChrome = computed(() => showApp.value && isLoggedIn.value && !visitorPreviewMode.value)
</script>

<template>
  <div class="relative flex min-h-screen flex-col">
    <div class="emerald-ambient pointer-events-none fixed inset-x-0 top-0 -z-10 h-80" />

    <!-- Lazy-Mounted Gen-2 Collapsible Left Sidebar & Cmd+K Settings Search -->
    <AdminSidebar
      v-if="showAdminChrome"
      :site-title="siteTitle"
      @logout="onAdminLogout"
    />
    <SettingsCommandPalette v-if="showAdminChrome" />

    <!-- Main Workspace Shell (shifts cleanly for 60px rail / 240px sidebar on desktop) -->
    <div
      class="flex min-h-screen flex-1 flex-col transition-[padding] duration-200 ease-out"
      :class="showAdminChrome ? (sidebarExpanded ? 'md:pl-[240px]' : 'md:pl-[60px]') : ''"
    >
      <AppHeader
        :site-title="siteTitle"
        :is-logged-in="isLoggedIn"
        :ws-status="wsStatus"
        :show-admin-chrome="showAdminChrome"
      />

      <!-- Turnstile Verification Gate (only when turnstile_enabled === true && !verified) -->
      <TurnstileGate
        v-if="needsTurnstile && turnstileSiteKey"
        :site-key="turnstileSiteKey"
        @verified="handleTurnstileVerified"
      />

      <!-- Exposed Config Load Error -->
      <div
        v-else-if="configError"
        class="mx-auto my-14 max-w-lg px-4"
      >
        <div class="emerald-surface space-y-3 rounded-xl border border-rose-500/35 bg-rose-500/8 p-5 text-xs">
          <div class="flex items-center gap-2 font-semibold text-rose-500">
            <Icon icon="tabler:alert-circle" width="18" height="18" />
            <span>{{ t('loadError') }}: {{ configError }}</span>
          </div>
          <p class="text-muted-foreground">{{ t('corsHint') }}</p>
          <button
            type="button"
            class="rounded-md bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
            @click="bootstrap({ forceVerify: false })"
          >
            {{ t('retry') }}
          </button>
        </div>
      </div>

      <!-- Active Route -->
      <router-view v-else-if="showApp" :key="routeRefreshKey" />

      <!-- Initial Config Loading -->
      <div v-else class="flex flex-1 items-center justify-center gap-2 py-20 text-xs text-muted-foreground">
        <Icon icon="tabler:loader-2" width="22" height="22" class="animate-spin text-emerald-500" />
        <span>{{ t('loading') }}</span>
      </div>

      <AppFooter :server-version="serverVersion" />
    </div>

    <!-- Global Emerald Admin Toast Notification -->
    <Transition name="fade">
      <div
        v-if="toastState.message"
        role="status"
        class="fixed bottom-5 right-5 z-[60] flex max-w-sm items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md"
        :class="toastState.type === 'error'
          ? 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:bg-rose-950/90 dark:text-rose-200'
          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-200'"
      >
        <Icon
          :icon="toastState.type === 'error' ? 'tabler:alert-circle' : 'tabler:circle-check'"
          width="16"
          height="16"
          class="shrink-0"
        />
        <span class="break-words">{{ toastState.message }}</span>
      </div>
    </Transition>
  </div>
</template>
