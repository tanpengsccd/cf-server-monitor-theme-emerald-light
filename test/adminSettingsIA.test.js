import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { h, nextTick, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { adminTabs, settingsSections } from '../src/components/admin/navigation.js'
import { settingsCatalog } from '../src/components/admin/settingsCatalog.js'
import { changedSettings, edgeLock, isPanelHost, reportLock, securityForm, tokenMask } from '../src/components/admin/securitySettings.js'
import { areAdminRouteQueriesEqual, buildAdminRouteQuery, parseDdnsDomains, resolveAdminTab } from '../src/utils/adminApi.js'
import { jumpToSetting, settingErrorTarget, useSettingFocus } from '../src/components/admin/settingFocus.js'
import { useAdminSession } from '../src/composables/useAdminSession.js'
import { zh, en } from '../src/components/admin/i18n.js'
import settingsZh from '../src/components/admin/locales/zh.js'
import settingsEn from '../src/components/admin/locales/en.js'

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const component = name => read('components/admin/' + name + '.vue')
let server
async function render(name, props, slots) {
  server ??= await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom'
  })
  const { default: view } = await server.ssrLoadModule('/src/components/admin/' + name + '.vue')
  return renderToString(h(view, props, slots))
}
after(async () => server?.close())

test('后台一级菜单、设置分组、命令索引和 URL 白名单一致', () => {
  assert.deepEqual(Object.keys(adminTabs), ['servers', 'settings', 'account', 'apiMcp', 'database', 'themeStore'])
  assert.deepEqual(Object.keys(settingsSections), ['display', 'notifications', 'cloudflare', 'security', 'ping'])
  for (const tab of Object.keys(adminTabs)) {
    assert.equal(resolveAdminTab(tab), tab)
    assert.ok(settingsCatalog.some(entry => entry.tab === tab && entry.badgeType === 'page'))
  }
  for (const section of Object.keys(settingsSections)) {
    const query = { tab: 'settings', section }
    assert.ok(areAdminRouteQueriesEqual(query, buildAdminRouteQuery({}, query)))
    assert.ok(settingsCatalog.some(entry => entry.section === section && entry.badgeType === 'page'))
  }
  const previous = { tab: 'settings', section: 'security', apiIndex: '2' }
  const account = buildAdminRouteQuery(previous, { tab: 'account', apiIndex: 2 })
  assert.deepEqual(account, { tab: 'account', apiIndex: '2' })
  assert.deepEqual(buildAdminRouteQuery(account, account), account)
  assert.deepEqual(buildAdminRouteQuery(account, previous), previous)
  assert.equal(resolveAdminTab('api_tokens'), 'apiMcp')
  assert.equal(resolveAdminTab('__proto__'), null)
})

test('访客操作与后台搜索互斥，折叠侧栏和面包屑共享菜单', () => {
  const header = read('components/AppHeader.vue')
  const sidebar = component('AdminSidebar')
  const admin = header.slice(header.indexOf('<template>'), header.indexOf('<template v-else>'))
  assert.match(admin, /<AdminBreadcrumb v-if="showAdminChrome"/)
  assert.match(admin, /@click="openSettingsPalette"/)
  assert.doesNotMatch(admin, /toggleVisitorPreview|PerformancePopover|toggleLanguage|cycleThemeMode|ThemeOptionsModal|logout/)
  for (const entry of ['toggleVisitorPreview', 'PerformancePopover', 'toggleLanguage', 'cycleThemeMode', 'ThemeOptionsModal', 'logout']) {
    assert.ok(sidebar.includes(entry), entry)
  }
  assert.match(sidebar, /<Teleport[^>]+flyout/)
  assert.match(component('AdminBreadcrumb'), /aria-current="page"/)
  assert.match(component('AdminBreadcrumb'), /adminTabs, settingsSections/)
  assert.match(read('views/AdminConsole.vue'), /activeAdminTab === 'account'/)
})

