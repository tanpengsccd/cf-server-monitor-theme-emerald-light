<script setup>
import { Icon } from '@iconify/vue'
import { computed, reactive, ref, watch } from 'vue'
import { showAdminToast } from '../../composables/useAdminSession.js'
import { adminPost, BILLING_CYCLES, CURRENCY_OPTIONS } from '../../utils/adminApi.js'
import { currentLang, t } from '../../utils/i18n.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  server: { type: Object, default: null },
  settings: { type: Object, default: () => ({}) },
  apiIndex: { type: Number, default: 0 }
})

const emit = defineEmits(['close', 'saved'])

const saving = ref(false)
const ddnsBusy = ref('')
const errorMsg = ref('')
const assetOpen = ref(false)
const ddnsOpen = ref(false)
const extraJsonText = ref('')

const form = reactive({
  id: '',
  name: '',
  server_group: 'Default',
  tags: '',
  region: '',
  note: '',
  currency: '$',
  price: '',
  billing_cycle: 'monthly',
  expire_date: '',
  traffic_limit: '',
  traffic_calc_type: 'total',
  reset_day: 1,
  traffic_alert_percent: '',
  collect_interval: 0,
  report_interval: 60,
  connection_mode: 'auto',
  wss_report_interval: 2,
  ping_mode: 'tcp',
  interface: '',
  rx_correction: '',
  tx_correction: '',
  custom_ct: '',
  custom_cu: '',
  custom_cm: '',
  custom_bd: '',
  node_1: '',
  node_2: '',
  node_3: '',
  node_4: '',
  auto_renewal: false,
  auto_update: false,
  is_hidden: false,
  offline_notify_disabled: false,
  asset_meta: {
    provider: '',
    instance_id: '',
    ssh_alias: '',
    ssh_host: '',
    ssh_port: 22,
    ssh_user: '',
    panel_url: '',
    renewal_url: '',
    purpose: '',
    extra: {},
    replace_extra: true
  }
})

const ddnsForm = reactive({
  enabled: false,
  domain: '',
  record_types: 'A',
  proxied: false,
  ttl: 1,
  zone_id: ''
})

const isTruthy = (v) => v === true || v === 1 || v === '1' || v === 'true'

const extraJsonInvalid = computed(() => {
  const raw = extraJsonText.value.trim()
  if (!raw) return false
  try {
    const parsed = JSON.parse(raw)
    return !parsed || typeof parsed !== 'object' || Array.isArray(parsed)
  } catch {
    return true
  }
})

const cycleLabel = (item) => (currentLang.value === 'zh' ? item.labelZh : item.labelEn)
const currencyLabel = (item) => `${item.symbol} ${currentLang.value === 'zh' ? item.nameZh : item.nameEn}`

watch(
  () => [props.open, props.server],
  ([isOpen, srv]) => {
    if (!isOpen || !srv) return
    errorMsg.value = ''
    form.id = srv.id || ''
    form.name = srv.name || ''
    form.server_group = srv.server_group || 'Default'
    form.tags = srv.tags || ''
    form.region = srv.region_override ?? srv.region ?? ''
    form.note = srv.note || ''
    form.currency = srv.currency || '$'
    form.price = srv.price ?? ''
    form.billing_cycle = srv.billing_cycle || 'monthly'
    form.expire_date = srv.expire_date || ''
    form.traffic_limit = srv.traffic_limit ?? ''
    form.traffic_calc_type = srv.traffic_calc_type || 'total'
    form.reset_day = Number(srv.reset_day ?? 1)
    form.traffic_alert_percent = srv.traffic_alert_percent ?? ''
    form.collect_interval = Number(srv.collect_interval ?? 0)
    form.report_interval = Number(srv.report_interval || 60)
    form.connection_mode = srv.connection_mode || 'auto'
    form.wss_report_interval = Number(srv.wss_report_interval || 2)
    form.ping_mode = srv.ping_mode || 'tcp'
    form.interface = srv.interface || ''
    form.rx_correction = srv.rx_correction ?? ''
    form.tx_correction = srv.tx_correction ?? ''
    for (const k of ['custom_ct', 'custom_cu', 'custom_cm', 'custom_bd', 'node_1', 'node_2', 'node_3', 'node_4']) {
      form[k] = srv[k] ?? ''
    }
    form.auto_renewal = isTruthy(srv.auto_renewal)
    form.auto_update = isTruthy(srv.auto_update)
    form.is_hidden = isTruthy(srv.is_hidden)
    form.offline_notify_disabled = isTruthy(srv.offline_notify_disabled)

    const meta = srv.asset_meta || {}
    form.asset_meta = {
      provider: meta.provider || '',
      instance_id: meta.instance_id || '',
      ssh_alias: meta.ssh_alias || '',
      ssh_host: meta.ssh_host || '',
      ssh_port: Number(meta.ssh_port || 22),
      ssh_user: meta.ssh_user || '',
      panel_url: meta.panel_url || '',
      renewal_url: meta.renewal_url || '',
      purpose: meta.purpose || '',
      extra: meta.extra && typeof meta.extra === 'object' ? { ...meta.extra } : {},
      replace_extra: true
    }
    const extraKeys = Object.keys(form.asset_meta.extra)
    extraJsonText.value = extraKeys.length ? JSON.stringify(form.asset_meta.extra) : ''
    assetOpen.value = Boolean(meta.provider || meta.ssh_host || meta.ssh_alias || meta.purpose || extraKeys.length)

    const ddns = srv.ddns || {}
    ddnsForm.enabled = Boolean(ddns.enabled)
    ddnsForm.domain = ddns.domain || ''
    ddnsForm.record_types = ddns.record_types || 'A'
    ddnsForm.proxied = Boolean(ddns.proxied)
    ddnsForm.ttl = Number(ddns.ttl) || 1
    ddnsForm.zone_id = ddns.zone_id || ''
    ddnsOpen.value = Boolean(ddns.domain || ddns.enabled)
  },
  { immediate: true }
)

