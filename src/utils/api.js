import { observeShield, shieldEpoch, shields } from './shieldMonitor.js'
import { getApiBases, getInitialTitle, getWsBaseByIndex, hasMultipleApiBases } from './config.js'
import {
  ALLOWED_HISTORY_HOURS,
  DEFAULT_HISTORY_HOURS,
  DEFAULT_SITE_TITLE,
  FRONTEND_WS_TIMEOUT_MINUTES_MAX,
  LATENCY_WINDOW,
  STORAGE,
  TIME
} from './constants.js'
import { http, setTurnstileEnabled } from './http.js'
import { extractSampleMetrics } from './sampleMerge.js'
import { normalizeTimestamp } from './time.js'
import {
  clearStoredTurnstile,
  getStoredTurnstileToken,
  getStoredTurnstileVerified,
  isTruthyConfig,
  setStoredTurnstileToken,
  setStoredTurnstileVerified,
  turnstileScope
} from './turnstile.js'

/**
 * STRICT COMPLIANCE WITH theme-ai-prompt.md:
 * This module ONLY calls the 6 approved public endpoints:
 *   1. GET  /api/config        (fetched ONCE per page lifecycle, cached in memory)
 *   2. GET  /api/servers       (entry, visibility restore, Shield snapshots and handshake probes)
 *   3. GET  /api/server?id=    (standalone /#/server/:id detail page only)
 *   4. GET  /api/history/all   (shared dedup cache across LoadCharts + PingLossChart)
 *   5. WSS  /api/ws            (subscribe=all on Dashboard, subscribe=<id> on ServerDetail)
 *   6. POST /api/theme_options (logged-in theme_options write only)
 */

const listConfig = new Map()
export function displayConfig(index, single = {}) {
  const base = cachedSiteConfigs?.[index]?.data || {}
  const config = { ...(listConfig.get(index) || {}), ...single }
  // Pick public keys explicitly. Never project the full account configuration.
  for (const key of ['show_tf', 'show_price', 'show_expire', 'show_three_net_details']) {
    config[key] = isTruthyConfig(config[key] ?? base[key] ?? false)
  }
  for (const key of ['custom_ct', 'custom_cu', 'custom_cm', 'custom_bd', 'node_1', 'node_2', 'node_3', 'node_4']) {
    config[key + '_name'] ||= base[key + '_name']
  }
  if (Number(base.theme_options?.three_net_panel_count ?? config.three_net_panel_count ?? 3) === 0) {
    config.show_three_net_details = false
  }
  return config
}

let cachedSiteConfigs = null
let pendingConfigPromise = null

// Short-lived shared cache + in-flight deduplication for /api/history/all so LoadCharts
// and PingLossChart inside the same Detail view NEVER send two requests for the same server+hours.
const HISTORY_CACHE_TTL_MS = 15_000
const historyCache = new Map()
const historyInFlight = new Map()
let historyGeneration = 0

export const resetConfigCache = () => {
  listConfig.clear()
  clearHistoryCache()
  cachedSiteConfigs = null
  pendingConfigPromise = null
}

export const getCachedSiteConfigs = () => cachedSiteConfigs

export const normalizeLiveSocketTimeoutMinutes = (value) => {
  const minutes = Number(value)
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= FRONTEND_WS_TIMEOUT_MINUTES_MAX
    ? minutes
    : 0
}

export const normalizeAllowedHours = (hours) => {
  const num = Number(hours)
  if (ALLOWED_HISTORY_HOURS.includes(num)) return num
  return DEFAULT_HISTORY_HOURS
}

export const isServerOnline = (server, now = Date.now()) => {
  const lastUpdated = normalizeTimestamp(server?.report_timestamp ?? server?.last_updated, 0)
  return lastUpdated > 0 && (now - lastUpdated) < TIME.ONLINE_THRESHOLD_MS
}