test('全部折叠区都有唯一双语命令和正确的路由归属', () => {
  assert.deepEqual(Object.keys(settingsZh).sort(), Object.keys(settingsEn).sort())
  const entries = new Map(settingsCatalog.map(item => [item.id, item]))
  assert.equal(entries.size, settingsCatalog.length)
  for (const item of entries.values()) {
    assert.ok(item.titleZh && item.titleEn && item.keywords && item.pathZh && item.pathEn)
  }
  for (const [name, section] of Object.entries({
    AdminAccountView: 'account', SecurityCenter: 'security', SurgeShield: 'security',
    EdgeProtection: 'cloudflare', ResourceAlertRules: 'notifications', AdminSettingsView: ''
  })) {
    const source = component(name)
    for (const [, id] of source.matchAll(/<CollapsibleSection id="([^"]+)"/g)) {
      const item = entries.get(id)
      assert.ok(item, id)
      if (section) assert.equal(item.section || item.tab, section, id)
    }
    for (const [, key] of source.matchAll(/<FieldHelpTip :text="t\('([A-Za-z]+)'\)"/g)) {
      assert.ok(zh[key] && en[key], key)
    }
  }
  assert.equal(entries.get('cf_dns_notify').section, 'cloudflare')
  assert.equal(entries.get('sec_turnstile').section, 'cloudflare')
  assert.equal(entries.get('sec_credentials').tab, 'account')
  assert.equal(entries.get('ua').section, 'security')
  assert.doesNotMatch(component('SecurityCenter'), /<EdgeProtection|passkey_list|jwt_secret/)
})

test('折叠区默认关闭，可指定默认或受控展开，保留可定位 DOM', async () => {
  for (const [props, open] of [[{}, false], [{ defaultOpen: true }, true], [{ open: true }, true], [{ defaultOpen: true, open: false }, false]]) {
    const html = await render('CollapsibleSection', { id: 'demo', title: 'Demo', ...props }, { default: () => h('input') })
    assert.ok(html.includes('aria-expanded="' + open + '"'))
    assert.match(html, /aria-controls="body-demo"/)
    assert.match(html, /id="body-demo"/)
    assert.equal(html.includes('display:none'), !open)
    assert.match(html, /<input/)
  }
})

test('命令与解锁跳转等到设置就绪，再展开、聚焦、滚动并高亮', async t => {
  const events = []
  const el = {
    dispatchEvent(e) { assert.ok(e.bubbles); events.push(e.type) },
    matches: selector => selector.includes('input'),
    isConnected: true,
    focus() { events.push('focus') },
    scrollIntoView(options) { events.push(options.block) },
    classList: { add(cls) { events.push(cls) }, remove() {} }
  }
  t.mock.method(globalThis, 'setTimeout', () => 1)
  for (const [key, value] of Object.entries({
    document: { querySelector: selector => selector.includes('agent_report_host') && el },
    CSS: { escape: value => value },
    matchMedia: () => ({ matches: true })
  })) {
    globalThis[key] = value
    t.after(() => { delete globalThis[key] })
  }
  const loading = ref(true)
  useSettingFocus(loading)
  jumpToSetting('agent_report_host', 'security')
  await nextTick()
  assert.deepEqual(events, [])
  assert.equal(useAdminSession().activeSettingsSection.value, 'security')
  loading.value = false
  await nextTick()
  await nextTick()
  await nextTick()
  assert.deepEqual(events, ['reveal-setting', 'focus', 'center', 'setting-highlight'])
})

test('锁定控件同时使用 fieldset disabled 和 inert，解锁入口独立可操作', async () => {
  for (const locked of [false, true]) {
    const html = await render('LockedControlGuard', { locked, reason: 'Missing', actionLabel: 'Resolve', action: () => {} }, { default: () => h('input') })
    assert.equal(/<fieldset[^>]*disabled[^>]*inert/.test(html), locked)
    assert.equal(html.includes('aria-label="Missing"'), locked)
    assert.equal(html.includes('Resolve'), locked)
    if (locked) assert.ok(html.indexOf('Resolve') > html.indexOf('</fieldset>'))
  }
})

