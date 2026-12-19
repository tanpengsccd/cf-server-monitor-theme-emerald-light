// Defaults and validation follow the Worker's shared agentReport/securitySettings contract.
export const tokenMask = '***configured***'
export const securityDefaults = {
  agent_report_host: '',
  agent_report_path: '',
  agent_report_host_only: false,
  agent_report_host_block_web: true,
  agent_allow_legacy_update: true,
  agent_ws_require_handshake_auth: false,
  cf_waf_reuse_cf_token: true,
  cf_waf_token: '',
  cf_waf_zone_id: '',
  cf_waf_panel_hosts: '',
  cf_waf_rate_limit_enabled: true,
  cf_waf_rate_limit_10s: '60',
  surge_shield_mode: 'auto',
  surge_shield_req_10s: '120',
  surge_shield_ws_concurrent: '30',
  surge_shield_ws_connect_10s: '25',
  surge_shield_cooldown_sec: '300',
  surge_shield_snapshot_ttl_sec: '45'
}

export const ranges = {
  cf_waf_rate_limit_10s: [10, 300],
  surge_shield_req_10s: [20, 5000],
  surge_shield_ws_concurrent: [5, 500],
  surge_shield_ws_connect_10s: [5, 500],
  surge_shield_cooldown_sec: [30, 3600],
  surge_shield_snapshot_ttl_sec: [10, 300]
}

export function securityForm(settings) {
  return Object.fromEntries(Object.entries(securityDefaults).map(([key, fallback]) => {
    const value = settings[key] ?? fallback
    if (key === 'cf_waf_token' && value) return [key, tokenMask]
    return [key, typeof fallback === 'boolean' ? String(value) === 'true' : String(value)]
  }))
}

export function generateReportPath() {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return '/u/' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_')
}

const reserved = /^\/(?:install|(?:admin|api|assets|static|files|mikus|flags|os-icons|oauth|mcp|\.well-known|cdn-cgi|theme|__do|favicon\.ico|updateDatabase|clearHistory)(?:\/|$))/i

function hostname(input, report) {
  const host = input.toLowerCase()
  const labels = host.split('.')
  if (host.length > 253 || labels.length < 2 || !(report ? /[a-z]/ : /^[a-z]/).test(labels.at(-1)) ||
    labels.some(part => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) {
    throw new Error('invalidHost')
  }
  return host
}

export function isPanelHost(value) {
  try {
    return Boolean(hostname(value, false))
  } catch {
    return false
  }
}

export function edgeLock(form, hasCfToken, dirty, route = false) {
  const hasEffectiveWafToken = Boolean(form.cf_waf_token.trim() || (form.cf_waf_reuse_cf_token && hasCfToken))
  const hasAgentReportHost = Boolean(form.agent_report_host.trim())
  if (!hasEffectiveWafToken) return form.cf_waf_reuse_cf_token ? 'cloudflare_token' : 'cf_waf_token'
  if (route && !hasAgentReportHost) return 'agent_report_host'
  return dirty ? 'save' : ''
}

export function reportLock(key, form) {
  if (['agent_report_host_only', 'agent_report_host_block_web'].includes(key) && !form.agent_report_host.trim()) return 'agent_report_host'
  if (key === 'agent_allow_legacy_update' && !form.agent_report_path.trim()) return 'agent_report_path'
  return ''
}

function normalize(key, raw, panel) {
  if (!Object.hasOwn(securityDefaults, key)) return raw
  const value = String(raw).trim()
  if (ranges[key]) {
    const [min, max] = ranges[key]
    if (!/^\d+$/.test(value) || +value < min || +value > max) throw new Error(`${key} · ${min}–${max}`)
    return String(+value)
  }
  if (typeof securityDefaults[key] === 'boolean' && !['true', 'false'].includes(value)) throw new Error(key)
  if (key === 'agent_report_host' && value) {
    const match = /^(?:https?:\/\/)?([a-z0-9.-]+)(?::([0-9]{1,5}))?\/?$/i.exec(value)
    if (!match || Number(match[2]) > 65535) throw new Error('invalidHost')
    const host = hostname(match[1], true)
    if (host === panel.toLowerCase().replace(/\.$/, '')) throw new Error('sameHost')
    return host
  }
  if (key === 'agent_report_path' && value) {
    const path = '/' + value.replace(/^\/+/, '')
    if (!/^\/[A-Za-z0-9/_-]{7,127}$/.test(path) || reserved.test(path)) throw new Error('invalidPath')
    return path
  }
  if (key === 'cf_waf_panel_hosts' && value) {
    return [...new Set(value.split(',').map(v => hostname(v.trim().replace(/\.$/, ''), false)))].join(',')
  }
  if (key === 'cf_waf_zone_id' && !/^[a-zA-Z0-9_-]{0,64}$/.test(value)) throw new Error('invalidZone')
  if (key === 'cf_waf_token' && !/^[!-~]{0,256}$/.test(value)) throw new Error('invalidToken')
  if (key === 'surge_shield_mode' && !['auto', 'always_static', 'off'].includes(value)) throw new Error(key)
  return value
}

// Compare against the hydrated form (including UI defaults), never against
// missing server keys. An intentional empty string is a change.
export function changedSettings(before, after, panel) {
  const patch = {}
  for (const [key, raw] of Object.entries(after)) {
    if (raw === undefined || String(raw).trim() === tokenMask) continue
    if (JSON.stringify(before[key]) === JSON.stringify(raw)) continue
    let value
    try {
      value = normalize(key, raw, panel)
    } catch (error) {
      error.field = key
      throw error
    }
    if (typeof value === 'string' && String(before[key]) === value) continue
    patch[key] = value
  }
  if ('agent_report_host' in patch || 'cf_waf_panel_hosts' in patch) {
    const host = patch.agent_report_host ?? before.agent_report_host
    const hosts = patch.cf_waf_panel_hosts ?? before.cf_waf_panel_hosts
    if (host && hosts?.split(',').includes(host)) {
      throw Object.assign(new Error('sameHost'), { field: 'agent_report_host' in patch ? 'agent_report_host' : 'cf_waf_panel_hosts' })
    }
  }
  return patch
}

export function diffRules(diff) {
  const before = new Map((diff?.before || []).map(rule => [rule.ref, rule]))
  const after = new Map((diff?.after || []).map(rule => [rule.ref, rule]))
  return [...new Set([...before.keys(), ...after.keys()])].map(ref => ({
    ref, before: before.get(ref), after: after.get(ref)
  }))
}
