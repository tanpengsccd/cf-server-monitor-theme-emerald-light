<script setup>
import { Icon } from '@iconify/vue'
import { computed, defineAsyncComponent, inject, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAdminSession } from '../composables/useAdminSession.js'
import { t } from '../utils/i18n.js'

const AdminLoginView = defineAsyncComponent(() => import('../components/admin/AdminLoginView.vue'))
const AdminSettingsView = defineAsyncComponent(() => import('../components/admin/AdminSettingsView.vue'))
const AdminApiMcpView = defineAsyncComponent(() => import('../components/admin/AdminApiMcpView.vue'))
const AdminDatabaseView = defineAsyncComponent(() => import('../components/admin/AdminDatabaseView.vue'))
const AdminThemeStoreView = defineAsyncComponent(() => import('../components/admin/AdminThemeStoreView.vue'))
const Dashboard = defineAsyncComponent(() => import('./Dashboard.vue'))

const appState = inject('appState')
const route = useRoute()
const {
  visitorPreviewMode,
  activeAdminTab,
  activeSettingsSection,
  selectedApiIndex,
  navigateAdmin
} = useAdminSession()

const VALID_TABS = new Set(['servers', 'settings', 'apiMcp', 'database', 'themeStore'])
const VALID_SECTIONS = new Set(['display', 'notifications', 'cloudflare', 'security', 'ping'])

const syncQueryToSession = () => {
  const q = route.query || {}
  if (q.apiIndex !== undefined && q.apiIndex !== '') {
    const idx = Number(q.apiIndex)
    if (Number.isInteger(idx) && idx >= 0) {
      selectedApiIndex.value = idx
    }
  }
  if (q.edit) {
    activeAdminTab.value = 'servers'
    return
  }
  if (typeof q.tab === 'string' && VALID_TABS.has(q.tab)) {
    activeAdminTab.value = q.tab
  }
  if (typeof q.section === 'string' && VALID_SECTIONS.has(q.section)) {
    activeSettingsSection.value = q.section
  }
}

watch(() => route.query, syncQueryToSession, { immediate: true })

const isLoggedIn = computed(() => Boolean(appState.isLoggedIn.value))
const showDashboard = computed(() =>
  isLoggedIn.value && (visitorPreviewMode.value || activeAdminTab.value === 'servers')
)

const handleLoggedIn = async () => {
  await appState.onAdminLoggedIn?.()
}
</script>

<template>
  <!-- Unauthenticated: Emerald Light Admin Login -->
  <AdminLoginView
    v-if="!isLoggedIn"
    :site-title="appState.siteTitle?.value || 'Cloudflare SM'"
    :turnstile-site-key="appState.turnstileSiteKey?.value || ''"
    :turnstile-login-enabled="Boolean(appState.turnstileLoginEnabled?.value)"
    @logged-in="handleLoggedIn"
  />

  <!-- Authenticated: Merged Live Servers Dashboard (or Visitor Preview) -->
  <Dashboard v-else-if="showDashboard" />

  <!-- Authenticated: Focused Single-Column Settings / API-MCP / Database / Theme Store -->
  <main v-else class="mx-auto w-full max-w-[1200px] flex-1 px-4 py-5">
    <Suspense>
      <template #default>
        <AdminSettingsView
          v-if="activeAdminTab === 'settings'"
          :api-index="selectedApiIndex"
          @go-servers="navigateAdmin('servers')"
        />
        <AdminApiMcpView
          v-else-if="activeAdminTab === 'apiMcp'"
          :api-index="selectedApiIndex"
        />
        <AdminDatabaseView
          v-else-if="activeAdminTab === 'database'"
          :api-index="selectedApiIndex"
        />
        <AdminThemeStoreView
          v-else-if="activeAdminTab === 'themeStore'"
          :api-index="selectedApiIndex"
        />
      </template>
      <template #fallback>
        <div class="flex items-center justify-center gap-2 py-20 text-xs text-muted-foreground">
          <Icon icon="tabler:loader-2" width="20" height="20" class="animate-spin text-emerald-500" />
          <span>{{ t('loading') }}</span>
        </div>
      </template>
    </Suspense>
  </main>
</template>
