import { extractPublicIpAddress } from './server.js'
import { normalizeTimestamp } from './time.js'

const PROBE_KEYS = [
  'ping_ct', 'ping_cu', 'ping_cm', 'ping_bd',
  'ping_node_1', 'ping_node_2', 'ping_node_3', 'ping_node_4',
  'loss_ct', 'loss_cu', 'loss_cm', 'loss_bd',
  'loss_node_1', 'loss_node_2', 'loss_node_3', 'loss_node_4'
]

/**
 * Extract metrics payload from a WS batchUpdate sample following theme-ai-prompt.md:
 * `sample.data || sample.payload || sample.metrics`
 */
export function extractSampleMetrics(sample) {
  if (!sample || typeof sample !== 'object') return null
  const metrics = sample.data || sample.payload || sample.metrics
  if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) return null
  return metrics
}

/**
 * Incremental merge of a WebSocket batchUpdate sample into an existing server object.
 *
 * Rules guaranteed:
 * 1. Only known / present incoming fields overwrite the target; omitted fields retain old values
 *    (so high-frequency CPU/RAM/speed ticks never wipe disk, gpu_info, ping/loss, traffic, etc.).
 * 2. `created_timestamp` (original server join timestamp from `servers.timestamp`) is NEVER overwritten
 *    by live metric timestamps.
 * 3. Tri-state probe fields (`false` / `null` / `0` / number) preserve exact values (`null` and `0` are NOT dropped).
 * 4. `disk` object is updated only when explicitly provided and non-empty.
 */
export function mergeServerSample(target, incoming, sampleTs = Date.now()) {
  if (!target || typeof target !== 'object') return target
  if (!incoming || typeof incoming !== 'object') return target

  const next = { ...target }

  // Preserve original join timestamp permanently
  if (next.created_timestamp === undefined && target.timestamp !== undefined) {
    next.created_timestamp = normalizeTimestamp(target.timestamp, 0)
  }

  for (const [key, value] of Object.entries(incoming)) {
    if (value === undefined) continue

    // Never overwrite static join timestamp or backend source metadata from metric ticks
    if (key === 'timestamp' || key === 'created_timestamp' || key === 'id' || key === 'source' || key === 'apiIndex' || key === '_key') {
      continue
    }

    // Preserve probe tri-state: false | null | number
    if (PROBE_KEYS.includes(key)) {
      next[key] = value
      continue
    }

    // Optional disk IO object: only overwrite when incoming carries an object
    if (key === 'disk') {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        next.disk = { ...value }
      }
      continue
    }

    // Optional GPU array or JSON string: only overwrite when non-empty
    if (key === 'gpu_info') {
      if (value !== '' && value !== null) {
        next.gpu_info = value
      }
      continue
    }

    // Preserve existing real IP address if incoming WS sample only carries a '1' reachability flag
    if ((key === 'ip_v4' || key === 'ip_v6') && String(value).trim() === '1' && extractPublicIpAddress(next[key])) {
      continue
    }

    // Standard metric/config fields: keep old value if incoming is null/empty string for totals
    if ((key === 'ram_total' || key === 'disk_total' || key === 'cpu_cores') && (!Number.isFinite(Number(value)) || Number(value) <= 0)) {
      continue
    }

    if (value !== null) {
      next[key] = value
    }
  }

  const effectiveTs = normalizeTimestamp(
    incoming.last_updated ?? incoming.report_timestamp ?? incoming.timestamp ?? sampleTs,
    Date.now()
  )
  next.last_updated = effectiveTs
  next.report_timestamp = effectiveTs

  return next
}

/**
 * Append a live latency point into the server's in-memory `ping` / `loss` window arrays
 * when the sample carries any ct/cu/cm/bd probe metrics (bounded to maxPoints).
 */
export function appendLiveLatencyPoint(server, incoming, sampleTs = Date.now(), maxPoints = 20) {
  if (!server || !incoming || typeof incoming !== 'object') return server

  const hasPing = ['ping_ct', 'ping_cu', 'ping_cm', 'ping_bd'].some(k => Object.prototype.hasOwnProperty.call(incoming, k))
  const hasLoss = ['loss_ct', 'loss_cu', 'loss_cm', 'loss_bd'].some(k => Object.prototype.hasOwnProperty.call(incoming, k))
  if (!hasPing && !hasLoss) return server

  const ts = normalizeTimestamp(incoming.last_updated ?? incoming.timestamp ?? sampleTs, Date.now())
  const next = { ...server }

  if (hasPing && Array.isArray(server.ping)) {
    const point = { ts }
    if (Object.prototype.hasOwnProperty.call(incoming, 'ping_ct')) point.ct = incoming.ping_ct
    if (Object.prototype.hasOwnProperty.call(incoming, 'ping_cu')) point.cu = incoming.ping_cu
    if (Object.prototype.hasOwnProperty.call(incoming, 'ping_cm')) point.cm = incoming.ping_cm
    if (Object.prototype.hasOwnProperty.call(incoming, 'ping_bd')) point.bd = incoming.ping_bd
    const arr = [...server.ping, point]
    next.ping = arr.length > maxPoints ? arr.slice(arr.length - maxPoints) : arr
  }

  if (hasLoss && Array.isArray(server.loss)) {
    const point = { ts }
    if (Object.prototype.hasOwnProperty.call(incoming, 'loss_ct')) point.ct = incoming.loss_ct
    if (Object.prototype.hasOwnProperty.call(incoming, 'loss_cu')) point.cu = incoming.loss_cu
    if (Object.prototype.hasOwnProperty.call(incoming, 'loss_cm')) point.cm = incoming.loss_cm
    if (Object.prototype.hasOwnProperty.call(incoming, 'loss_bd')) point.bd = incoming.loss_bd
    const arr = [...server.loss, point]
    next.loss = arr.length > maxPoints ? arr.slice(arr.length - maxPoints) : arr
  }

  return next
}
