import { STORAGE } from './constants.js'

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

let scriptPromise = null

export const isTruthyConfig = (value) => value === true || value === 'true' || value === 1 || value === '1'

/**
 * Route-aware visitor Turnstile gate decision:
 * - Admin routes (/admin) handle Turnstile inside AdminLoginView, so clicking Admin Panel
 *   from a Turnstile-gated visitor route must immediately switch to AdminConsole.
 * - Private unauthenticated sites redirect straight to /admin rather than gating '/'.
 */
export const shouldRequireVisitorTurnstile = ({
  configLoaded = false,
  turnstileEnabled = false,
  turnstileVerified = false,
  isAdminRoute = false,
  isPublicSite = true,
  isLoggedIn = false
} = {}) => {
  if (!configLoaded || !turnstileEnabled || turnstileVerified || isAdminRoute) {
    return false
  }
  return Boolean(isPublicSite || isLoggedIn)
}

export const getStoredTurnstileVerified = () => {
  try {
    return localStorage.getItem(STORAGE.TURNSTILE_VERIFIED) || ''
  } catch {
    return ''
  }
}

export const setStoredTurnstileToken = (token) => {
  try {
    if (token) localStorage.setItem(STORAGE.TURNSTILE_TOKEN, token)
  } catch {
    // ignore
  }
}

export const clearStoredTurnstile = () => {
  try {
    localStorage.removeItem(STORAGE.TURNSTILE_TOKEN)
    localStorage.removeItem(STORAGE.TURNSTILE_VERIFIED)
  } catch {
    // ignore
  }
}

export const loadTurnstileScript = () => {
  if (typeof window !== 'undefined' && window.turnstile) {
    return Promise.resolve(window.turnstile)
  }
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve(window.turnstile)
    script.onerror = (err) => {
      scriptPromise = null
      reject(err)
    }
    document.head.appendChild(script)
  })

  return scriptPromise
}
