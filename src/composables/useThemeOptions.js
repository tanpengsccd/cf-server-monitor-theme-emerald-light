import { reactive, ref } from 'vue'
import { saveThemeOptions } from '../utils/api.js'

export const DEFAULT_THEME_OPTIONS = Object.freeze({
  defaultViewMode: 'list',
  defaultDetailMode: false,
  defaultShowWorldMap: false,
  offlineNodesLast: true,
  alertEnabled: false,
  alertTitle: '',
  alertContent: '',
  icpNumber: '',
  icpUrl: 'https://beian.miit.gov.cn/',
  policeNumber: '',
  policeUrl: ''
})

const themeOptions = reactive({ ...DEFAULT_THEME_OPTIONS })
const savingThemeOptions = ref(false)

export function normalizeThemeOptions(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    defaultViewMode: src.defaultViewMode === 'card' || src.defaultViewMode === 'list'
      ? src.defaultViewMode
      : DEFAULT_THEME_OPTIONS.defaultViewMode,
    defaultDetailMode: typeof src.defaultDetailMode === 'boolean'
      ? src.defaultDetailMode
      : DEFAULT_THEME_OPTIONS.defaultDetailMode,
    defaultShowWorldMap: typeof src.defaultShowWorldMap === 'boolean'
      ? src.defaultShowWorldMap
      : DEFAULT_THEME_OPTIONS.defaultShowWorldMap,
    offlineNodesLast: typeof src.offlineNodesLast === 'boolean'
      ? src.offlineNodesLast
      : DEFAULT_THEME_OPTIONS.offlineNodesLast,
    alertEnabled: Boolean(src.alertEnabled),
    alertTitle: typeof src.alertTitle === 'string' ? src.alertTitle : '',
    alertContent: typeof src.alertContent === 'string' ? src.alertContent : '',
    icpNumber: typeof src.icpNumber === 'string' ? src.icpNumber : '',
    icpUrl: typeof src.icpUrl === 'string' && src.icpUrl.trim() ? src.icpUrl.trim() : DEFAULT_THEME_OPTIONS.icpUrl,
    policeNumber: typeof src.policeNumber === 'string' ? src.policeNumber : '',
    policeUrl: typeof src.policeUrl === 'string' ? src.policeUrl.trim() : ''
  }
}

export function applyServerThemeOptions(raw) {
  Object.assign(themeOptions, normalizeThemeOptions(raw))
}

export function useThemeOptions() {
  const persistThemeOptions = async (draft, apiIndex = 0) => {
    savingThemeOptions.value = true
    try {
      const normalized = normalizeThemeOptions(draft)
      const saved = await saveThemeOptions(normalized, apiIndex)
      applyServerThemeOptions(saved)
      return saved
    } finally {
      savingThemeOptions.value = false
    }
  }

  return {
    themeOptions,
    savingThemeOptions,
    persistThemeOptions
  }
}