export const getFlagRegionCode = (region) => {
  const code = String(region || '').trim().toUpperCase()
  if (!code) return ''
  if (code === 'TW') return 'cn'
  return code.toLowerCase()
}

export const buildServerKey = (id, apiIndex = 0) => `${apiIndex}:${id}`

// Config handles stale tickets before route-specific challenge handling, including /admin.
const requestConfig = (baseUrl, apiIndex, extraHeaders = null) =>
  http.getByIndex('/api/config', apiIndex, {
    baseUrl,
    autoRedirect: false,
    triggerTurnstileHandler: false,
    includeTurnstileVerified: false,
    extraHeaders
  })

const fetchConfig = async (baseUrl, apiIndex) => {
  // Never replay an interrupted widget exchange on page load.
  setStoredTurnstileToken('', baseUrl)
  const verified = getStoredTurnstileVerified(baseUrl)
  let result = await requestConfig(baseUrl, apiIndex, verified ? { 'X-Turnstile-Verified': verified } : null)
  if (verified && result.status === 403) {
    if (getStoredTurnstileVerified(baseUrl) === verified) setStoredTurnstileVerified('', baseUrl)
    result = await requestConfig(baseUrl, apiIndex)
  }
  const { data = null, status, error = null } = result
  if (data) {
    const enabled = isTruthyConfig(data.turnstile_enabled)
    setTurnstileEnabled(baseUrl, enabled)
    if (!enabled && !data.turnstile_verified) clearStoredTurnstile(baseUrl)
    else if (verified && data.verified === false && !data.turnstile_verified && getStoredTurnstileVerified(baseUrl) === verified) {
      setStoredTurnstileVerified('', baseUrl)
    }
  }
  return { baseUrl, apiIndex, data, status, error }
}

export const loadSiteConfigsOnce = async () => {
  if (cachedSiteConfigs) return cachedSiteConfigs
  if (!pendingConfigPromise) {
    const pending = Promise.all(getApiBases().map(fetchConfig)).then(results => {
      if (pendingConfigPromise === pending) {
        for (const { apiIndex, data } of results) {
          if (data?.shield?.active || data?.authorization) observeShield(apiIndex, data.shield)
        }
        cachedSiteConfigs = results
        pendingConfigPromise = null
      }
      return results
    })
    pendingConfigPromise = pending
  }
  return pendingConfigPromise
}

const exchanges = new Map()

// Claim the one-shot token synchronously. Only the originating site may redeem it,
// and concurrent callbacks for the same challenge share the response.
export const exchangeTurnstileToken = (apiIndex, token) => {
  const target = cachedSiteConfigs?.[apiIndex]
  if (!target || !token) return Promise.resolve(false)
  const { baseUrl } = target
  const scope = turnstileScope(baseUrl)
  const pending = exchanges.get(scope)
  if (pending?.token === token) return pending.promise
  if (pending || getStoredTurnstileToken(baseUrl) !== token) return Promise.resolve(false)
  setStoredTurnstileToken('', baseUrl)
  const promise = requestConfig(baseUrl, apiIndex, { 'X-Turnstile-Token': token })
    .then(({ data }) => {
      if (cachedSiteConfigs?.[apiIndex] !== target) return false
      if (!data?.turnstile_verified && data?.verified !== true) return false
      if (data.shield?.active) observeShield(apiIndex, data.shield)
      target.data = { ...target.data, ...data, verified: true }
      return true
    })
    .finally(() => exchanges.delete(scope))
  exchanges.set(scope, { token, promise })
  return promise
}

export const updateCachedThemeOptions = (nextThemeOptions, apiIndex = 0) => {
  if (!cachedSiteConfigs) return
  const target = cachedSiteConfigs[apiIndex]
  if (target?.data) {
    target.data = {
      ...target.data,
      theme_options: nextThemeOptions
    }
  }
}

/**
 * 6. POST /api/theme_options — write theme's own runtime configuration (JWT required).
 */
