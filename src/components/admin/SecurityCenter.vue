<script setup>
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { useAdminSession, showAdminToast } from '../../composables/useAdminSession.js'
import { currentLang } from '../../utils/i18n.js'
import { generateReportPath } from './securitySettings.js'
import EdgeProtection from './EdgeProtection.vue'
import SurgeShield from './SurgeShield.vue'

const props = defineProps({
  form: { type: Object, required: true },
  apiIndex: Number,
  panel: String,
  dirty: Boolean,
  tokenConfigured: Boolean,
  saving: Boolean
})
const { highlightedSettingId } = useAdminSession()
const zh = computed(() => currentLang.value === 'zh')
const switches = computed(() => [
  ['agent_report_host_block_web', zh.value ? '上报域拒绝网页访问' : 'Reject web traffic on the report host', zh.value ? 'Worker 对非上报请求返回空 404。Edge 同步后始终隔离静态资源。' : 'Worker returns an empty 404. Edge always isolates static files after sync.'],
  ['agent_allow_legacy_update', zh.value ? '迁移期保留 /update' : 'Keep /update during migration', zh.value ? '未配置动态路径时，默认入口始终有效。' : 'Always available when no custom path is set.'],
  ['agent_report_host_only', zh.value ? '仅允许独立域上报' : 'Accept reports on the private host only', zh.value ? '确认所有探针已迁移后再开启。' : 'Enable after all agents have migrated.'],
  ['agent_ws_require_handshake_auth', zh.value ? '强制 WebSocket 握手认证' : 'Require WebSocket handshake authentication', zh.value ? '须先升级全部 Go 探针，确认支持 X-CFSM-Secret 或 Bearer 握手头，否则旧探针将断连。' : 'Upgrade all Go agents to send X-CFSM-Secret or Bearer headers first. Older agents will disconnect.']
])
const generate = () => {
  try {
    props.form.agent_report_path = generateReportPath()
  } catch {
    showAdminToast(zh.value ? '当前环境不支持安全随机数' : 'Secure randomness is unavailable', 'error')
  }
}
const jump = id => document.querySelector(`[data-setting-id="${id}"]`)?.scrollIntoView({ block: 'start' })
</script>

<template>
  <div class="security space-y-5 text-xs leading-5 text-foreground">
    <nav class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" :aria-label="zh ? '安全设置导航' : 'Security settings'">
      <button v-for="[id, label] in [['sec_report', zh ? '独立上报' : 'Reporting'], ['sec_edge', 'Cloudflare Edge'], ['sec_surge', 'Surge Shield'], ['sec_credentials', zh ? '登录凭据' : 'Credentials']]"
        :key="id" type="button" class="action" @click="jump(id)">{{ label }}</button>
    </nav>

    <section class="security-card" data-setting-id="sec_report" :class="{ 'ring-2 ring-emerald-500': highlightedSettingId === 'sec_report' }">
      <h2><Icon icon="tabler:route" width="18" />{{ zh ? '探针独立隐藏上报入口' : 'Private agent reporting' }}</h2>
      <div class="grid gap-3 sm:grid-cols-2">
        <label>{{ zh ? '独立上报域名' : 'Report hostname' }}
          <input v-model.trim="form.agent_report_host" autocomplete="off" spellcheck="false" placeholder="ingest.example.com">
        </label>
        <label>{{ zh ? '动态上报路径' : 'Report path' }}
          <input v-model.trim="form.agent_report_path" autocomplete="off" spellcheck="false" placeholder="/update">
        </label>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="hint">{{ zh ? '留空时使用面板域名和 /update。路径区分大小写。' : 'Defaults to the panel and /update. Paths are case-sensitive.' }}</span>
        <button type="button" class="action" @click="generate">
          <Icon icon="tabler:dice" width="16" />{{ zh ? '一键生成 144 位高熵路径' : 'Generate 144-bit path' }}
        </button>
      </div>
      <div class="divide-y divide-border">
        <label v-for="[key, title, hint] in switches" :key="key" class="flex cursor-pointer items-center justify-between gap-4 py-2.5">
          <span><strong>{{ title }}</strong>
            <span class="mt-0.5 block" :class="key === 'agent_ws_require_handshake_auth' ? 'text-amber-800 dark:text-amber-300' : 'hint'">{{ hint }}</span>
          </span>
          <input v-model="form[key]" type="checkbox" role="switch">
        </label>
      </div>
      <details class="guide">
        <summary>{{ zh ? '零 CT 泄露与四步无中断迁移' : 'Avoid CT disclosure in four migration steps' }}</summary>
        <ol class="mt-2 list-decimal space-y-1 pl-5">
          <li>{{ zh ? '选择已有通配证书覆盖的一级子域。使用 Cloudflare Proxied DNS + Workers Route，勿用 Custom Domain 单独签发证书。' : 'Choose a first-level subdomain covered by an existing wildcard. Use Proxied DNS + Workers Route. Avoid Custom Domain certificate issuance.' }}</li>
          <li>{{ zh ? '保存域名和新路径，保留 /update，暂不开启独立域独占和强制握手。建路后再预览、同步迁移期规则。' : 'Save the host and path. Keep /update, leave host-only and handshake enforcement off. Provision the route, preview and sync transitional rules.' }}</li>
          <li>{{ zh ? '逐台更新安装命令或上报地址，核对最后上报时间和连接协议。' : 'Migrate agents one by one. Check last reports and transport protocols.' }}</li>
          <li>{{ zh ? '全部稳定后仅允许独立域，关闭旧路径。确认握手兼容性，保存后重新预览并同步。' : 'Once stable, enable host-only and retire the old path. Verify handshake support, save, preview and sync again.' }}</li>
        </ol>
      </details>
    </section>
    <EdgeProtection :token-configured="tokenConfigured" :form="form" :api-index="apiIndex" :panel="panel" :dirty="dirty" :saving="saving" />
    <SurgeShield :form="form" :api-index="apiIndex" :panel="panel" />
  </div>
</template>

<style>
@reference "../../styles/main.css";
.security .security-card {
  @apply min-w-0 scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6;
}
.security h2 {
  @apply flex items-center gap-2 border-b border-border/70 pb-3 text-sm font-bold;
}
.security h2 svg { @apply text-emerald-700 dark:text-emerald-400; }
.security .hint { @apply font-normal text-muted-foreground; }
.security .guide { @apply rounded-lg border border-border bg-muted/35 px-3 py-2.5; }
.security summary { @apply cursor-pointer font-semibold; }
.security label { @apply min-w-0 font-medium; }
.security input:not([type="checkbox"]) {
  @apply mt-1 block h-9 w-full min-w-0 rounded-lg border border-input bg-background px-3 font-mono text-xs font-normal focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15;
}
.security input[type="checkbox"] {
  @apply relative h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full border border-input bg-slate-300 transition-colors dark:bg-slate-600;
}
.security input[type="checkbox"]:checked { @apply bg-emerald-600 dark:bg-emerald-500; }
.security input[type="checkbox"]::before {
  content: "";
  @apply absolute top-px left-px size-4 rounded-full bg-white shadow-sm transition-transform;
}
.security input[type="checkbox"]:checked::before { @apply translate-x-4; }
.security .action {
  @apply inline-flex min-h-9 scroll-my-24 max-w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1 font-medium transition-colors hover:border-emerald-500/50 hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50;
}
.security .action.primary { @apply border-transparent bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400; }
.security .notice { @apply rounded-lg bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300; }
.security .signal { @apply rounded-lg bg-emerald-500/10 px-3 py-2 font-semibold text-emerald-800 dark:text-emerald-300; }
</style>
