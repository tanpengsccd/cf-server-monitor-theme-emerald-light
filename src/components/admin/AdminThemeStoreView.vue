<script setup>
import { Icon } from '@iconify/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { showAdminToast } from '../../composables/useAdminSession.js'
import { adminPost, APPEARANCE_FIELDS, fetchThemeStoreCatalog, normalizeGithubTreeUrl } from '../../utils/adminApi.js'
import { currentLang, t } from '../../utils/i18n.js'

const props = defineProps({
  apiIndex: { type: Number, default: 0 }
})

const loading = ref(false)
const busy = ref('')
const fullSettings = ref({})
const currentThemeUrl = ref('')
const currentAdminTheme = ref('builtin')
const customAdminUrl = ref('')
const customVisitorUrl = ref('')
const catalog = ref([])

const load = async () => {
  loading.value = true
  try {
    const [cfgRes, storeList] = await Promise.all([
      adminPost({ action: 'get_settings' }, props.apiIndex),
      fetchThemeStoreCatalog(props.apiIndex).catch(() => [])
    ])
    if (!cfgRes.error && cfgRes.data?.settings) {
      fullSettings.value = cfgRes.data.settings
      currentThemeUrl.value = cfgRes.data.settings.theme_url || ''
      currentAdminTheme.value = cfgRes.data.settings.admin_theme || 'builtin'
      customVisitorUrl.value = currentThemeUrl.value
      customAdminUrl.value = currentAdminTheme.value.startsWith('https://github.com/') ? currentAdminTheme.value : ''
    }
    catalog.value = storeList
  } finally {
    loading.value = false
  }
}

const applyAdminTheme = async (value) => {
  if (busy.value) return
  busy.value = `admin:${value}`
  try {
    const res = await adminPost({ action: 'save_admin_theme', admin_theme: value }, props.apiIndex)
    if (res.error) {
      showAdminToast(res.error, 'error')
      return
    }
    currentAdminTheme.value = res.data?.admin_theme || value
    showAdminToast('Admin theme saved ✓', 'success')
  } finally {
    busy.value = ''
  }
}

const previewAdminUrl = async () => {
  const url = normalizeGithubTreeUrl(customAdminUrl.value)
  if (!url) { showAdminToast('Invalid GitHub tree URL', 'error'); return }
  const res = await adminPost({ action: 'start_theme_preview', theme_url: url, scope: 'admin' }, props.apiIndex)
  if (res.error || !res.data?.preview_url) showAdminToast(res.error || 'Preview failed', 'error')
  else window.open(res.data.preview_url, '_blank', 'noopener,noreferrer')
}

const applyCustomAdmin = async () => {
  const url = normalizeGithubTreeUrl(customAdminUrl.value)
  if (!url) { showAdminToast('Invalid GitHub tree URL', 'error'); return }
  await applyAdminTheme(url)
}

const saveVisitorTheme = async (themeUrl) => {
  if (busy.value) return
  busy.value = `visitor:${themeUrl || 'builtin'}`
  try {
    const appearancePayload = {}
    for (const field of APPEARANCE_FIELDS) {
      if (field === 'theme_options') continue
      appearancePayload[field] = fullSettings.value[field] ?? ''
    }
    const existingThemeOpts = fullSettings.value.theme_options && typeof fullSettings.value.theme_options === 'object'
      ? fullSettings.value.theme_options
      : {}
    const res = await adminPost({
      action: 'save_settings',
      settings: {
        ...appearancePayload,
        appearance_options: { theme_options: existingThemeOpts },
        theme_url: themeUrl
      }
    }, props.apiIndex)
    if (res.error) {
      showAdminToast(res.error, 'error')
      return
    }
    currentThemeUrl.value = themeUrl
    customVisitorUrl.value = themeUrl
    showAdminToast('Visitor theme updated ✓', 'success')
  } finally {
    busy.value = ''
  }
}

const previewVisitorUrl = async (rawUrl) => {
  const url = normalizeGithubTreeUrl(rawUrl)
  if (!url) { showAdminToast('Invalid GitHub tree URL', 'error'); return }
  const res = await adminPost({ action: 'start_theme_preview', theme_url: url, scope: 'visitor' }, props.apiIndex)
  if (res.error || !res.data?.preview_url) showAdminToast(res.error || 'Preview failed', 'error')
  else window.open(res.data.preview_url, '_blank', 'noopener,noreferrer')
}

const getThemeDesc = (theme) => {
  const desc = theme?.description
  if (!desc || typeof desc !== 'object') return ''
  return currentLang.value === 'zh' ? (desc['zh-CN'] || desc.en || '') : (desc.en || desc['zh-CN'] || '')
}

const getThemeLatestUrl = (theme) => {
  const v = Array.isArray(theme?.versions) && theme.versions[0]
  if (v?.theme_url) return v.theme_url
  if (theme?.url && theme?.branch) return `${theme.url.replace(/\/$/, '')}/tree/${theme.branch}`
  return ''
}

watch(() => props.apiIndex, load)
onMounted(load)
</script>

