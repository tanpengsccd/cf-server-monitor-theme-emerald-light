<script setup>
import { Icon } from '@iconify/vue'
import { computed, onMounted, provide, ref } from 'vue'
import AppFooter from './components/AppFooter.vue'
import AppHeader from './components/AppHeader.vue'
import TurnstileGate from './components/TurnstileGate.vue'
import { applyServerClientDefaults } from './composables/useClientPreferences.js'
import { applyServerPerfDefaults } from './composables/usePerformanceSettings.js'
import { applyDefaultTheme, useTheme } from './composables/useTheme.js'
import { applyServerThemeOptions } from './composables/useThemeOptions.js'
import { loadSiteConfigsOnce, normalizeLiveSocketTimeoutMinutes, resetConfigCache } from './utils/api.js'
import { buildAdminEntryUrl, getInitialTitle, hasMultipleApiBases } from './utils/config.js'
import { DEFAULT_SITE_TITLE } from './utils/constants.js'
import { registerTurnstileChallengeHandler } from './utils/http.js'
import { applyDefaultLanguage, t } from './utils/i18n.js'
import { isTruthyConfig } from './utils/turnstile.js'

useTheme()

const configReady = ref(false)
const configError = ref('')
const needsTurnstile = ref(false)
const turnstileSiteKey = ref('')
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

provide('appState', {
  isLoggedIn,
  wsTimeoutMinutes,
  wsStatus,
  setWsStatus,
  serverVersion,
  probeNameConfig
})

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

  // Private site check: if not public and not authorized, jump to /admin#/admin
  const isPublic = isTruthyConfig(primary.is_public)
  if (!isPublic && !isLoggedIn.value) {
    window.location.assign(buildAdminEntryUrl({ apiIndex: 0 }))
    return false
  }

  // Turnstile check: driven strictly by turnstile_enabled === true && !verified
  const turnstileOn = isTruthyConfig(primary.turnstile_enabled)
  if (turnstileOn && primary.verified !== true) {
    turnstileSiteKey.value = String(primary.turnstile_site_key || '').trim()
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

const handleTurnstileVerified = async () => {
  await bootstrap({ forceVerify: true })
}

registerTurnstileChallengeHandler(() => {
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
</script>

<template>
  <div class="relative flex min-h-screen flex-col">
    <div class="emerald-ambient pointer-events-none fixed inset-x-0 top-0 -z-10 h-80" />

    <AppHeader
      :site-title="siteTitle"
      :is-logged-in="isLoggedIn"
      :ws-status="wsStatus"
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
</template>
