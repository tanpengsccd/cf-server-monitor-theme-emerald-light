<script setup>
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useTheme } from '../composables/useTheme.js'
import { buildAdminEntryUrl, getBackendStaticAssetUrl } from '../utils/config.js'
import { currentLang, t, toggleLanguage } from '../utils/i18n.js'
import PerformancePopover from './PerformancePopover.vue'
import ThemeOptionsModal from './ThemeOptionsModal.vue'

const props = defineProps({
  siteTitle: { type: String, default: 'CF Server Monitor' },
  isLoggedIn: { type: Boolean, default: false },
  wsStatus: { type: String, default: 'disconnected' }
})

const router = useRouter()
const { themeMode, cycleThemeMode } = useTheme()
const showThemeOptions = ref(false)
const faviconSrc = computed(() => getBackendStaticAssetUrl('favicon.ico', 0))
const adminUrl = computed(() => buildAdminEntryUrl({ apiIndex: 0 }))

const themeIcon = computed(() => {
  if (themeMode.value === 'light') return 'tabler:sun'
  if (themeMode.value === 'dark') return 'tabler:moon'
  return 'tabler:contrast'
})

const themeTitle = computed(() => {
  if (themeMode.value === 'light') return t('themeLight')
  if (themeMode.value === 'dark') return t('themeDark')
  return t('themeAuto')
})

const wsBadge = computed(() => {
  if (props.wsStatus === 'connected') return { label: t('wsConnected'), cls: 'bg-emerald-500' }
  if (props.wsStatus === 'paused') return { label: t('wsPausedHidden'), cls: 'bg-slate-400' }
  if (props.wsStatus === 'reconnecting') return { label: t('wsReconnecting'), cls: 'bg-amber-500' }
  return { label: t('wsDisconnected'), cls: 'bg-rose-500' }
})
</script>

<template>
  <header class="emerald-header-blur sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
    <div class="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-3 px-4">
      <button
        type="button"
        class="flex min-w-0 items-center gap-2.5 text-left"
        @click="router.push('/')"
      >
        <img
          :src="faviconSrc"
          :alt="siteTitle"
          class="size-7 shrink-0 rounded-md"
          @error="e => { e.target.style.display = 'none' }"
        >
        <span class="truncate text-base font-bold tracking-tight text-foreground">{{ siteTitle }}</span>
        <span class="hidden items-center gap-1.5 rounded-full border border-border/70 bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline-flex">
          <span class="size-1.5 rounded-full" :class="wsBadge.cls" />
          <span>{{ wsBadge.label }}</span>
        </span>
      </button>

      <div class="flex shrink-0 items-center gap-1">
        <!-- Local Browser Performance Switches -->
        <PerformancePopover />

        <!-- Server theme_options editor (logged-in admins only, writes POST /api/theme_options) -->
        <button
          v-if="isLoggedIn"
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          :title="t('themeOptionsTitle')"
          @click="showThemeOptions = true"
        >
          <Icon icon="tabler:palette" width="16" height="16" />
          <span class="hidden lg:inline">{{ t('themeOptionsTitle') }}</span>
        </button>

        <!-- Language toggle -->
        <button
          type="button"
          class="inline-flex h-8 items-center justify-center rounded-lg px-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          :title="t('langSwitch')"
          @click="toggleLanguage"
        >
          {{ currentLang === 'zh' ? 'EN' : '中' }}
        </button>

        <!-- Theme toggle -->
        <button
          type="button"
          class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          :title="themeTitle"
          :aria-label="themeTitle"
          @click="cycleThemeMode"
        >
          <Icon :icon="themeIcon" width="17" height="17" />
        </button>

        <!-- Admin Panel Entry: STRICTLY jumps to /admin#/admin -->
        <a
          :href="adminUrl"
          class="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          :title="t('adminPanel')"
          :aria-label="t('adminPanel')"
        >
          <Icon icon="tabler:settings" width="17" height="17" />
        </a>
      </div>
    </div>

    <ThemeOptionsModal v-if="isLoggedIn" v-model:open="showThemeOptions" />
  </header>
</template>
