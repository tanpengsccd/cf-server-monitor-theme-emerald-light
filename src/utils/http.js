import { buildAdminEntryUrl, getApiBaseByIndex, getApiBases } from './config.js'
import { STORAGE } from './constants.js'

export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000

const DEFAULT_ERROR_MESSAGES = {
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Database upgrade required',
  500: 'Internal Server Error'
}

let turnstileEnabledGlobal = false
let turnstileChallengeHandler = null
let unauthorizedRedirectInFlight = false

export const setGlobalTurnstileEnabled = (enabled) => {
  turnstileEnabledGlobal = Boolean(enabled)
}

export const isGlobalTurnstileEnabled = () => turnstileEnabledGlobal

export const registerTurnstileChallengeHandler = (handler) => {
  turnstileChallengeHandler = typeof handler === 'function' ? handler : null
}

const safeGetStorage = (key) => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  } catch {
    return null
  }
}

const safeSetStorage = (key, value) => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  } catch {
    // ignore
  }
}

const safeRemoveStorage = (key) => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

export const clearTurnstileCache = () => {
  safeRemoveStorage(STORAGE.TURNSTILE_TOKEN)
  safeRemoveStorage(STORAGE.TURNSTILE_VERIFIED)
}

export const redirectToAdminLogin = (apiIndex = 0) => {
  if (typeof window === 'undefined' || unauthorizedRedirectInFlight) return
  unauthorizedRedirectInFlight = true
  window.location.assign(buildAdminEntryUrl({ apiIndex }))
}

const createHeaders = ({
  includeAuth = true,
  includeTurnstile = true,
  includeTurnstileVerified = true,
  forceTurnstile = false
} = {}) => {
  const headers = {
    'Content-Type': 'application/json'
  }

  if (includeAuth) {
    const token = safeGetStorage(STORAGE.JWT_TOKEN)
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
  }

  // Strictly obey theme-ai-prompt.md:
  // - If turnstile_enabled is false and no cached turnstile_verified exists, send zero Turnstile headers.
  // - If a cached turnstile_verified exists from a prior verified session, send X-Turnstile-Verified
  //   on initial /api/config so page reloads never re-trigger Turnstile.
  const verified = includeTurnstileVerified ? safeGetStorage(STORAGE.TURNSTILE_VERIFIED) : ''
  const shouldAttachTurnstile = forceTurnstile || turnstileEnabledGlobal
  if (verified) {
    headers['X-Turnstile-Verified'] = verified
  } else if (shouldAttachTurnstile && includeTurnstile) {
    const token = safeGetStorage(STORAGE.TURNSTILE_TOKEN)
    if (token) {
      headers['X-Turnstile-Token'] = token
    }
  }

  return headers
}

const doFetch = async (url, init, timeoutMs = null) => {
  if (!timeoutMs) {
    return fetch(url, init)
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

const handleResponse = async (res, { autoRedirect = true, apiIndex = 0, triggerTurnstileHandler = true } = {}) => {
  if (res.status === 401) {
    safeRemoveStorage(STORAGE.JWT_TOKEN)
    if (autoRedirect) {
      redirectToAdminLogin(apiIndex)
    }
    return { error: DEFAULT_ERROR_MESSAGES[401], status: 401 }
  }

  if (res.status === 403) {
    if (triggerTurnstileHandler) {
      clearTurnstileCache()
      if (turnstileChallengeHandler) {
        turnstileChallengeHandler()
      }
    }
    return { error: DEFAULT_ERROR_MESSAGES[403], status: 403, needsTurnstile: true }
  }

  if (!res.ok) {
    let errorMessage = DEFAULT_ERROR_MESSAGES[res.status] || 'Request failed'
    let errorCode = res.status
    let messageKey = null
    try {
      const payload = await res.json()
      if (payload?.message) messageKey = payload.message
      if (payload?.error) errorMessage = payload.error
      if (payload?.code) errorCode = payload.code
    } catch {
      // ignore
    }
    return { error: errorMessage, code: errorCode, status: res.status, message: messageKey }
  }

  try {
    const data = await res.json()
    if (data && typeof data === 'object' && data.turnstile_verified) {
      safeSetStorage(STORAGE.TURNSTILE_VERIFIED, String(data.turnstile_verified))
      safeRemoveStorage(STORAGE.TURNSTILE_TOKEN)
    }
    return { data, status: res.status }
  } catch {
    return { data: null, status: res.status }
  }
}

const request = async (method, url, body = null, options = {}) => {
  const {
    includeAuth = true,
    includeTurnstile = true,
    includeTurnstileVerified = true,
    forceTurnstile = false,
    autoRedirect = true,
    triggerTurnstileHandler = true,
    extraHeaders = null,
    apiIndex = 0,
    baseUrl = null,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS
  } = options

  const base = baseUrl ?? getApiBaseByIndex(apiIndex)
  const headers = {
    ...createHeaders({
      includeAuth,
      includeTurnstile,
      includeTurnstileVerified,
      forceTurnstile
    }),
    ...(extraHeaders && typeof extraHeaders === 'object' ? extraHeaders : {})
  }

  try {
    const res = await doFetch(`${base}${url}`, {
      method,
      headers,
      body: body != null ? JSON.stringify(body) : undefined,
      credentials: 'include'
    }, timeoutMs)
    return {
      ...(await handleResponse(res, { autoRedirect, apiIndex, triggerTurnstileHandler })),
      baseUrl: base,
      apiIndex
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { error: 'Request timeout', status: 0, baseUrl: base, apiIndex, timeout: true }
    }
    return {
      error: error?.message || 'Network error',
      status: 0,
      baseUrl: base,
      apiIndex,
      corsError: true
    }
  }
}

export const http = {
  getByIndex: (url, apiIndex = 0, options = {}) =>
    request('GET', url, null, { ...options, apiIndex }),
  postByIndex: (url, body, apiIndex = 0, options = {}) =>
    request('POST', url, body, { ...options, apiIndex }),
  getAll: async (url, options = {}) => {
    const bases = getApiBases()
    return Promise.all(
      bases.map((base, idx) =>
        request('GET', url, null, { ...options, baseUrl: base, apiIndex: idx })
      )
    )
  }
}