const saveDdns = async ({ syncAfter = false } = {}) => {
  if (!form.id || ddnsBusy.value) return
  ddnsBusy.value = syncAfter ? 'sync' : 'save'
  errorMsg.value = ''
  try {
    const saveRes = await adminPost({
      action: 'ddns_save',
      server_id: form.id,
      config: {
        enabled: ddnsForm.enabled,
        domain: ddnsForm.domain.trim(),
        record_types: ddnsForm.record_types,
        proxied: ddnsForm.proxied,
        ttl: Number(ddnsForm.ttl) || 1,
        zone_id: ddnsForm.zone_id.trim()
      }
    }, props.apiIndex)
    if (saveRes.error) {
      errorMsg.value = saveRes.error
      return
    }
    if (syncAfter) {
      const syncRes = await adminPost({ action: 'ddns_sync', server_id: form.id, force: true }, props.apiIndex)
      const first = syncRes.data?.results?.[0]
      if (syncRes.error || !first?.ok) {
        errorMsg.value = first?.error || syncRes.error || 'DDNS sync failed'
        return
      }
      showAdminToast(`${form.name}: ${first.comment || t('ddnsSyncSuccessToast')}`, 'success')
    } else {
      showAdminToast(`${form.name}: ${t('ddnsSavedToast')}`, 'success')
    }
    emit('saved')
  } finally {
    ddnsBusy.value = ''
  }
}

