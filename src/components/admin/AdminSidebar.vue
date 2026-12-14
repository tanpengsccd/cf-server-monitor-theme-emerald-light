<script setup>
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAdminSession } from '../../composables/useAdminSession.js'
import { getApiBases, hasMultipleApiBases } from '../../utils/config.js'
import { t } from '../../utils/i18n.js'

const props = defineProps({
  siteTitle: { type: String, default: 'Cloudflare SM' }
})

const emit = defineEmits(['logout'])

const router = useRouter()
const route = useRoute()
const {
  sidebarExpanded,
  mobileSidebarOpen,
  activeAdminTab,
  activeSettingsSection,
  settingsGroupExpanded,
  selectedApiIndex,
  adminFleetCounts,
  toggleSidebarExpanded,
  navigateAdmin
} = useAdminSession()

const apiBases = computed(() => getApiBases())
const multiSite = computed(() => hasMultipleApiBases())

const settingsSubItems = computed(() => [
  { key: 'display', label: t('navSettingsDisplay'), icon: 'tabler:palette' },
  { key: 'notifications', label: t('navSettingsNotifications'), icon: 'tabler:bell' },
  { key: 'cloudflare', label: t('navSettingsCloudflare'), icon: 'tabler:cloud' },
  { key: 'security', label: t('navSettingsSecurity'), icon: 'tabler:shield-lock' },
  { key: 'ping', label: t('navSettingsPing'), icon: 'tabler:radar-2' }
])

const isServersActive = computed(() =>
  (route.path === '/' || (route.path === '/admin' && activeAdminTab.value === 'servers'))
)

const isTabActive = (tab) => route.path === '/admin' && activeAdminTab.value === tab

const goServers = () => {
  navigateAdmin('servers')
  if (route.path !== '/admin' && route.path !== '/') {
    router.push('/')
  } else if (route.path === '/admin') {
    activeAdminTab.value = 'servers'
  }
}

const goAdminTab = (tab, section = '') => {
  navigateAdmin(tab, section)
  if (route.path !== '/admin') {
    router.push({ path: '/admin', query: section ? { tab, section } : { tab } })
  }
}

const handleSettingsParentClick = () => {
  if (!sidebarExpanded.value) {
    sidebarExpanded.value = true
    settingsGroupExpanded.value = true
    goAdminTab('settings', activeSettingsSection.value || 'display')
    return
  }
  if (isTabActive('settings')) {
    settingsGroupExpanded.value = !settingsGroupExpanded.value
  } else {
    settingsGroupExpanded.value = true
    goAdminTab('settings', activeSettingsSection.value || 'display')
  }
}
</script>

