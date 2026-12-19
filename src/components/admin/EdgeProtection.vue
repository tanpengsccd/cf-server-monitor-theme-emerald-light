<script setup>
import { Icon } from '@iconify/vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useAdminSession, showAdminToast } from '../../composables/useAdminSession.js'
import { adminPost, copyTextToClipboard } from '../../utils/adminApi.js'
import { currentLang } from '../../utils/i18n.js'
import { diffRules, tokenMask } from './securitySettings.js'

const props = defineProps({ form: Object, apiIndex: Number, panel: String, dirty: Boolean, saving: Boolean, tokenConfigured: Boolean })
const { highlightedSettingId } = useAdminSession()
const zh = computed(() => currentLang.value === 'zh')
const masked = computed(() => props.form.cf_waf_token === tokenMask)
const result = ref(null)
const action = ref('')
const busy = ref(false)
const script = ref('cf-server-monitor')
const blocked = computed(() => props.saving || props.dirty || busy.value)
const canApply = computed(() => action.value === 'cf_waf_preview' && result.value?.success === true &&
  ['zone', 'custom', 'rate'].every(key => result.value.preflight?.[key] === true))
const phases = ['custom', 'rate']
const count = computed(() => phases.reduce((n, phase) => n + (result.value?.[phase]?.count || 0), 0))
const target = computed(() => props.form.cf_waf_panel_hosts || props.panel)
const routeResult = computed(() => action.value === 'cf_ingest_route_provision')
const manual = computed(() => result.value?.manual || [
  `DNS · Proxied AAAA ${props.form.agent_report_host} → 100::`,
  `Workers Route · ${props.form.agent_report_host}/* → ${script.value}`
])
let disposed = false
onBeforeUnmount(() => { disposed = true })
watch([() => props.dirty, script], () => { result.value = null })
const run = async name => {
  if (blocked.value) return
  const payload = { action: name }
  if (name === 'cf_waf_apply') {
    if (!canApply.value) return
    const warning = zh.value ? '确认同步刚才预览的规则？请暂停其他控制台编辑。' : 'Sync the previewed rules? Pause other console edits first.'
    if (!window.confirm([warning, ...new Set([props.panel, result.value.zoneName, target.value].filter(Boolean))].join('\n'))) return
  }
  if (name === 'cf_waf_remove') {
    const warning = zh.value ? '确认撤销此 Zone 内所有 cfsmx_ 托管规则？保留其他规则、DNS 和路由。' : 'Remove all cfsmx_ rules in this zone? Other rules, DNS and routes remain.'
    if (!window.confirm([warning, ...new Set([props.panel, target.value, result.value?.zoneName, props.form.cf_waf_zone_id].filter(Boolean))].join('\n'))) return
  }
  if (name === 'cf_ingest_route_provision') {
    if (!props.form.agent_report_host || !/^[a-zA-Z0-9_-]{1,63}$/.test(script.value)) {
      showAdminToast(zh.value ? '请先设置独立上报域和有效脚本名' : 'Set a private report host and valid script name first', 'error')
      return
    }
    if (!window.confirm((zh.value ? '确认通配证书有效并创建代理 DNS 和路由？' : 'Wildcard certificate valid? Create proxied DNS and route?') +
      `\n${props.form.agent_report_host}/* → ${script.value}`)) return
    payload.script = script.value
  }
  action.value = name
  busy.value = true
  result.value = null
  try {
    const res = await adminPost(payload, props.apiIndex, { timeoutMs: 60000 })
    if (disposed || props.dirty) return
    result.value = res.data || { success: false, error: res.message || res.error || 'Invalid response' }
  } finally {
    busy.value = false
  }
}
const copy = async expression => {
  const ok = await copyTextToClipboard(expression)
  if (!disposed) showAdminToast(ok ? (zh.value ? '已复制表达式' : 'Expression copied') : (zh.value ? '复制失败' : 'Copy failed'), ok ? 'success' : 'error')
}
</script>

