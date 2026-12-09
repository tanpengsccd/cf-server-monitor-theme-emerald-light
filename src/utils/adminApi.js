import { getApiBaseByIndex } from './config.js'
import { STORAGE } from './constants.js'
import { http } from './http.js'

export const APPEARANCE_FIELDS = [
  'site_title',
  'custom_bg',
  'custom_bg_mobile',
  'favicon',
  'custom_head',
  'custom_script',
  'csp_static',
  'csp_api',
  'csp_frame_ancestors',
  'csp_admin_frame_ancestors',
  'display_mode',
  'preferred_theme',
  'default_language',
  'admin_theme',
  'theme_options'
]

export const BILLING_CYCLES = [
  { value: 'monthly', labelZh: '月付', labelEn: 'Monthly' },
  { value: 'quarterly', labelZh: '季付', labelEn: 'Quarterly' },
  { value: 'semi_annual', labelZh: '半年付', labelEn: 'Semi-Annual' },
  { value: 'yearly', labelZh: '年付', labelEn: 'Yearly' },
  { value: 'two_years', labelZh: '两年付', labelEn: '2 Years' },
  { value: 'three_years', labelZh: '三年付', labelEn: '3 Years' },
  { value: 'five_years', labelZh: '五年付', labelEn: '5 Years' },
  { value: 'permanent', labelZh: '永久', labelEn: 'Lifetime' },
  { value: 'free', labelZh: '免费', labelEn: 'Free' }
]

export const CURRENCY_OPTIONS = [
  { symbol: '$', nameZh: '美元 (USD)', nameEn: 'USD' },
  { symbol: '¥', nameZh: '人民币 (CNY)', nameEn: 'CNY' },
  { symbol: '€', nameZh: '欧元 (EUR)', nameEn: 'EUR' },
  { symbol: '£', nameZh: '英镑 (GBP)', nameEn: 'GBP' },
  { symbol: 'HK$', nameZh: '港币 (HKD)', nameEn: 'HKD' },
  { symbol: 'NT$', nameZh: '新台币 (TWD)', nameEn: 'TWD' },
  { symbol: 'JPY¥', nameZh: '日元 (JPY)', nameEn: 'JPY' },
  { symbol: 'SGD$', nameZh: '新币 (SGD)', nameEn: 'SGD' }
]

export const PING_NODE_FIELDS = [
  'custom_ct',
  'custom_cu',
  'custom_cm',
  'custom_bd',
  'node_1',
  'node_2',
  'node_3',
  'node_4'
]

export const GH_PROXY_OPTIONS = [
  { value: '', labelZh: '直连 GitHub', labelEn: 'Direct GitHub' },
  { value: 'https://ghfast.top/', labelZh: 'https://ghfast.top/', labelEn: 'https://ghfast.top/' },
  { value: 'https://gh-proxy.com/', labelZh: 'https://gh-proxy.com/', labelEn: 'https://gh-proxy.com/' }
]

export const DDNS_TTL_OPTIONS = [
  { value: 1, label: 'Auto' },
  { value: 60, label: '1m' },
  { value: 300, label: '5m' },
  { value: 600, label: '10m' },
  { value: 3600, label: '1h' }
]

export const isValidFqdn = (raw) => {
  const cleaned = String(raw || '').trim().toLowerCase().replace(/\.$/, '')
  if (!cleaned || cleaned.length > 253 || !cleaned.includes('.')) return false
  const labels = cleaned.split('.')
  return labels.every(l => l && l.length <= 63 && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))
}

export const parseDdnsDomains = (raw) => {
  if (Array.isArray(raw)) {
    const out = []
    const seen = new Set()
    for (const item of raw) {
      for (const d of parseDdnsDomains(item)) {
        if (!seen.has(d)) {
          seen.add(d)
          out.push(d)
        }
      }
    }
    return out
  }
  const text = String(raw || '').trim()
  if (!text) return []
  const out = []
  const seen = new Set()
  for (const part of text.split(/[,;\n\r\t ]+/)) {
    const clean = part.trim().toLowerCase().replace(/\.$/, '')
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      out.push(clean)
    }
  }
  return out
}