test('保存校验失败时两种接口能定位到同一配置区', () => {
  for (const [error, code, target] of [
    ['invalidAppPassword', 'invalid_app_password', ['app_password', '', 'account']],
    ['invalidUserAgent', 'invalid_user_agent', ['ua', 'security']],
    ['invalidPingNodeFormat', 'invalid_ping_node', ['ping_nodes', 'ping']],
    ['turnstileSecretKeyRequired', 'turnstile_secret_key_required', ['turnstile_secret_key', 'cloudflare']],
    ['notificationWebhookUrlRequired', 'webhook_url_required', ['notification_webhook_url', 'notifications']]
  ]) {
    assert.deepEqual(settingErrorTarget({ code: 400, error }), target)
    assert.deepEqual(settingErrorTarget({ code }), target)
  }
  assert.equal(settingErrorTarget({ code: 503 }), null)
})

test('WAF 独立令牌优先，复用、域名、持久化依赖逐项拦截', () => {
  for (const reuse of [true, false]) for (const main of [true, false]) {
    for (const token of ['', tokenMask]) for (const dirty of [true, false]) {
      const form = securityForm({ cf_waf_reuse_cf_token: reuse, cf_waf_token: token })
      const missing = !token && !(reuse && main)
      const expected = missing ? (reuse ? 'cloudflare_token' : 'cf_waf_token') : dirty ? 'save' : ''
      assert.equal(edgeLock(form, main, dirty), expected)
      assert.equal(edgeLock(form, main, dirty, true), missing ? expected : 'agent_report_host')
      form.agent_report_host = 'ingest.example.com'
      assert.equal(edgeLock(form, main, dirty, true), expected)
    }
  }
  for (const key of ['agent_report_host_only', 'agent_report_host_block_web', 'agent_allow_legacy_update']) {
    const field = key === 'agent_allow_legacy_update' ? 'agent_report_path' : 'agent_report_host'
    assert.equal(reportLock(key, securityForm({})), field)
    assert.equal(reportLock(key, securityForm({ [field]: 'configured' })), '')
  }
  assert.match(component('SurgeShield'), /<LockedControlGuard :locked="form.surge_shield_mode === 'off'"/)
  for (const condition of ['!form.wss_report_enabled', '!hasCfToken', '!canQueryQuota', '!hasTurnstileKeys', '!tgChannelEnabled',
    '!form.notification_webhook_enabled', '!hasConfiguredNotificationChannel', 'hasConfiguredNotificationChannel && !expireReminderEnabled']) {
    assert.ok(component('AdminSettingsView').includes(':locked="' + condition + '"'), condition)
  }
})

test('面板域名多分隔符去重并序列化，局部保存不回传掩码或其他配置', () => {
  const hosts = parseDdnsDomains('A.example.com., a.example.com；B.example.com，c.example.com\nC.example.com')
  assert.deepEqual(hosts, ['a.example.com', 'b.example.com', 'c.example.com'])
  assert.ok(hosts.every(isPanelHost))
  for (const value of ['*.example.com', 'example.com:443', 'https://example.com', '192.0.2.1']) assert.equal(isPanelHost(value), false)
  const base = { ...securityForm({ cf_waf_token: tokenMask }), wss_report_hours: [1, 2], username: 'demo' }
  const patch = { ...base, cf_waf_panel_hosts: hosts.join(','), jwt_secret: tokenMask, password: tokenMask }
  assert.deepEqual(changedSettings(base, patch, 'example.com'), { cf_waf_panel_hosts: 'a.example.com,b.example.com,c.example.com' })
  assert.deepEqual(changedSettings(base, { ...base, wss_report_hours: [] }, 'example.com'), { wss_report_hours: [] })
  assert.throws(() => changedSettings(base, { surge_shield_req_10s: '10' }, 'example.com'), { field: 'surge_shield_req_10s' })
  assert.match(component('DdnsDomainTagInput'), /e.isComposing/)
})

test('保存刷新不卸载已展开折叠区，宽屏吸底保存栏满宽且移动面包屑垂直居中', () => {
  const settingsView = component('AdminSettingsView')
  assert.match(settingsView, /v-if="loading && !baseline"/)
  assert.match(settingsView, /:inert="saving \|\| loading"/)
  assert.match(settingsView, /hover:bg-emerald-800/)
  assert.match(read('views/AdminConsole.vue'), /'max-w-\[1200px\] px-4 py-5': !\['settings', 'account'\]\.includes\(activeAdminTab\)/)
  const breadcrumb = component('AdminBreadcrumb')
  assert.match(breadcrumb, /class="inline-flex min-w-0 items-center" aria-current="page"/)
})
