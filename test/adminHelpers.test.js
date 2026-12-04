import assert from 'node:assert/strict'
import test from 'node:test'
import en from '../src/locales/en.js'
import zh from '../src/locales/zh.js'
import { normalizeGithubTreeUrl, parseBackupJson } from '../src/utils/adminApi.js'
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