export const saveThemeOptions = async (themeOptions, apiIndex = 0) => {
  if (!themeOptions || typeof themeOptions !== 'object' || Array.isArray(themeOptions)) {
    throw new Error('invalidThemeOptionsFormat')
  }
  const result = await http.postByIndex(
    '/api/theme_options',
    { theme_options: themeOptions },
    apiIndex,
    { includeAuth: true, autoRedirect: false }
  )
  if (result.error) {
    const err = new Error(result.error)
    err.status = result.status
    err.code = result.code
    throw err
  }
  const saved = result.data?.theme_options ?? themeOptions
  updateCachedThemeOptions(saved, apiIndex)
  return saved
}

/**
 * 2. GET /api/servers — Shield refreshes are scoped to the affected site.
 */
export const fetchServersAll = async (index) => {
  const options = { includeAuth: true, autoRedirect: true }
  const results = index === undefined
    ? await http.getAll('/api/servers', options)
    : [await http.getByIndex('/api/servers', index, options)]

  const multiSite = hasMultipleApiBases()
  const localTitle = getInitialTitle() || DEFAULT_SITE_TITLE
  const merged = {
    servers: [],
    latestReportUpdates: [],
    stats: {
      total: 0,
      online: 0,
      offline: 0,
      globalSpeedIn: 0,
      globalSpeedOut: 0,
      globalNetTx: 0,
      globalNetRx: 0
    },
    regionStats: {},
    sysConfig: {
      show_price: true,
      show_expire: true,
      show_tf: true,
      show_three_net_details: true,
      custom_ct_name: '电信',
      custom_cu_name: '联通',
      custom_cm_name: '移动',
      custom_bd_name: 'BGP',
      node_1_name: 'Node 1',
      node_2_name: 'Node 2',
      node_3_name: 'Node 3',
      node_4_name: 'Node 4',
      site_title: multiSite ? localTitle : DEFAULT_SITE_TITLE,
      latency_window: { ...LATENCY_WINDOW }
    },
    errors: [],
    shields: new Map(),
    serverIdsByApiIndex: new Map()
  }

  for (const res of results) {
    if (res.data?.shield?.active === true || res.shield?.active === true) {
      merged.shields.set(res.apiIndex, res.data?.shield || res.shield)
    }
    if (res.error || res.data?.error || res.data?.success === false || !Array.isArray(res.data?.servers)) {
      merged.errors.push({
        apiIndex: res.apiIndex,
        baseUrl: res.baseUrl,
        error: res.error || 'Failed to load servers',
        status: res.status || 0,
        corsError: Boolean(res.corsError),
        needsTurnstile: Boolean(res.needsTurnstile)
      })
      continue
    }

    const data = res.data
    merged.shields.set(res.apiIndex, data.shield)
    listConfig.set(res.apiIndex, data.sysConfig || {})
    const ids = []
    const rawServers = Array.isArray(data.servers) ? data.servers : []
    for (const srv of rawServers) {
      if (!srv?.id) continue
      ids.push(String(srv.id))
      merged.servers.push({
        ...srv,
        _adminHydrated: false,
        created_timestamp: normalizeTimestamp(srv.timestamp, 0),
        apiIndex: res.apiIndex,
        source: res.baseUrl,
        _key: buildServerKey(srv.id, res.apiIndex)
      })
    }
    merged.serverIdsByApiIndex.set(res.apiIndex, ids)

    if (Array.isArray(data.latestReportUpdates)) {
      for (const upd of data.latestReportUpdates) {
        if (!upd?.serverId || !Array.isArray(upd.samples)) continue
        merged.latestReportUpdates.push({ ...upd, apiIndex: res.apiIndex })
      }
    }

    if (data.stats) {
      merged.stats.total += Number(data.stats.total) || 0
      merged.stats.online += Number(data.stats.online) || 0
      merged.stats.offline += Number(data.stats.offline) || 0
      merged.stats.globalSpeedIn += Number(data.stats.globalSpeedIn) || 0
      merged.stats.globalSpeedOut += Number(data.stats.globalSpeedOut) || 0
      merged.stats.globalNetTx += Number(data.stats.globalNetTx) || 0
      merged.stats.globalNetRx += Number(data.stats.globalNetRx) || 0
    }

    if (data.regionStats && typeof data.regionStats === 'object') {
      for (const [code, count] of Object.entries(data.regionStats)) {
        merged.regionStats[code] = (merged.regionStats[code] || 0) + (Number(count) || 0)
      }
    }

    if (data.sysConfig && typeof data.sysConfig === 'object') {
      merged.sysConfig = {
        ...merged.sysConfig,
        show_price: data.sysConfig.show_price ?? merged.sysConfig.show_price,
        show_expire: data.sysConfig.show_expire ?? merged.sysConfig.show_expire,
        show_tf: data.sysConfig.show_tf ?? merged.sysConfig.show_tf,
        show_three_net_details: data.sysConfig.show_three_net_details ?? merged.sysConfig.show_three_net_details,
        custom_ct_name: data.sysConfig.custom_ct_name || merged.sysConfig.custom_ct_name,
        custom_cu_name: data.sysConfig.custom_cu_name || merged.sysConfig.custom_cu_name,
        custom_cm_name: data.sysConfig.custom_cm_name || merged.sysConfig.custom_cm_name,
        custom_bd_name: data.sysConfig.custom_bd_name || merged.sysConfig.custom_bd_name,
        node_1_name: data.sysConfig.node_1_name || merged.sysConfig.node_1_name,
        node_2_name: data.sysConfig.node_2_name || merged.sysConfig.node_2_name,
        node_3_name: data.sysConfig.node_3_name || merged.sysConfig.node_3_name,
        node_4_name: data.sysConfig.node_4_name || merged.sysConfig.node_4_name,
        latency_window: data.sysConfig.latency_window || merged.sysConfig.latency_window
      }
    }
  }

  return merged
}