export const ddnsRecordTypesToFlags = (recordTypes) => {
  const s = String(recordTypes || 'both').trim().toUpperCase()
  if (s === 'A') return { a: true, aaaa: false }
  if (s === 'AAAA') return { a: false, aaaa: true }
  return { a: true, aaaa: true }
}

export const ddnsFlagsToRecordTypes = ({ a = true, aaaa = true } = {}) => {
  if (a && aaaa) return 'both'
  if (a) return 'A'
  if (aaaa) return 'AAAA'
  return ''
}

export const buildCloudflareTokenTemplateUrl = ({ accountId = '', name = 'CFSM' } = {}) => {
  const permissions = [
    { key: 'zone', type: 'read' },
    { key: 'dns', type: 'edit' },
    { key: 'account_analytics', type: 'read' },
    { key: 'challenge_widgets', type: 'edit' }
  ]
  const cleanAcct = String(accountId || '').trim()
  const acctParam = /^[a-f0-9]{32}$/i.test(cleanAcct) ? cleanAcct : '*'
  const params = new URLSearchParams({
    permissionGroupKeys: JSON.stringify(permissions),
    accountId: acctParam,
    zoneId: 'all',
    name: String(name || 'CFSM')
  })
  return `https://dash.cloudflare.com/profile/api-tokens?${params.toString()}`
}

export const buildCloudflareTurnstileDashboardUrl = (accountId = '') => {
  const cleanAcct = String(accountId || '').trim()
  if (/^[a-f0-9]{32}$/i.test(cleanAcct)) {
    return `https://dash.cloudflare.com/${cleanAcct}/turnstile`
  }
  return 'https://dash.cloudflare.com/?to=/:account/turnstile'
}

const VALID_ADMIN_TABS = new Set(['servers', 'settings', 'apiMcp', 'database', 'themeStore'])
const VALID_SETTINGS_SECTIONS = new Set(['display', 'notifications', 'cloudflare', 'security', 'ping'])

export const buildAdminRouteQuery = (currentQuery = {}, { tab = 'servers', section = 'display', apiIndex = 0 } = {}) => {
  const next = {}
  for (const [key, value] of Object.entries(currentQuery || {})) {
    if (key === 'tab' || key === 'section' || key === 'apiIndex' || key === 'edit') continue
    if (value !== undefined && value !== null && value !== '') {
      next[key] = value
    }
  }

  const safeTab = VALID_ADMIN_TABS.has(tab) ? tab : 'servers'
  next.tab = safeTab

  if (safeTab === 'settings') {
    next.section = VALID_SETTINGS_SECTIONS.has(section) ? section : 'display'
  } else if (safeTab === 'servers' && currentQuery?.edit) {
    next.edit = currentQuery.edit
  }

  const normalizedApiIndex = Number(apiIndex)
  if (Number.isInteger(normalizedApiIndex) && normalizedApiIndex > 0) {
    next.apiIndex = String(normalizedApiIndex)
  } else if (currentQuery?.apiIndex !== undefined && currentQuery.apiIndex !== '' && normalizedApiIndex === 0) {
    next.apiIndex = '0'
  }

  return next
}

export const areAdminRouteQueriesEqual = (a = {}, b = {}) => {
  const keysA = Object.keys(a || {}).filter(k => a[k] !== undefined && a[k] !== null && a[k] !== '')
  const keysB = Object.keys(b || {}).filter(k => b[k] !== undefined && b[k] !== null && b[k] !== '')
  if (keysA.length !== keysB.length) return false
  return keysA.every(k => String(a[k]) === String(b[k]))
}

export const copyTextToClipboard = async (text) => {
  const str = String(text ?? '')
  if (!str) return false
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(str)
      return true
    }
  } catch {
    // fallback below
  }
  try {
    const el = document.createElement('textarea')
    el.value = str
    el.style.position = 'fixed'
    el.style.opacity = '0'
    document.body.appendChild(el)
    el.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(el)
    return ok
  } catch {
    return false
  }
}

