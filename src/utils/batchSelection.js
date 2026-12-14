// Validate the entire selection before translating composite keys into API IDs.
export function batchTargets(servers, keys, site) {
  const valid = new Map()
  for (const server of servers) {
    if (!server._adminHydrated || server.apiIndex !== site || !server.id) continue
    const key = `${site}:${server.id}`
    if (server._key !== key || valid.has(key)) return []
    valid.set(key, server)
  }
  if (new Set(keys).size !== keys.length || keys.some(key => !valid.has(key))) return []
  return keys.map(key => valid.get(key))
}
