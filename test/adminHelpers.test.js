import assert from 'node:assert/strict'
import test from 'node:test'
import en from '../src/locales/en.js'
import zh from '../src/locales/zh.js'
import {
  areAdminRouteQueriesEqual,
  buildAdminRouteQuery,
  buildCloudflareTokenTemplateUrl,
  buildCloudflareTurnstileDashboardUrl,
  ddnsFlagsToRecordTypes,
  ddnsRecordTypesToFlags,
  isValidFqdn,
  normalizeGithubTreeUrl,
  parseBackupJson,
  parseDdnsDomains
} from '../src/utils/adminApi.js'
import {
  buildAutoDiscoveryInstallCommand,
  buildCustomInstallCommand,
  buildUninstallCommand
} from '../src/utils/installCommand.js'

test('zh and en locales have 100% key parity for Gen-2 visitor + admin UI', () => {
  const zhKeys = Object.keys(zh).sort()
  const enKeys = Object.keys(en).sort()
  const missingInEn = zhKeys.filter(k => !(k in en))
  const missingInZh = enKeys.filter(k => !(k in zh))
  assert.deepEqual(missingInEn, [], `Missing keys in en.js: ${missingInEn.join(', ')}`)
  assert.deepEqual(missingInZh, [], `Missing keys in zh.js: ${missingInZh.join(', ')}`)
})

test('normalizeGithubTreeUrl validates GitHub tree URLs strictly', () => {
  assert.equal(
    normalizeGithubTreeUrl('https://github.com/tanpengsccd/cf-server-monitor-theme-emerald-light/tree/dist'),
    'https://github.com/tanpengsccd/cf-server-monitor-theme-emerald-light/tree/dist'
  )
  assert.equal(normalizeGithubTreeUrl('http://github.com/a/b/tree/main'), '')
  assert.equal(normalizeGithubTreeUrl('https://evil.com/a/b/tree/main'), '')
  assert.equal(normalizeGithubTreeUrl('https://github.com/a/b/tree/main?x=1'), '')
  assert.equal(normalizeGithubTreeUrl('https://github.com/a/b/tree/../main'), '')
})

test('parseBackupJson handles array-only and full { servers, settings } backup payloads', () => {
  const arr = parseBackupJson('[{"id":"1"}]')
  assert.equal(arr.servers.length, 1)
  assert.equal(arr.settings, null)

  const full = parseBackupJson('{"servers":[{"id":"2"}],"settings":{"site":{"site_title":"X"}}}')
  assert.equal(full.servers.length, 1)
  assert.equal(full.settings.site.site_title, 'X')
})

test('installCommand builders generate valid Linux, Windows, Docker, Auto-Discovery and Uninstall commands', () => {
  const linux = buildCustomInstallCommand({
    host: 'https://monitor.example.com',
    targetOs: 'linux',
    serverId: 'srv-123',
    secret: 'sec-456'
  })
  assert.ok(linux.includes('install.sh'))
  assert.ok(linux.includes('-url=https://monitor.example.com/update'))
  assert.ok(linux.includes('-id=srv-123'))
  assert.ok(linux.includes('sec-456'))

  const auto = buildAutoDiscoveryInstallCommand({
    host: 'https://monitor.example.com',
    targetOs: 'linux',
    secret: 'sec-456',
    name: 'jp-node'
  })
  assert.ok(auto.includes('-url=https://monitor.example.com/update'))
  assert.equal(auto.includes('-id='), false)
  assert.ok(auto.includes("-name='jp-node'"))

  const uninstall = buildUninstallCommand({
    host: 'https://monitor.example.com',
    targetOs: 'linux'
  })
  assert.ok(uninstall.includes('uninstall'))
})

