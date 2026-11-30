import { PING } from './constants.js'

export const PROBE_DEFS = Object.freeze([
  { key: 'ct', pingField: 'ping_ct', lossField: 'loss_ct', configNameKey: 'custom_ct_name', fallback: 'CT', color: '#10b981' },
  { key: 'cu', pingField: 'ping_cu', lossField: 'loss_cu', configNameKey: 'custom_cu_name', fallback: 'CU', color: '#3b82f6' },
  { key: 'cm', pingField: 'ping_cm', lossField: 'loss_cm', configNameKey: 'custom_cm_name', fallback: 'CM', color: '#8b5cf6' },
  { key: 'bd', pingField: 'ping_bd', lossField: 'loss_bd', configNameKey: 'custom_bd_name', fallback: 'BGP', color: '#f59e0b' },
  { key: 'node_1', pingField: 'ping_node_1', lossField: 'loss_node_1', configNameKey: 'node_1_name', fallback: 'Node 1', color: '#ec4899' },
  { key: 'node_2', pingField: 'ping_node_2', lossField: 'loss_node_2', configNameKey: 'node_2_name', fallback: 'Node 2', color: '#06b6d4' },
  { key: 'node_3', pingField: 'ping_node_3', lossField: 'loss_node_3', configNameKey: 'node_3_name', fallback: 'Node 3', color: '#84cc16' },
  { key: 'node_4', pingField: 'ping_node_4', lossField: 'loss_node_4', configNameKey: 'node_4_name', fallback: 'Node 4', color: '#f97316' }
])

export const THREE_NET_KEYS = Object.freeze(['ct', 'cu', 'cm', 'bd'])

/**
 * Strictly normalize ping/loss tri-state per theme-ai-prompt.md Section 4:
 * - `false` / `'false'` / `undefined` => { state: 'disabled' } (do NOT render or plot as 0)
 * - `null` => { state: 'timeout' } (render "Timeout/超时" and KEEP visible in legend)
 * - finite number (including `0`, e.g., 0% loss or 0ms) => { state: 'ok', value }
 */
export function normalizeProbeValue(raw) {
  if (raw === false || raw === 'false' || raw === undefined) {
    return { state: 'disabled', value: null }
  }
  if (raw === null) {
    return { state: 'timeout', value: null }
  }
  if (raw === '') {
    return { state: 'disabled', value: null }
  }
  const num = Number(raw)
  if (!Number.isFinite(num)) {
    return { state: 'disabled', value: null }
  }
  return { state: 'ok', value: num }
}

export function resolveProbeLabel(def, nameConfig = {}) {
  const custom = nameConfig?.[def.configNameKey]
  if (custom && String(custom).trim()) {
    return String(custom).trim()
  }
  return def.fallback
}

/**
 * Extract active probe summaries from a server object (filtering out `false`/disabled probes
 * while preserving `null`/timeout probes and `0` values).
 */
export function extractActiveProbes(server, nameConfig = {}, { onlyThreeNet = false } = {}) {
  if (!server) return []
  const defs = onlyThreeNet ? PROBE_DEFS.slice(0, 4) : PROBE_DEFS
  const result = []

  for (const def of defs) {
    const ping = normalizeProbeValue(server[def.pingField])
    const loss = normalizeProbeValue(server[def.lossField])
    if (ping.state === 'disabled' && loss.state === 'disabled') {
      continue
    }
    result.push({
      key: def.key,
      label: resolveProbeLabel(def, nameConfig),
      color: def.color,
      ping,
      loss
    })
  }
  return result
}

/**
 * Latency text color ladder:
 * - Timeout ONLY -> Red (rose)
 * - <= 50ms      -> Emerald green
 * - 51-100ms     -> Lime (green -> yellow-green transition)
 * - 101-160ms    -> Yellow / Gold (yellow-green -> orange transition)
 * - > 160ms      -> Orange (never red for reachable latency)
 */
export function getLatencyToneClass(pingNorm) {
  if (!pingNorm || pingNorm.state === 'disabled') return 'text-muted-foreground'
  if (pingNorm.state === 'timeout') return 'text-rose-600 dark:text-rose-400'
  if (pingNorm.value <= PING.EXCELLENT_THRESHOLD) return 'text-emerald-600 dark:text-emerald-400'
  if (pingNorm.value <= PING.GOOD_THRESHOLD) return 'text-lime-600 dark:text-lime-400'
  if (pingNorm.value <= PING.MODERATE_THRESHOLD) return 'text-yellow-600 dark:text-yellow-300'
  return 'text-orange-600 dark:text-orange-400'
}

export function getLatencyBarClass(pingNorm) {
  if (!pingNorm || pingNorm.state === 'disabled') return 'bg-muted/60'
  if (pingNorm.state === 'timeout') return 'bg-rose-500'
  if (pingNorm.value <= PING.EXCELLENT_THRESHOLD) return 'bg-emerald-500'
  if (pingNorm.value <= PING.GOOD_THRESHOLD) return 'bg-lime-500'
  if (pingNorm.value <= PING.MODERATE_THRESHOLD) return 'bg-yellow-400'
  return 'bg-orange-500'
}

export function getLossBarClass(lossNorm) {
  if (!lossNorm || lossNorm.state === 'disabled') return 'bg-muted/60'
  if (lossNorm.state === 'timeout') return 'bg-rose-500'
  if (lossNorm.value <= 0) return 'bg-emerald-500'
  if (lossNorm.value <= 2) return 'bg-lime-500'
  if (lossNorm.value <= 5) return 'bg-yellow-400'
  return 'bg-orange-500'
}

/**
 * Inspect history rows returned by `/api/history/all` and determine which probes are active
 * (including probes whose rows only contain `null` timeouts, so they are NOT hidden from chart legends).
 */
export function extractHistoryProbeSeries(rows, nameConfig = {}) {
  const safeRows = Array.isArray(rows) ? rows : []
  const active = []

  for (const def of PROBE_DEFS) {
    let seenPing = false
    let seenLoss = false
    const pingPoints = []
    const lossPoints = []

    for (const row of safeRows) {
      const p = normalizeProbeValue(row?.[def.pingField])
      const l = normalizeProbeValue(row?.[def.lossField])
      if (p.state !== 'disabled') seenPing = true
      if (l.state !== 'disabled') seenLoss = true
      pingPoints.push(p.state === 'ok' ? p.value : null)
      lossPoints.push(l.state === 'ok' ? l.value : null)
    }

    if (seenPing || seenLoss) {
      const validPings = pingPoints.filter(v => v !== null)
      const validLosses = lossPoints.filter(v => v !== null)
      const timeoutCount = safeRows.reduce((acc, row) => {
        return acc + (normalizeProbeValue(row?.[def.pingField]).state === 'timeout' ? 1 : 0)
      }, 0)

      active.push({
        key: def.key,
        label: resolveProbeLabel(def, nameConfig),
        color: def.color,
        hasPing: seenPing,
        hasLoss: seenLoss,
        pingPoints,
        lossPoints,
        avgPing: validPings.length ? validPings.reduce((a, b) => a + b, 0) / validPings.length : null,
        avgLoss: validLosses.length ? validLosses.reduce((a, b) => a + b, 0) / validLosses.length : null,
        timeoutCount
      })
    }
  }

  return active
}