<template>
  <section class="security-card" data-setting-id="sec_edge" :class="{ 'ring-2 ring-emerald-500': highlightedSettingId === 'sec_edge' }">
    <h2><Icon icon="tabler:shield-lock" width="18" />{{ zh ? 'Cloudflare Edge 防护中心' : 'Cloudflare Edge protection' }}</h2>
    <label class="flex cursor-pointer items-center justify-between gap-3">
      {{ zh ? '独立令牌为空时复用 Cloudflare 令牌' : 'Reuse Cloudflare token when no dedicated token is set' }}
      <input v-model="form.cf_waf_reuse_cf_token" type="checkbox" role="switch">
    </label>
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="min-w-0">
        <label for="edge-token">{{ zh ? '独立 WAF 令牌' : 'WAF token' }}</label>
        <div class="flex items-end gap-2">
          <input id="edge-token" :value="masked ? '' : form.cf_waf_token"
            type="password" autocomplete="off" data-1p-ignore data-bwignore data-lpignore="true" maxlength="256"
            :placeholder="masked ? (zh ? '已配置 · 输入新令牌替换' : 'Configured · enter to replace') : 'Zone Read · Zone WAF Edit'"
            @input="form.cf_waf_token = $event.target.value.trim() || (tokenConfigured ? tokenMask : '')">
          <button v-if="masked" type="button" class="action shrink-0" @click="form.cf_waf_token = ''">{{ zh ? '清除' : 'Clear' }}</button>
        </div>
      </div>
      <label>Zone ID
        <input v-model.trim="form.cf_waf_zone_id" autocomplete="off" maxlength="64" :placeholder="zh ? '沿用 DDNS 或自动查询' : 'DDNS or auto-detect'">
      </label>
    </div>
    <label class="block">{{ zh ? '受保护的面板域名' : 'Protected panel hosts' }}
      <input v-model.trim="form.cf_waf_panel_hosts" autocomplete="off" spellcheck="false" :placeholder="panel">
      <span class="hint">{{ zh ? '同一 Zone 的纯域名，用逗号分隔。留空保护当前面板。' : 'Comma-separated hosts in one zone. Defaults to this panel.' }}</span>
    </label>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <label class="flex cursor-pointer items-center gap-2">
        <input v-model="form.cf_waf_rate_limit_enabled" type="checkbox" role="switch">
        {{ zh ? '管理 IP 限流规则' : 'Manage per-IP rate limit' }}
      </label>
      <label v-if="form.cf_waf_rate_limit_enabled" class="flex items-center gap-2">
        {{ zh ? '每 IP 每 10 秒' : 'Per IP / 10s' }}
        <span class="w-24"><input v-model="form.cf_waf_rate_limit_10s" type="number" min="10" max="300"></span>
        <span class="hint">10–300</span>
      </label>
      <span v-else class="hint">{{ zh ? '下次同步会移除己方限流规则' : 'Next sync removes the managed limit' }}</span>
    </div>
    <details class="guide">
      <summary>{{ zh ? '隐藏域零 CT 一键建路' : 'Provision private DNS and route' }}</summary>
      <p class="hint my-2">{{ zh ? '仅创建代理 AAAA 和 Workers Route。请核对已有记录归属和一级子域通配证书。' : 'Creates proxied AAAA and Workers Route. Check existing records and wildcard coverage first.' }}</p>
      <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label class="flex-1">Worker <input v-model.trim="script" :disabled="busy" maxlength="63" autocomplete="off"></label>
        <button type="button" class="action" :disabled="blocked" @click="run('cf_ingest_route_provision')">{{ zh ? '创建 DNS 与路由' : 'Provision route' }}</button>
      </div>
    </details>
    <p :class="dirty ? 'notice' : 'hint'">{{ zh
      ? '请先保存设置，再预览并显式同步。清空令牌前先撤销旧规则。表达式含私有信息，请勿分享。'
      : 'Save before preview and sync. Remove old rules before clearing credentials. Keep expressions private.' }}</p>
    <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      <button class="action" type="button" :disabled="blocked" @click="run('cf_waf_preview')">{{ zh ? '预览规则与 Diff' : 'Preview & diff' }}</button>
      <button class="action primary" type="button" :disabled="blocked || !canApply" @click="run('cf_waf_apply')">{{ zh ? '安全同步至 Cloudflare Edge' : 'Sync to Cloudflare Edge' }}</button>
      <button class="action text-rose-700 dark:text-rose-300" type="button" :disabled="blocked" @click="run('cf_waf_remove')">{{ zh ? '撤销全部 CFSMX 托管规则' : 'Remove all CFSMX rules' }}</button>
    </div>
    <p v-if="busy" role="status" class="hint">{{ zh ? '正在请求 Cloudflare…' : 'Contacting Cloudflare…' }}</p>
    <div v-if="result" class="space-y-3 border-t border-border pt-4 wrap-anywhere" aria-live="polite">
      <p :class="result.success ? 'signal' : 'notice'">
        {{ result.zoneName || panel }} · {{ result.success ? (zh ? '已完成' : 'Complete') : result.error }}
        {{ result.message }} {{ result.permission }}
      </p>
      <template v-if="routeResult">
        <p>DNS · {{ result.dns || '—' }}　Workers Route · {{ result.route || '—' }}</p>
        <ol v-if="!result.success" class="guide list-inside list-decimal">
          <li v-for="step in manual" :key="step">{{ step }}</li>
        </ol>
      </template>
      <template v-else>
        <div v-if="result.preflight" class="flex flex-wrap gap-2">
          <span v-for="item in ['zone', ...phases]" :key="item" class="rounded-md bg-muted px-2 py-1">
            {{ item }} · {{ result.preflight[item] ? (zh ? '读取成功' : 'Read OK') : (zh ? '未确认' : 'Unknown') }}
          </span>
          <span class="hint self-center">{{ zh ? '写权限未验证' : 'Write access unverified' }}</span>
        </div>
        <p v-if="result.custom && result.rate" class="signal">
          {{ zh ? `将原样保留 ${count} 条同 Zone 其他域名规则` : `Preserving ${count} other rules in this zone` }}
        </p>
        <p v-if="action !== 'cf_waf_preview'">{{ zh ? '已写入阶段' : 'Written phases' }} · {{ result.written?.join(', ') || '—' }}
          <span v-if="result.mitigationTimeout"> · {{ zh ? '缓解时长' : 'Mitigation' }} {{ result.mitigationTimeout }}s</span>
        </p>
        <p v-if="result.conflict" class="notice">
          {{ result.conflict.phase }} · {{ zh ? '槽位不足，已用 / 剩余 / 所需' : 'Insufficient slots, used / free / required' }}
          {{ result.conflict.used }} / {{ result.conflict.remaining }} / {{ result.conflict.required }}
        </p>
        <p v-if="result.rateLimitSkipped" class="notice">{{ zh ? '已有其他规则，跳过限流阶段' : 'Another rule occupies the rate limit slot' }}</p>
        <p v-for="warning in result.warnings" :key="warning" class="notice">{{ warning }}</p>
        <template v-for="phase in phases" :key="phase">
          <details v-if="result[phase]" class="guide">
            <summary>{{ phase }} · Diff · {{ zh ? '保留' : 'Preserve' }} {{ result[phase].count }}</summary>
            <p v-for="(rule, idx) in result[phase].summary" :key="rule.ref || idx" class="hint">{{ rule.description || rule.ref }} · {{ rule.action }}</p>
            <div v-for="row in diffRules(result[phase].diff)" :key="row.ref" class="mt-3 space-y-1">
              <strong>{{ row.ref }}</strong>
              <div v-for="side in ['before', 'after']" :key="side" class="rounded-md bg-card p-2">
                <span class="font-semibold" :class="side === 'before' ? 'text-muted-foreground' : 'text-emerald-700 dark:text-emerald-300'">{{ side }}</span>
                <pre class="max-h-48 overflow-y-auto font-mono text-[11px] whitespace-pre-wrap break-all">{{ row[side] ? JSON.stringify(row[side], null, 2) : '—' }}</pre>
              </div>
            </div>
          </details>
          <div v-for="rule in result.rules?.[phase]" :key="rule.ref" class="rounded-lg border border-border p-3">
            <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
              <strong>{{ phase }} · {{ rule.ref }}</strong>
              <button type="button" class="action" @click="copy(rule.expression)">{{ zh ? '复制表达式' : 'Copy expression' }}</button>
            </div>
            <pre class="max-h-28 select-all overflow-y-auto font-mono text-[11px] whitespace-pre-wrap break-all">{{ rule.expression }}</pre>
          </div>
        </template>
      </template>
    </div>
  </section>
</template>
