import { computed, ref } from 'vue'
import { STORAGE } from '../utils/constants.js'

const STORAGE_KEY = STORAGE.THEME_PREFERENCE

const normalizeTheme = (value, fallback = 'auto') => {
  const v = String(value || '').trim().toLowerCase()
  if (v === 'auto' || v === 'light' || v === 'dark') return v
  return fallback === 'light' || fallback === 'dark' ? fallback : 'auto'
}

const readStored = () => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
  } catch {
    return null
  }
}

const getSystemDark = () => {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

let serverDefaultTheme = 'auto'
const themeMode = ref(normalizeTheme(readStored(), serverDefaultTheme))
const systemDark = ref(getSystemDark())

const isDark = computed(() => {
  if (themeMode.value === 'dark') return true
  if (themeMode.value === 'light') return false
  return systemDark.value
})

const syncDomTheme = () => {
  if (typeof document === 'undefined') return
  const dark = isDark.value
  document.documentElement.classList.toggle('dark', dark)
  document.body.classList.toggle('dark', dark)
  document.body.classList.toggle('light', !dark)
}

if (typeof window !== 'undefined' && window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const listener = (e) => {
    systemDark.value = Boolean(e.matches)
    syncDomTheme()
  }
  if (mq.addEventListener) mq.addEventListener('change', listener)
  else if (mq.addListener) mq.addListener(listener)
}

export const applyDefaultTheme = (preferredTheme) => {
  serverDefaultTheme = normalizeTheme(preferredTheme, 'auto')
  const stored = readStored()
  themeMode.value = normalizeTheme(stored, serverDefaultTheme)
  syncDomTheme()
}

export const setThemeMode = (next) => {
  const normalized = normalizeTheme(next, 'auto')
  themeMode.value = normalized
  try {
    localStorage.setItem(STORAGE_KEY, normalized)
  } catch {
    // ignore
  }
  syncDomTheme()
}

export const cycleThemeMode = () => {
  const order = ['auto', 'light', 'dark']
  const idx = order.indexOf(themeMode.value)
  setThemeMode(order[(idx + 1) % order.length])
}

export const useTheme = () => {
  syncDomTheme()
  return {
    themeMode,
    isDark,
    setThemeMode,
    cycleThemeMode
  }
}
