const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

export function formatBytes(bytesRaw, decimals = null) {
  const value = Number(bytesRaw)
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const k = 1024
  const idx = Math.min(UNITS.length - 1, Math.max(0, Math.floor(Math.log(value) / Math.log(k))))
  const scaled = value / (k ** idx)
  const fixed = decimals !== null ? decimals : (idx <= 1 ? 0 : idx >= 4 ? 2 : 1)
  return `${Number(scaled.toFixed(fixed))} ${UNITS[idx]}`
}

export function formatBytesCompact(bytesRaw) {
  const value = Number(bytesRaw)
  if (!Number.isFinite(value) || value <= 0) return '0B'
  const k = 1024
  const shortUnits = ['B', 'K', 'M', 'G', 'T', 'P']
  const idx = Math.min(shortUnits.length - 1, Math.max(0, Math.floor(Math.log(value) / Math.log(k))))
  const scaled = value / (k ** idx)
  const fixed = idx <= 1 ? 0 : (scaled >= 100 ? 0 : idx >= 4 ? 2 : 1)
  return `${Number(scaled.toFixed(fixed))}${shortUnits[idx]}`
}

export function formatBytesSplit(bytesRaw) {
  const value = Number(bytesRaw)
  if (!Number.isFinite(value) || value <= 0) return { value: '0', unit: 'B' }
  const k = 1024
  const idx = Math.min(UNITS.length - 1, Math.max(0, Math.floor(Math.log(value) / Math.log(k))))
  const scaled = value / (k ** idx)
  const fixed = idx <= 1 ? 0 : idx >= 4 ? 2 : 1
  return { value: String(Number(scaled.toFixed(fixed))), unit: UNITS[idx] }
}

export function formatSpeed(bytesPerSecRaw) {
  return `${formatBytes(bytesPerSecRaw)}/s`
}

export function formatSpeedCompact(bytesPerSecRaw) {
  return `${formatBytesCompact(bytesPerSecRaw)}/s`
}

export function formatMb(mbRaw) {
  const mb = Number(mbRaw)
  if (!Number.isFinite(mb) || mb <= 0) return '0 MB'
  return formatBytes(mb * 1024 * 1024)
}

export function formatMbCompact(mbRaw) {
  const mb = Number(mbRaw)
  if (!Number.isFinite(mb) || mb <= 0) return '0M'
  return formatBytesCompact(mb * 1024 * 1024)
}

export function formatPercent(value, digits = 1) {
  const num = Number(value)
  if (!Number.isFinite(num)) return '0.0%'
  return `${Math.max(0, Math.min(100, num)).toFixed(digits)}%`
}

export function parseLoadAvg(loadAvgStr) {
  const parts = String(loadAvgStr || '').trim().split(/\s+/).map(Number)
  return {
    load1: Number.isFinite(parts[0]) ? parts[0] : 0,
    load5: Number.isFinite(parts[1]) ? parts[1] : 0,
    load15: Number.isFinite(parts[2]) ? parts[2] : 0
  }
}

export function parseGpuInfo(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) {
    return raw.filter(item => item && typeof item === 'object')
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    try {
      const parsed = JSON.parse(trimmed)
      if (Array.isArray(parsed)) return parsed.filter(item => item && typeof item === 'object')
    } catch {
      return [{ id: '0', name: trimmed, info: null }]
    }
  }
  return []
}

export function hasValidDiskIo(disk) {
  if (!disk || typeof disk !== 'object' || Array.isArray(disk)) return false
  const fields = ['read_bps', 'write_bps', 'read_iops', 'write_iops', 'await_ms', 'util']
  return fields.some((key) => {
    const n = Number(disk[key])
    return Number.isFinite(n) && n > 0
  })
}

export function getUsageTone(percent) {
  const p = Number(percent) || 0
  if (p >= 90) return 'danger'
  if (p >= 75) return 'warning'
  return 'ok'
}