<template>
  <div class="mx-auto w-full max-w-[1080px] space-y-6 px-4 py-6 sm:px-6 text-xs">
    <!-- Section 1: Gen-2 Admin Console Theme -->
    <section class="rounded-xl border border-border bg-card p-6 space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-2 border-b border-border/60 pb-3.5">
        <div>
          <h2 class="text-base font-bold text-foreground">{{ t('themeAdminTitle') }}</h2>
          <p class="mt-0.5 text-muted-foreground">{{ t('themeAdminDesc') }}</p>
        </div>
        <span class="rounded-lg bg-muted/60 px-2.5 py-1 text-[11px] text-muted-foreground">
          {{ t('themeEmergencyHint') }} <code class="font-mono text-emerald-600 dark:text-emerald-400">/admin?adminTheme=builtin</code>
        </span>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div
          class="flex flex-col justify-between rounded-xl border p-4 transition-colors"
          :class="currentAdminTheme === 'builtin' ? 'border-emerald-500 bg-accent/40' : 'border-border bg-muted/20'"
        >
          <div>
            <div class="flex items-center justify-between">
              <span class="font-bold text-foreground">{{ t('themeAdminBuiltin') }}</span>
              <span v-if="currentAdminTheme === 'builtin'" class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">{{ t('themeActiveBadge') }}</span>
            </div>
            <p class="mt-1 text-muted-foreground">Built-in fallback terminal UI</p>
          </div>
          <button
            type="button"
            :disabled="currentAdminTheme === 'builtin' || Boolean(busy)"
            class="mt-3 h-8 w-fit rounded-lg border border-border bg-card px-3 font-medium text-foreground hover:bg-muted disabled:opacity-50"
            @click="applyAdminTheme('builtin')"
          >
            {{ t('themeApplyBtn') }}
          </button>
        </div>

        <div
          class="flex flex-col justify-between rounded-xl border p-4 transition-colors"
          :class="currentAdminTheme === 'follow' ? 'border-emerald-500 bg-accent/40' : 'border-border bg-muted/20'"
        >
          <div>
            <div class="flex items-center justify-between">
              <span class="font-bold text-foreground">{{ t('themeAdminFollow') }}</span>
              <span v-if="currentAdminTheme === 'follow'" class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">{{ t('themeActiveBadge') }}</span>
            </div>
            <p class="mt-1 text-muted-foreground">Auto-loads Gen-2 admin.html from visitor theme</p>
          </div>
          <button
            type="button"
            :disabled="currentAdminTheme === 'follow' || Boolean(busy)"
            class="mt-3 h-8 w-fit rounded-lg bg-emerald-600 px-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
            @click="applyAdminTheme('follow')"
          >
            {{ t('themeApplyBtn') }}
          </button>
        </div>
      </div>

      <div class="flex flex-wrap gap-2 pt-1">
        <input v-model.trim="customAdminUrl" type="text" :placeholder="t('themeAdminCustomPlaceholder')" class="h-9 flex-1 min-w-[220px] rounded-lg border border-input bg-background px-3 font-mono text-foreground">
        <button type="button" :disabled="!customAdminUrl" class="h-9 rounded-lg border border-border bg-card px-3 font-medium text-foreground hover:bg-muted disabled:opacity-50" @click="previewAdminUrl">{{ t('themePreviewBtn') }}</button>
        <button type="button" :disabled="!customAdminUrl || Boolean(busy)" class="h-9 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950" @click="applyCustomAdmin">{{ t('themeApplyBtn') }}</button>
      </div>
    </section>

    <!-- Section 2: Visitor Dashboard Themes -->
    <section class="rounded-xl border border-border bg-card p-6 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3.5">
        <h2 class="text-base font-bold text-foreground">{{ t('themeVisitorTitle') }}</h2>
        <button v-if="currentThemeUrl" type="button" :disabled="Boolean(busy)" class="h-8 rounded-lg border border-border bg-card px-3 font-medium text-foreground hover:bg-muted" @click="saveVisitorTheme('')">
          {{ t('themeResetBuiltinBtn') }}
        </button>
      </div>

      <div class="flex flex-wrap gap-2">
        <input v-model.trim="customVisitorUrl" type="text" placeholder="https://github.com/Author/theme/tree/dist" class="h-9 flex-1 min-w-[220px] rounded-lg border border-input bg-background px-3 font-mono text-foreground">
        <button type="button" :disabled="!customVisitorUrl" class="h-9 rounded-lg border border-border bg-card px-3 font-medium text-foreground hover:bg-muted disabled:opacity-50" @click="previewVisitorUrl(customVisitorUrl)">{{ t('themePreviewBtn') }}</button>
        <button type="button" :disabled="!customVisitorUrl || Boolean(busy)" class="h-9 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950" @click="saveVisitorTheme(normalizeGithubTreeUrl(customVisitorUrl))">{{ t('themeApplyBtn') }}</button>
      </div>

      <div v-if="loading" class="py-8 text-center text-muted-foreground">{{ t('loading') }}</div>
      <div v-else-if="catalog.length" class="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="theme in catalog" :key="theme.id" class="flex flex-col overflow-hidden rounded-xl border border-border bg-muted/20">
          <div class="aspect-video w-full overflow-hidden bg-muted">
            <img v-if="theme.cover" :src="theme.cover" :alt="theme.title" class="size-full object-cover">
          </div>
          <div class="flex flex-1 flex-col p-3.5">
            <div class="flex items-center justify-between gap-2">
              <h3 class="truncate font-bold text-foreground">{{ theme.title }}</h3>
              <span v-if="theme.author" class="text-[11px] text-muted-foreground">{{ theme.author }}</span>
            </div>
            <p class="mt-1 line-clamp-2 flex-1 text-muted-foreground">{{ getThemeDesc(theme) }}</p>
            <div class="mt-3 flex gap-2">
              <button v-if="getThemeLatestUrl(theme)" type="button" class="h-7 flex-1 rounded-lg border border-border bg-card text-[11px] font-medium hover:bg-muted" @click="previewVisitorUrl(getThemeLatestUrl(theme))">{{ t('themePreviewBtn') }}</button>
              <button v-if="getThemeLatestUrl(theme)" type="button" class="h-7 flex-1 rounded-lg bg-emerald-600 text-[11px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950" @click="saveVisitorTheme(getThemeLatestUrl(theme))">{{ t('themeApplyBtn') }}</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
