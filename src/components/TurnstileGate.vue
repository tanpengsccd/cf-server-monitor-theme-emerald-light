<script setup>
import { Icon } from '@iconify/vue'
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useTheme } from '../composables/useTheme.js'
import { t } from '../utils/i18n.js'
import { loadTurnstileScript, setStoredTurnstileToken } from '../utils/turnstile.js'

const props = defineProps({
  siteKey: { type: String, required: true }
})

const emit = defineEmits(['verified'])

const { isDark } = useTheme()
const containerRef = ref(null)
const errorMsg = ref('')
let widgetId = null

const mountWidget = async () => {
  errorMsg.value = ''
  try {
    const turnstile = await loadTurnstileScript()
    await nextTick()
    if (!containerRef.value || !turnstile) return
    if (widgetId !== null) {
      try { turnstile.remove(widgetId) } catch {}
      widgetId = null
    }
    widgetId = turnstile.render(containerRef.value, {
      sitekey: props.siteKey,
      theme: isDark.value ? 'dark' : 'light',
      callback(token) {
        setStoredTurnstileToken(token)
        emit('verified', token)
      },
      'error-callback'() {
        errorMsg.value = t('turnstileError')
      },
      'expired-callback'() {
        errorMsg.value = t('turnstileError')
      }
    })
  } catch {
    errorMsg.value = t('turnstileError')
  }
}

onMounted(mountWidget)

onBeforeUnmount(() => {
  if (widgetId !== null && typeof window !== 'undefined' && window.turnstile) {
    try { window.turnstile.remove(widgetId) } catch {}
  }
})
</script>

<template>
  <div class="mx-auto my-14 max-w-md px-4">
    <div class="emerald-surface space-y-4 rounded-2xl border border-emerald-500/25 p-6 text-center shadow-lg">
      <div class="mx-auto flex size-11 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
        <Icon icon="tabler:shield-check" width="24" height="24" />
      </div>
      <div class="space-y-1">
        <h2 class="text-base font-bold text-foreground">{{ t('turnstileTitle') }}</h2>
        <p class="text-xs leading-relaxed text-muted-foreground">{{ t('turnstileDesc') }}</p>
      </div>
      <div ref="containerRef" class="flex min-h-[66px] items-center justify-center" />
      <div v-if="errorMsg" class="space-y-2">
        <p class="text-xs text-rose-500">{{ errorMsg }}</p>
        <button
          type="button"
          class="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          @click="mountWidget"
        >
          {{ t('retry') }}
        </button>
      </div>
    </div>
  </div>
</template>