const submit = async () => {
  if (saving.value || !form.name.trim() || extraJsonInvalid.value) return
  saving.value = true
  errorMsg.value = ''
  try {
    let parsedExtra = {}
    if (extraJsonText.value.trim()) {
      parsedExtra = JSON.parse(extraJsonText.value.trim())
    }
    const payload = {
      action: 'edit',
      id: form.id,
      name: form.name.trim(),
      server_group: form.server_group.trim() || 'Default',
      tags: form.tags,
      region: form.region.trim(),
      note: form.note,
      currency: form.currency,
      price: form.price,
      billing_cycle: form.billing_cycle,
      expire_date: form.expire_date,
      traffic_limit: form.traffic_limit,
      traffic_calc_type: form.traffic_calc_type,
      reset_day: Number(form.reset_day) || 0,
      traffic_alert_percent: form.traffic_alert_percent,
      collect_interval: Number(form.collect_interval) || 0,
      report_interval: Number(form.report_interval) || 60,
      connection_mode: form.connection_mode,
      wss_report_interval: Number(form.wss_report_interval) || 2,
      ping_mode: form.ping_mode,
      interface: form.interface.trim(),
      rx_correction: form.rx_correction,
      tx_correction: form.tx_correction,
      custom_ct: form.custom_ct.trim(),
      custom_cu: form.custom_cu.trim(),
      custom_cm: form.custom_cm.trim(),
      custom_bd: form.custom_bd.trim(),
      node_1: form.node_1.trim(),
      node_2: form.node_2.trim(),
      node_3: form.node_3.trim(),
      node_4: form.node_4.trim(),
      auto_renewal: form.auto_renewal ? 1 : 0,
      auto_update: form.auto_update ? 1 : 0,
      is_hidden: form.is_hidden ? 1 : 0,
      offline_notify_disabled: form.offline_notify_disabled ? 1 : 0,
      asset_meta: {
        ...form.asset_meta,
        extra: parsedExtra,
        replace_extra: true
      }
    }
    const res = await adminPost(payload, props.apiIndex)
    if (res.error) {
      errorMsg.value = res.error
      return
    }
    showAdminToast(`${form.name} ✓`, 'success')
    emit('saved')
    emit('close')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && server"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[3px] sm:p-4"
      @click.self="emit('close')"
    >
      <div class="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-border bg-card shadow-2xl">
        <div class="flex shrink-0 items-center justify-between border-b border-border/70 px-5 py-3.5">
          <div class="min-w-0">
            <h3 class="truncate text-sm font-bold text-foreground">{{ t('editBtn') }} · {{ form.name || server.name }}</h3>
            <p class="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{{ form.id }}</p>
          </div>
          <button type="button" class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" @click="emit('close')">
            <Icon icon="tabler:x" width="16" height="16" />
          </button>
        </div>

        <div class="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          <!-- Basic Identity -->
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverNameLabel') }} *</label>
              <input v-model="form.name" type="text" class="h-9 w-full rounded-lg border border-input bg-background px-3 text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverGroupLabel') }}</label>
              <input v-model="form.server_group" type="text" class="h-9 w-full rounded-lg border border-input bg-background px-3 text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverTagsLabel') }}</label>
              <input v-model="form.tags" type="text" class="h-9 w-full rounded-lg border border-input bg-background px-3 text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverRegionLabel') }}</label>
              <input v-model.trim="form.region" type="text" placeholder="JP / US / HK" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
          </div>

          <div>
            <label class="mb-1 block font-medium text-foreground">{{ t('serverNoteLabel') }}</label>
            <textarea v-model="form.note" rows="2" class="w-full rounded-lg border border-input bg-background px-3 py-2 text-foreground focus:border-emerald-500 focus:outline-none" />
          </div>

          <!-- Billing -->
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverCurrencyLabel') }}</label>
              <select v-model="form.currency" class="h-9 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none">
                <option v-for="c in CURRENCY_OPTIONS" :key="c.symbol" :value="c.symbol">{{ currencyLabel(c) }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverPriceLabel') }}</label>
              <input v-model="form.price" type="text" inputmode="decimal" placeholder="0.00" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverBillingCycleLabel') }}</label>
              <select v-model="form.billing_cycle" class="h-9 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none">
                <option v-for="b in BILLING_CYCLES" :key="b.value" :value="b.value">{{ cycleLabel(b) }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverExpireDateLabel') }}</label>
              <input v-model="form.expire_date" type="date" class="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
          </div>

          <!-- Traffic -->
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverTrafficLimitLabel') }}</label>
              <input v-model="form.traffic_limit" type="number" min="0" step="1" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverTrafficCalcLabel') }}</label>
              <select v-model="form.traffic_calc_type" class="h-9 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none">
                <option value="total">Total (UL+DL)</option>
                <option value="ul">Upload</option>
                <option value="dl">Download</option>
                <option value="max">Max(UL,DL)</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverResetDayLabel') }}</label>
              <select v-model.number="form.reset_day" class="h-9 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none">
                <option :value="0">0</option>
                <option v-for="d in 31" :key="d" :value="d">{{ d }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverTrafficAlertLabel') }}</label>
              <input v-model="form.traffic_alert_percent" type="number" min="0" max="100" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
          </div>

          <!-- Agent Intervals & Network -->
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverCollectIntervalLabel') }}</label>
              <select v-model.number="form.collect_interval" class="h-9 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none">
                <option v-for="s in [0, 1, 2, 5, 10]" :key="s" :value="s">{{ s }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverReportIntervalLabel') }}</label>
              <select v-model.number="form.report_interval" class="h-9 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none">
                <option v-for="s in [30, 60, 120, 180]" :key="s" :value="s">{{ s }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverConnectionModeLabel') }}</label>
              <select v-model="form.connection_mode" class="h-9 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none">
                <option value="auto">Auto (WS)</option>
                <option value="http">HTTP</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverWssIntervalLabel') }}</label>
              <select v-model.number="form.wss_report_interval" class="h-9 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none">
                <option v-for="s in 5" :key="s" :value="s">{{ s }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverPingModeLabel') }}</label>
              <select v-model="form.ping_mode" class="h-9 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none">
                <option value="tcp">TCP</option>
                <option value="icmp">ICMP (root)</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverInterfaceLabel') }}</label>
              <input v-model.trim="form.interface" type="text" placeholder="eth0" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverRxCorrectionLabel') }}</label>
              <input v-model="form.rx_correction" type="number" min="0" step="0.1" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('serverTxCorrectionLabel') }}</label>
              <input v-model="form.tx_correction" type="number" min="0" step="0.1" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
          </div>

          <!-- Ping Nodes Override -->
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div v-for="field in ['custom_ct', 'custom_cu', 'custom_cm', 'custom_bd', 'node_1', 'node_2', 'node_3', 'node_4']" :key="field">
              <label class="mb-1 block font-medium text-foreground">{{ settings[`${field}_name`] || field }}</label>
              <input v-model.trim="form[field]" type="text" :placeholder="settings[field] || 'host[:port]'" class="h-8 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
          </div>

          <!-- Flags -->
          <div class="flex flex-wrap gap-4 rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
            <label class="flex cursor-pointer items-center gap-2 text-foreground"><input v-model="form.auto_renewal" type="checkbox" class="accent-emerald-600"><span>{{ t('serverAutoRenewal') }}</span></label>
            <label class="flex cursor-pointer items-center gap-2 text-foreground"><input v-model="form.auto_update" type="checkbox" class="accent-emerald-600"><span>{{ t('serverAutoUpdate') }}</span></label>
            <label class="flex cursor-pointer items-center gap-2 text-foreground"><input v-model="form.is_hidden" type="checkbox" class="accent-emerald-600"><span>{{ t('serverHidden') }}</span></label>
            <label class="flex cursor-pointer items-center gap-2 text-foreground"><input v-model="form.offline_notify_disabled" type="checkbox" class="accent-emerald-600"><span>{{ t('serverDisableOfflineNotify') }}</span></label>
          </div>

          <!-- Collapsible Private CMDB Asset Meta -->
          <div class="rounded-xl border border-border/70 bg-muted/20">
            <button type="button" class="flex w-full items-center justify-between px-3.5 py-2.5 text-left font-semibold text-foreground" @click="assetOpen = !assetOpen">
              <span class="flex items-center gap-1.5">
                <Icon :icon="assetOpen ? 'tabler:chevron-down' : 'tabler:chevron-right'" width="15" height="15" />
                <span>{{ t('assetMetaTitle') }}</span>
              </span>
              <span class="text-[11px] font-normal text-muted-foreground">{{ t('assetMetaHint') }}</span>
            </button>
            <div v-if="assetOpen" class="space-y-3 border-t border-border/60 px-3.5 py-3">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div><label class="mb-1 block text-muted-foreground">{{ t('assetMetaProvider') }}</label><input v-model.trim="form.asset_meta.provider" type="text" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-foreground focus:border-emerald-500 focus:outline-none"></div>
                <div><label class="mb-1 block text-muted-foreground">{{ t('assetMetaInstanceId') }}</label><input v-model.trim="form.asset_meta.instance_id" type="text" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-foreground focus:border-emerald-500 focus:outline-none"></div>
                <div><label class="mb-1 block text-muted-foreground">{{ t('assetMetaPurpose') }}</label><input v-model.trim="form.asset_meta.purpose" type="text" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-foreground focus:border-emerald-500 focus:outline-none"></div>
              </div>
              <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div><label class="mb-1 block text-muted-foreground">{{ t('assetMetaSshAlias') }}</label><input v-model.trim="form.asset_meta.ssh_alias" type="text" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-foreground focus:border-emerald-500 focus:outline-none"></div>
                <div><label class="mb-1 block text-muted-foreground">{{ t('assetMetaSshHost') }}</label><input v-model.trim="form.asset_meta.ssh_host" type="text" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-foreground focus:border-emerald-500 focus:outline-none"></div>
                <div><label class="mb-1 block text-muted-foreground">{{ t('assetMetaSshPort') }}</label><input v-model.number="form.asset_meta.ssh_port" type="number" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-foreground focus:border-emerald-500 focus:outline-none"></div>
                <div><label class="mb-1 block text-muted-foreground">{{ t('assetMetaSshUser') }}</label><input v-model.trim="form.asset_meta.ssh_user" type="text" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-foreground focus:border-emerald-500 focus:outline-none"></div>
              </div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div><label class="mb-1 block text-muted-foreground">{{ t('assetMetaPanelUrl') }}</label><input v-model.trim="form.asset_meta.panel_url" type="url" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-foreground focus:border-emerald-500 focus:outline-none"></div>
                <div><label class="mb-1 block text-muted-foreground">{{ t('assetMetaRenewalUrl') }}</label><input v-model.trim="form.asset_meta.renewal_url" type="url" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-foreground focus:border-emerald-500 focus:outline-none"></div>
              </div>
              <div>
                <label class="mb-1 block text-muted-foreground">{{ t('assetMetaExtraJson') }}</label>
                <textarea v-model="extraJsonText" rows="2" placeholder='{"rack":"TYO-2"}' class="w-full rounded-lg border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground focus:outline-none" :class="extraJsonInvalid ? 'border-rose-500' : 'border-input focus:border-emerald-500'" />
              </div>
            </div>
          </div>

          <!-- Collapsible Per-Node DDNS Section (Manual FQDN Only) -->
          <div class="rounded-xl border border-border/70 bg-muted/20">
            <button type="button" class="flex w-full items-center justify-between px-3.5 py-2.5 text-left font-semibold text-foreground" @click="ddnsOpen = !ddnsOpen">
              <span class="flex items-center gap-1.5">
                <Icon :icon="ddnsOpen ? 'tabler:chevron-down' : 'tabler:chevron-right'" width="15" height="15" />
                <span>{{ t('ddnsQuickTitle') }}</span>
              </span>
              <span class="font-mono text-[11px] font-normal text-muted-foreground">{{ ddnsForm.domain || t('ddnsUnbound') }}</span>
            </button>
            <div v-if="ddnsOpen" class="space-y-3 border-t border-border/60 px-3.5 py-3">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div class="sm:col-span-2">
                  <label class="mb-1 block text-muted-foreground">{{ t('ddnsDomainLabel') }}</label>
                  <input v-model.trim="ddnsForm.domain" type="text" :placeholder="t('ddnsDomainPlaceholder')" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
                </div>
                <div>
                  <label class="mb-1 block text-muted-foreground">{{ t('ddnsRecordTypeLabel') }}</label>
                  <select v-model="ddnsForm.record_types" class="h-8 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none">
                    <option value="A">A</option>
                    <option value="AAAA">AAAA</option>
                    <option value="both">A + AAAA</option>
                  </select>
                </div>
              </div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label class="mb-1 block text-muted-foreground">{{ t('ddnsTtlLabel') }}</label>
                  <select v-model.number="ddnsForm.ttl" :disabled="ddnsForm.proxied" class="h-8 w-full rounded-lg border border-input bg-background px-2 text-foreground focus:border-emerald-500 focus:outline-none disabled:opacity-50">
                    <option :value="1">Auto</option><option :value="60">60s</option><option :value="300">300s</option><option :value="600">600s</option><option :value="3600">3600s</option>
                  </select>
                </div>
                <div class="sm:col-span-2">
                  <label class="mb-1 block text-muted-foreground">{{ t('ddnsZoneOverrideLabel') }}</label>
                  <input v-model.trim="ddnsForm.zone_id" type="text" :placeholder="t('ddnsZoneOverridePlaceholder')" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
                </div>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div class="flex flex-wrap items-center gap-4">
                  <label class="flex cursor-pointer items-center gap-2 text-foreground"><input v-model="ddnsForm.enabled" type="checkbox" class="accent-emerald-600"><span>{{ t('ddnsEnabledLabel') }}</span></label>
                  <label class="flex cursor-pointer items-center gap-2 text-foreground"><input v-model="ddnsForm.proxied" type="checkbox" class="accent-emerald-600"><span>{{ t('ddnsProxyLabel') }}</span></label>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" :disabled="Boolean(ddnsBusy)" class="h-7 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50" @click="saveDdns({ syncAfter: false })">
                    {{ ddnsBusy === 'save' ? '...' : t('ddnsSaveOnly') }}
                  </button>
                  <button type="button" :disabled="Boolean(ddnsBusy) || !ddnsForm.domain.trim()" class="h-7 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950" @click="saveDdns({ syncAfter: true })">
                    {{ ddnsBusy === 'sync' ? '...' : t('ddnsSaveAndSync') }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <p v-if="errorMsg" class="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
            {{ errorMsg }}
          </p>
        </div>

        <div class="flex shrink-0 items-center justify-end gap-2 border-t border-border/70 px-5 py-3">
          <button type="button" class="h-8 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-muted" @click="emit('close')">
            {{ t('cancelBtn') }}
          </button>
          <button
            type="button"
            :disabled="saving || !form.name.trim() || extraJsonInvalid"
            class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
            @click="submit"
          >
            <Icon v-if="saving" icon="tabler:loader-2" width="14" height="14" class="animate-spin" />
            <span>{{ t('saveBtn') }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