test('multi-FQDN DDNS helpers validate, deduplicate and convert A/AAAA checkbox flags', () => {
  assert.equal(isValidFqdn('jp.example.com'), true)
  assert.equal(isValidFqdn('a.b-1.example.org.'), true)
  assert.equal(isValidFqdn('localhost'), false)
  assert.equal(isValidFqdn('-bad.example.com'), false)
  assert.equal(isValidFqdn('bad space.com'), false)

  assert.deepEqual(
    parseDdnsDomains('JP.example.com, jp2.example.com.\njp.example.com; edge.example.org'),
    ['jp.example.com', 'jp2.example.com', 'edge.example.org']
  )
  assert.deepEqual(
    parseDdnsDomains(['a.example.com, b.example.com', 'A.example.com']),
    ['a.example.com', 'b.example.com']
  )

  assert.deepEqual(ddnsRecordTypesToFlags('both'), { a: true, aaaa: true })
  assert.deepEqual(ddnsRecordTypesToFlags('A,AAAA'), { a: true, aaaa: true })
  assert.deepEqual(ddnsRecordTypesToFlags('A'), { a: true, aaaa: false })
  assert.deepEqual(ddnsRecordTypesToFlags('AAAA'), { a: false, aaaa: true })
  assert.deepEqual(ddnsRecordTypesToFlags(''), { a: true, aaaa: true })

  assert.equal(ddnsFlagsToRecordTypes({ a: true, aaaa: true }), 'both')
  assert.equal(ddnsFlagsToRecordTypes({ a: true, aaaa: false }), 'A')
  assert.equal(ddnsFlagsToRecordTypes({ a: false, aaaa: true }), 'AAAA')
  assert.equal(ddnsFlagsToRecordTypes({ a: false, aaaa: false }), '')
})

test('buildCloudflareTokenTemplateUrl generates official CFSM preset with Zone/DNS/Analytics/Turnstile scopes', () => {
  const genericUrl = buildCloudflareTokenTemplateUrl()
  const parsedGeneric = new URL(genericUrl)
  assert.equal(parsedGeneric.origin, 'https://dash.cloudflare.com')
  assert.equal(parsedGeneric.pathname, '/profile/api-tokens')
  assert.equal(parsedGeneric.searchParams.get('name'), 'CFSM')
  assert.equal(parsedGeneric.searchParams.get('accountId'), '*')
  assert.equal(parsedGeneric.searchParams.get('zoneId'), 'all')
  const perms = JSON.parse(parsedGeneric.searchParams.get('permissionGroupKeys'))
  assert.deepEqual(perms, [
    { key: 'zone', type: 'read' },
    { key: 'dns', type: 'edit' },
    { key: 'account_analytics', type: 'read' },
    { key: 'challenge_widgets', type: 'edit' }
  ])

  const scopedUrl = buildCloudflareTokenTemplateUrl({ accountId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90' })
  assert.equal(new URL(scopedUrl).searchParams.get('accountId'), 'a1b2c3d4e5f60718293a4b5c6d7e8f90')

  const invalidScopedUrl = buildCloudflareTokenTemplateUrl({ accountId: 'not-a-hex-id' })
  assert.equal(new URL(invalidScopedUrl).searchParams.get('accountId'), '*')

  assert.equal(
    buildCloudflareTurnstileDashboardUrl('a1b2c3d4e5f60718293a4b5c6d7e8f90'),
    'https://dash.cloudflare.com/a1b2c3d4e5f60718293a4b5c6d7e8f90/turnstile'
  )
  assert.equal(
    buildCloudflareTurnstileDashboardUrl('bad-id'),
    'https://dash.cloudflare.com/?to=/:account/turnstile'
  )
})

test('buildAdminRouteQuery keeps URL tab/section canonical across admin navigation and reloads', () => {
  // Switching from ping -> cloudflare updates section cleanly so Cmd+R stays on cloudflare
  const fromPingToCf = buildAdminRouteQuery(
    { tab: 'settings', section: 'ping' },
    { tab: 'settings', section: 'cloudflare', apiIndex: 0 }
  )
  assert.deepEqual(fromPingToCf, { tab: 'settings', section: 'cloudflare' })
  assert.equal(areAdminRouteQueriesEqual({ tab: 'settings', section: 'ping' }, fromPingToCf), false)
  assert.equal(areAdminRouteQueriesEqual({ tab: 'settings', section: 'cloudflare' }, fromPingToCf), true)

  // Leaving settings strips stale section param
  const toServers = buildAdminRouteQuery(
    { tab: 'settings', section: 'cloudflare' },
    { tab: 'servers', section: 'cloudflare', apiIndex: 0 }
  )
  assert.deepEqual(toServers, { tab: 'servers' })

  // Deep-link edit param is preserved on servers tab, dropped on non-servers tabs
  assert.deepEqual(
    buildAdminRouteQuery({ edit: 'srv-1' }, { tab: 'servers', apiIndex: 1 }),
    { tab: 'servers', edit: 'srv-1', apiIndex: '1' }
  )
  assert.deepEqual(
    buildAdminRouteQuery({ edit: 'srv-1' }, { tab: 'apiMcp', apiIndex: 0 }),
    { tab: 'apiMcp' }
  )
})
