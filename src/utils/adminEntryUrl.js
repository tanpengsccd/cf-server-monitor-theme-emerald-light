/**
 * Gen-2 entry normalization:
 * When loaded at /admin (via Worker serving admin.html), normalize empty/root/admin hashes
 * to /admin#/admin while preserving query params (?edit=<id>&apiIndex=<n>&tab=<tab>)
 * AND preserving explicit non-root SPA hash routes such as #/server/:id on reload/deep-link.
 */
export function resolveNormalizedAdminEntryTarget(pathname = '', search = '', hash = '') {
  if (pathname !== '/admin' && !pathname.startsWith('/admin/')) return null
  const rawHash = String(hash || '')
  const isEmptyOrRootHash =
    rawHash === '' ||
    rawHash === '#' ||
    rawHash === '#/' ||
    /^#\/?\?/.test(rawHash)
  const adminHashMatch = /^#\/?admin(\?.*)?$/.exec(rawHash)

  if (!isEmptyOrRootHash && !adminHashMatch) {
    return null
  }

  const rootQueryMatch = /^#\/?(\?.*)$/.exec(rawHash)
  const suffix = adminHashMatch?.[1] || rootQueryMatch?.[1] || search || ''
  const target = `/admin#/admin${suffix}`
  return target !== `${pathname}${search}${rawHash}` ? target : null
}
