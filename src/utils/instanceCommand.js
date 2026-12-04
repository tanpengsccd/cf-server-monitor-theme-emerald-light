export const INSTANCE_NAME_MAX_LENGTH = 32
const INSTANCE_NAME_ALLOWED = /^[A-Za-z0-9_-]*$/

export function normalizeInstanceName(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, INSTANCE_NAME_MAX_LENGTH)
}

export function hasInvalidInstanceChars(value) {
  const trimmed = String(value ?? '').trim()
  return trimmed.length > INSTANCE_NAME_MAX_LENGTH || !INSTANCE_NAME_ALLOWED.test(trimmed)
}

export function buildInstallInstanceFlag(value) {
  const instance = normalizeInstanceName(value)
  return instance ? `-instance=${instance}` : ''
}

export function buildUninstallScopeFlag({ instance = '', all = false } = {}) {
  if (all) return '--all'
  return buildInstallInstanceFlag(instance)
}