export const normalizeGithubTreeUrl = (value) => {
  const raw = String(value || '').trim()
  if (!raw) return ''
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.hostname !== 'github.com') return ''
    if (url.username || url.password || url.search || url.hash) return ''
    const parts = url.pathname.split('/').filter(Boolean)
    const ref = parts[3]
    if (
      parts.length < 4 ||
      parts[2] !== 'tree' ||
      !/^[A-Za-z0-9._-]+$/.test(parts[0]) ||
      !/^[A-Za-z0-9._-]+$/.test(parts[1]) ||
      !/^[A-Za-z0-9._-]+$/.test(ref) ||
      parts.some(p => p === '.' || p === '..' || /[%\\]/.test(p))
    ) {
      return ''
    }
    return `https://github.com/${parts.join('/')}`
  } catch {
    return ''
  }
}

export const adminPost = (payload, apiIndex = 0, options = {}) => {
  return http.postByIndex('/admin/api', payload, apiIndex, {
    includeAuth: true,
    includeTurnstile: false,
    includeTurnstileVerified: true,
    autoRedirect: false,
    ...options
  })
}

export const adminLogin = async ({ username, password, turnstile_token = '' }, apiIndex = 0) => {
  const res = await http.postByIndex('/admin/api', {
    action: 'login',
    username,
    password
  }, apiIndex, {
    includeAuth: false,
    includeTurnstile: false,
    includeTurnstileVerified: true,
    autoRedirect: false,
    triggerTurnstileHandler: false,
    extraHeaders: turnstile_token ? { 'X-Turnstile-Token': turnstile_token } : null
  })
  if (!res.error && res.data?.token) {
    try {
      localStorage.setItem(STORAGE.JWT_TOKEN, res.data.token)
    } catch {}
  }
  return res
}

export const adminLogout = async (apiIndex = 0) => {
  try {
    await adminPost({ action: 'logout' }, apiIndex)
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(STORAGE.JWT_TOKEN)
  } catch {}
}

export const adminUploadImage = async (file, type = 'bg', apiIndex = 0) => {
  const base = getApiBaseByIndex(apiIndex)
  const formData = new FormData()
  formData.append('file', file)
  formData.append('type', type)
  const headers = {}
  try {
    const token = localStorage.getItem(STORAGE.JWT_TOKEN)
    if (token) headers.Authorization = `Bearer ${token}`
  } catch {}
  const res = await fetch(`${base}/api/upload`, {
    method: 'POST',
    headers,
    body: formData,
    credentials: 'include'
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) return { error: data?.error || data?.message || `HTTP ${res.status}`, status: res.status }
  return { data, status: res.status }
}

export const adminDbAction = async (path, apiIndex = 0) => {
  return http.postByIndex(path, {}, apiIndex, {
    includeAuth: true,
    includeTurnstile: false,
    includeTurnstileVerified: true,
    autoRedirect: false
  })
}

export const fetchThemeStoreCatalog = async (apiIndex = 0) => {
  const res = await http.getByIndex('/theme', apiIndex, {
    includeAuth: true,
    includeTurnstile: false,
    autoRedirect: false
  })
  if (!res.error && res.data) {
    return Array.isArray(res.data.themes) ? res.data.themes : []
  }
  const fallback = await fetch('https://raw.githubusercontent.com/huilang-me/CFSM-Theme-Store/refs/heads/main/themes.json', {
    cache: 'no-cache'
  })
  if (!fallback.ok) throw new Error(`HTTP ${fallback.status}`)
  const json = await fallback.json()
  return Array.isArray(json?.themes) ? json.themes : []
}

export const parseBackupJson = (rawText) => {
  const parsed = JSON.parse(rawText)
  if (Array.isArray(parsed)) {
    return { servers: parsed, settings: null }
  }
  if (parsed && typeof parsed === 'object') {
    return {
      servers: Array.isArray(parsed.servers) ? parsed.servers : [],
      settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : null
    }
  }
  return { servers: [], settings: null }
}