/**
 * 3. GET /api/server?id=<id> — standalone detail page only.
 */
export const fetchServerDetail = async (id, apiIndex = 0) => {
  const result = await http.getByIndex(`/api/server?id=${encodeURIComponent(id)}`, apiIndex, {
    includeAuth: true,
    autoRedirect: true
  })
  if (result.error || result.data?.error || result.data?.success === false || String(result.data?.id) !== String(id)) {
    const err = new Error(result.error || 'Server not found')
    err.status = result.status
    err.shield = result.data?.shield || result.shield
    err.needsTurnstile = Boolean(result.needsTurnstile)
    throw err
  }
  return {
    ...result.data,
    sysConfig: displayConfig(apiIndex, result.data.sysConfig),
    created_timestamp: normalizeTimestamp(result.data.timestamp, 0),
    apiIndex,
    source: result.baseUrl,
    _key: buildServerKey(result.data.id || id, apiIndex)
  }
}

/**
 * 4. GET /api/history/all?id=<id>&hours=<hours>
 * Shared deduplicated history fetch: LoadCharts & PingLossChart receive the exact same rows
 * from ONE network request per (apiIndex, id, hours).
 */
export const fetchHistoryAll = async (id, hours = DEFAULT_HISTORY_HOURS, apiIndex = 0, { force = false } = {}) => {
  const safeHours = normalizeAllowedHours(hours)
  const generation = historyGeneration
  const epoch = shieldEpoch(apiIndex)
  const key = () => `${generation}:${apiIndex}:${shieldEpoch(apiIndex)}:${id}:${safeHours}`
  const cacheKey = key()
  const now = Date.now()

  if (!force) {
    const cached = historyCache.get(cacheKey)
    if (cached && (cached.degraded || (now - cached.at) < HISTORY_CACHE_TTL_MS)) {
      return cached
    }
    if (historyInFlight.has(cacheKey)) {
      return historyInFlight.get(cacheKey)
    }
  }

  const promise = (async () => {
    const result = await http.getByIndex(
      `/api/history/all?id=${encodeURIComponent(id)}&hours=${safeHours}`,
      apiIndex,
      { includeAuth: true, autoRedirect: false }
    )
    if (result.error) {
      const err = new Error(result.message || result.error)
      err.status = result.status
      err.code = result.code
      err.needsTurnstile = Boolean(result.needsTurnstile)
      throw err
    }
    const body = result.data
    const rows = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : []
    const degraded = body?.shieldDegraded === true && rows.length === 0
    const entry = { rows, degraded, at: Date.now() }
    if (generation === historyGeneration && epoch === shieldEpoch(apiIndex)) {
      if (body?.shield?.active === true && !shields.has(apiIndex)) observeShield(apiIndex, body.shield)
      historyCache.set(key(), entry)
    }
    if (historyCache.size > 30) {
      const oldestKey = historyCache.keys().next().value
      if (oldestKey !== undefined) historyCache.delete(oldestKey)
    }
    return entry
  })().finally(() => {
    historyInFlight.delete(cacheKey)
  })

  historyInFlight.set(cacheKey, promise)
  return promise
}