<template>
  <!-- Mobile Drawer Scrim -->
  <Transition name="fade">
    <div
      v-if="mobileSidebarOpen"
      class="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] md:hidden"
      @click="mobileSidebarOpen = false"
    />
  </Transition>

  <aside
    :class="[
      'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-card transition-[width,transform] duration-200 ease-out',
      sidebarExpanded ? 'w-[240px]' : 'w-[60px]',
      mobileSidebarOpen ? 'translate-x-0 w-[240px]' : '-translate-x-full md:translate-x-0'
    ]"
    :aria-label="t('adminPanel')"
  >
    <!-- Top Brand & Collapse Toggle (56px matching header height) -->
    <div
      class="flex h-14 shrink-0 items-center border-b border-border/70 px-2.5"
      :class="(sidebarExpanded || mobileSidebarOpen) ? 'justify-between' : 'justify-center'"
    >
      <div v-if="sidebarExpanded || mobileSidebarOpen" class="flex min-w-0 items-center gap-2 pl-1">
        <span class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950">
          <Icon icon="tabler:server-bolt" width="16" height="16" />
        </span>
        <span class="truncate text-sm font-bold tracking-tight text-foreground">{{ siteTitle }}</span>
      </div>

      <button
        type="button"
        class="hidden size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:inline-flex"
        :title="sidebarExpanded ? t('sidebarCollapse') : t('sidebarExpand')"
        :aria-label="sidebarExpanded ? t('sidebarCollapse') : t('sidebarExpand')"
        @click="toggleSidebarExpanded"
      >
        <Icon :icon="sidebarExpanded ? 'tabler:chevron-left' : 'tabler:chevron-right'" width="17" height="17" />
      </button>

      <button
        type="button"
        class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground md:hidden"
        @click="mobileSidebarOpen = false"
      >
        <Icon icon="tabler:x" width="17" height="17" />
      </button>
    </div>

    <!-- Primary Navigation Tree -->
    <nav class="flex-1 space-y-1 overflow-y-auto px-2 py-3">
      <!-- 1. Servers -->
      <button
        type="button"
        class="group flex w-full items-center rounded-xl transition-colors"
        :class="[
          (sidebarExpanded || mobileSidebarOpen) ? 'h-10 justify-between px-2.5' : 'mx-auto size-10 justify-center',
          isServersActive
            ? 'bg-accent text-accent-foreground font-semibold'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        ]"
        :title="!(sidebarExpanded || mobileSidebarOpen) ? t('navServers') : ''"
        @click="goServers"
      >
        <span class="flex min-w-0 items-center gap-2.5">
          <Icon icon="tabler:server-2" width="19" height="19" class="shrink-0" :class="isServersActive ? 'text-emerald-600 dark:text-emerald-400' : ''" />
          <span v-if="sidebarExpanded || mobileSidebarOpen" class="truncate text-[13px]">{{ t('navServers') }}</span>
        </span>
        <span
          v-if="(sidebarExpanded || mobileSidebarOpen) && adminFleetCounts.total > 0"
          class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-300"
        >
          {{ adminFleetCounts.online }}/{{ adminFleetCounts.total }}
        </span>
      </button>

      <!-- 2. System Settings (Expandable Accordion) -->
      <div>
        <button
          type="button"
          class="group flex w-full items-center rounded-xl transition-colors"
          :class="[
            (sidebarExpanded || mobileSidebarOpen) ? 'h-10 justify-between px-2.5' : 'mx-auto size-10 justify-center',
            isTabActive('settings')
              ? 'bg-accent/70 text-accent-foreground font-semibold'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          ]"
          :title="!(sidebarExpanded || mobileSidebarOpen) ? t('navSettings') : ''"
          @click="handleSettingsParentClick"
        >
          <span class="flex min-w-0 items-center gap-2.5">
            <Icon icon="tabler:settings" width="19" height="19" class="shrink-0" :class="isTabActive('settings') ? 'text-emerald-600 dark:text-emerald-400' : ''" />
            <span v-if="sidebarExpanded || mobileSidebarOpen" class="truncate text-[13px]">{{ t('navSettings') }}</span>
          </span>
          <Icon
            v-if="sidebarExpanded || mobileSidebarOpen"
            :icon="settingsGroupExpanded ? 'tabler:chevron-down' : 'tabler:chevron-right'"
            width="15"
            height="15"
            class="shrink-0 opacity-70"
          />
        </button>

        <!-- 5 Indented Settings Sub-Items -->
        <div
          v-if="(sidebarExpanded || mobileSidebarOpen) && settingsGroupExpanded"
          class="ml-4 mt-1 space-y-0.5 border-l border-border/80 pl-2.5"
        >
          <button
            v-for="sub in settingsSubItems"
            :key="sub.key"
            type="button"
            class="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[12.5px] transition-colors"
            :class="isTabActive('settings') && activeSettingsSection === sub.key
              ? 'bg-accent font-semibold text-accent-foreground'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'"
            @click="goAdminTab('settings', sub.key)"
          >
            <span class="truncate">{{ sub.label }}</span>
          </button>
        </div>
      </div>

      <!-- 3. API / MCP Service -->
      <button
        type="button"
        class="group flex w-full items-center rounded-xl transition-colors"
        :class="[
          (sidebarExpanded || mobileSidebarOpen) ? 'h-10 gap-2.5 px-2.5' : 'mx-auto size-10 justify-center',
          isTabActive('apiMcp')
            ? 'bg-accent text-accent-foreground font-semibold'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        ]"
        :title="!(sidebarExpanded || mobileSidebarOpen) ? t('navApiMcp') : ''"
        @click="goAdminTab('apiMcp')"
      >
        <Icon icon="tabler:plug-connected" width="19" height="19" class="shrink-0" :class="isTabActive('apiMcp') ? 'text-emerald-600 dark:text-emerald-400' : ''" />
        <span v-if="sidebarExpanded || mobileSidebarOpen" class="truncate text-[13px]">{{ t('navApiMcp') }}</span>
      </button>

      <!-- 4. Database Management -->
      <button
        type="button"
        class="group flex w-full items-center rounded-xl transition-colors"
        :class="[
          (sidebarExpanded || mobileSidebarOpen) ? 'h-10 gap-2.5 px-2.5' : 'mx-auto size-10 justify-center',
          isTabActive('database')
            ? 'bg-accent text-accent-foreground font-semibold'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        ]"
        :title="!(sidebarExpanded || mobileSidebarOpen) ? t('navDatabase') : ''"
        @click="goAdminTab('database')"
      >
        <Icon icon="tabler:database" width="19" height="19" class="shrink-0" :class="isTabActive('database') ? 'text-emerald-600 dark:text-emerald-400' : ''" />
        <span v-if="sidebarExpanded || mobileSidebarOpen" class="truncate text-[13px]">{{ t('navDatabase') }}</span>
      </button>

      <!-- 5. Theme Store -->
      <button
        type="button"
        class="group flex w-full items-center rounded-xl transition-colors"
        :class="[
          (sidebarExpanded || mobileSidebarOpen) ? 'h-10 gap-2.5 px-2.5' : 'mx-auto size-10 justify-center',
          isTabActive('themeStore')
            ? 'bg-accent text-accent-foreground font-semibold'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        ]"
        :title="!(sidebarExpanded || mobileSidebarOpen) ? t('navThemeStore') : ''"
        @click="goAdminTab('themeStore')"
      >
        <Icon icon="tabler:palette" width="19" height="19" class="shrink-0" :class="isTabActive('themeStore') ? 'text-emerald-600 dark:text-emerald-400' : ''" />
        <span v-if="sidebarExpanded || mobileSidebarOpen" class="truncate text-[13px]">{{ t('navThemeStore') }}</span>
      </button>
    </nav>

    <!-- Bottom Multi-Site Selector & Logout -->
    <div class="shrink-0 space-y-2 border-t border-border/70 p-2">
      <div v-if="multiSite && (sidebarExpanded || mobileSidebarOpen)" class="px-1">
        <label class="mb-1 block text-[11px] font-medium text-muted-foreground">{{ t('adminSiteSelector') }}</label>
        <select
          v-model.number="selectedApiIndex"
          class="cf-select h-8 w-full rounded-lg border border-input bg-background pl-2 text-xs text-foreground focus:border-emerald-500 focus:outline-none"
        >
          <option v-for="(base, idx) in apiBases" :key="idx" :value="idx" class="bg-popover text-popover-foreground">
            [{{ idx }}] {{ base }}
          </option>
        </select>
      </div>

      <button
        type="button"
        class="flex w-full items-center rounded-xl text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
        :class="(sidebarExpanded || mobileSidebarOpen) ? 'h-9 gap-2.5 px-2.5' : 'mx-auto size-10 justify-center'"
        :title="!(sidebarExpanded || mobileSidebarOpen) ? t('adminLogout') : ''"
        @click="emit('logout')"
      >
        <Icon icon="tabler:logout" width="18" height="18" class="shrink-0" />
        <span v-if="sidebarExpanded || mobileSidebarOpen" class="truncate text-[13px] font-medium">{{ t('adminLogout') }}</span>
      </button>
    </div>
  </aside>
</template>