export const clearHistoryCache = () => {
  historyGeneration++
  historyCache.clear()
}

/**
 * 5. WSS /api/ws — realtime push client with:
 * - subscribe=all (scoped to per-apiBase IDs) OR subscribe=<id>
 * - same-origin Cookie cfsm_auth, cross-origin ?token=<jwt>
 * - exponential backoff with cap and max attempts
 * - frontend_ws_timeout_minutes enforcement (no silent reconnect if user declines)
 */
export const createLiveSocket = (subscribe, handlers = {}, apiIndex = 0, serverIds = []) => {
  const { onBatchSample, onStatus, onTimeout } = handlers
  const timeoutMinutes = normalizeLiveSocketTimeoutMinutes(handlers.timeoutMinutes)
  const maxConnectionDurationMs = timeoutMinutes * 60 * 1000
  const scope = String(subscribe || 'all')

  let ws = null
  let manualClose = false
  let timedOut = false
  let reconnectTimer = null
  let lifetimeTimer = null
  let reconnectAttempts = 0
  let reconnectDelay = TIME.RECONNECT_INITIAL_DELAY_MS
  let connected = false

  const getJwtToken = () => {
    try {
      return localStorage.getItem(STORAGE.JWT_TOKEN) || ''
    } catch {
      return ''
    }
  }

  const isSameHost = (url) => {
    if (typeof window === 'undefined' || !window.location) return false
    return url.host === window.location.host
  }

  const setStatus = (isConnected, reason = '') => {
    connected = isConnected
    if (typeof onStatus === 'function') {
      onStatus({ connected: isConnected, reason, apiIndex, attempts: reconnectAttempts })
    }
  }

  const clearTimers = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    if (lifetimeTimer) {
      clearTimeout(lifetimeTimer)
      lifetimeTimer = null
    }
  }

  const scheduleReconnect = (verify = false) => {
    if (manualClose || timedOut || reconnectTimer) return
    if (reconnectAttempts >= TIME.MAX_RECONNECT_ATTEMPTS) {
      setStatus(false, 'max_retries')
      return
    }
    const delay = reconnectDelay
    reconnectAttempts += 1
    reconnectDelay = Math.min(reconnectDelay * 2, TIME.RECONNECT_MAX_DELAY_MS)
    setStatus(false, 'reconnecting')
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null
      if (verify && handlers.probe && !await handlers.probe()) {
        scheduleReconnect(true)
        return
      }
      connect()
    }, delay)
  }

  const connect = () => {
    if (manualClose || timedOut) return
    let socket = null
    try {
      const url = new URL(`${getWsBaseByIndex(apiIndex)}/api/ws`)
      url.searchParams.set('subscribe', scope)
      const token = getJwtToken()
      // Same-origin uses cfsm_auth Cookie; cross-origin uses token=<jwt>
      if (token && !isSameHost(url)) {
        url.searchParams.set('token', token)
      }
      socket = new WebSocket(url.toString())
      ws = socket
    } catch {
      setStatus(false, 'unsupported')
      return
    }

    socket.addEventListener('open', () => {
      if (socket !== ws || manualClose || timedOut) {
        try { socket.close() } catch {}
        return
      }
      reconnectAttempts = 0
      reconnectDelay = TIME.RECONNECT_INITIAL_DELAY_MS

      if (scope === 'all') {
        try {
          socket.send(JSON.stringify({
            type: 'subscribe',
            scope: 'all',
            ids: Array.isArray(serverIds) ? serverIds : []
          }))
        } catch {}
      }

      setStatus(true, 'connected')

      if (lifetimeTimer) {
        clearTimeout(lifetimeTimer)
        lifetimeTimer = null
      }
      if (maxConnectionDurationMs > 0) {
        lifetimeTimer = setTimeout(() => {
          if (socket !== ws) return
          lifetimeTimer = null
          timedOut = true
          manualClose = true
          try { socket.close(1000, 'connection lifetime exceeded') } catch {}
          setStatus(false, 'timeout')
          if (typeof onTimeout === 'function') {
            onTimeout({ durationMs: maxConnectionDurationMs, apiIndex })
          }
        }, maxConnectionDurationMs)
      }
    })

    socket.addEventListener('message', (event) => {
      if (socket !== ws) return
      let msg = null
      try {
        msg = typeof event.data === 'string' ? JSON.parse(event.data) : null
      } catch {
        return
      }
      if (msg?.type === 'shield_mode' && msg.active === true) {
        handlers.onShield?.(msg)
        return
      }
      if (!msg || msg.type !== 'batchUpdate' || !Array.isArray(msg.updates)) return

      for (const update of msg.updates) {
        if (!update?.serverId || !Array.isArray(update.samples)) continue
        for (const sample of update.samples) {
          const metrics = extractSampleMetrics(sample)
          if (!metrics) continue
          const ts = normalizeTimestamp(sample.ts ?? sample.timestamp ?? metrics.last_updated ?? msg.ts, Date.now())
          if (typeof onBatchSample === 'function') {
            onBatchSample({
              apiIndex,
              serverId: String(update.serverId),
              ts,
              metrics
            })
          }
        }
      }
    })

    socket.addEventListener('close', (event) => {
      if (socket !== ws) return
      ws = null
      if (lifetimeTimer) {
        clearTimeout(lifetimeTimer)
        lifetimeTimer = null
      }
      if (!manualClose && !timedOut) {
        if (event.code === 4002) {
          timedOut = true
          setStatus(false, 'timeout')
          onTimeout?.({ durationMs: maxConnectionDurationMs, apiIndex })
          return
        }
        if (event.code === 4008 || event.code === 503) {
          handlers.onShield?.({ active: true, mode: 'auto' })
          return
        }
        setStatus(false, event.reason || 'disconnected')
        scheduleReconnect(event.code === 1006)
      }
    })

    socket.addEventListener('error', () => {
      if (socket !== ws) return
      try { socket.close() } catch {}
    })
  }

  connect()

  return {
    updateIds(ids) {
      if (scope !== 'all') return
      serverIds = ids
      if (connected && ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'subscribe', scope, ids }))
      }
    },
    close() {
      manualClose = true
      clearTimers()
      if (ws) {
        try { ws.close() } catch {}
        ws = null
      }
      setStatus(false, 'closed')
    },
    reconnect() {
      manualClose = false
      timedOut = false
      reconnectAttempts = 0
      reconnectDelay = TIME.RECONNECT_INITIAL_DELAY_MS
      clearTimers()
      if (ws) {
        try { ws.close() } catch {}
        ws = null
      }
      connect()
    },
    get isConnected() {
      return connected
    },
    get isTimedOut() {
      return timedOut
    }
  }
}

export const getConfiguredApiBaseCount = () => getApiBases().length
