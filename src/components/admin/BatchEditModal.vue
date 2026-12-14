<script setup>
import { Icon } from '@iconify/vue'
import { computed, reactive, ref, watch } from 'vue'
import { showAdminToast } from '../../composables/useAdminSession.js'
import { adminPost, BILLING_CYCLES, CURRENCY_OPTIONS, normalizeBillingCycle } from '../../utils/adminApi.js'
import { currentLang, t } from '../../utils/i18n.js'
import SegmentedControl from './SegmentedControl.vue'

const CONNECTION_MODE_OPTIONS = [
  { value: 'auto', label: 'Auto (WS)' },
  { value: 'http', label: 'HTTP' }
]

const REPORT_INTERVAL_OPTIONS = [
  { value: 30, label: '30s' },
  { value: 60, label: '60s' },
  { value: 120, label: '120s' },
  { value: 180, label: '180s' }
]

const props = defineProps({
  open: { type: Boolean, default: false },
  servers: { type: Array, default: () => [] },
  apiIndex: { type: Number, default: 0 }
})

const emit = defineEmits(['close', 'saved'])

const saving = ref(false)
const errorMsg = ref('')

const enabled = reactive({
  server_group: false,
  tags: false,
  currency: false,
  billing_cycle: false,
  auto_renewal: false,
  auto_update: false,
  is_hidden: false,
  connection_mode: false,
  report_interval: false,
  traffic_overage_action: false
})

const values = reactive({
  server_group: 'Default',
  tags: '',
  currency: '$',
  billing_cycle: 'month',
  auto_renewal: false,
  auto_update: false,
  is_hidden: false,
  connection_mode: 'auto',
  report_interval: 60,
  traffic_overage_action: 'none',
  traffic_throttle_kbps: ''
})

const overageOptions = computed(() => [
  { value: 'none', label: t('serverTrafficOverageNone') },
  { value: 'throttle', label: t('serverTrafficOverageThrottle') },
  { value: 'shutdown', label: t('serverTrafficOverageShutdown') }
])

watch(() => values.traffic_overage_action, (next) => {
  if (next !== 'throttle') values.traffic_throttle_kbps = ''
})

watch(() => props.open, (isOpen) => {
  if (!isOpen) return
  errorMsg.value = ''
  for (const k of Object.keys(enabled)) enabled[k] = false
})

const submit = async () => {
  const activeKeys = Object.keys(enabled).filter(k => enabled[k])
  if (activeKeys.length === 0 || props.servers.length === 0 || saving.value) return
  const site = props.apiIndex
  const targets = [...props.servers]
  if (targets.some(s => !s._adminHydrated || s.apiIndex !== site || s._key !== `${site}:${s.id}`)) return
  saving.value = true
  errorMsg.value = ''
  try {
    let okCount = 0
    for (const srv of targets) {
      if (!props.open || props.apiIndex !== site) return
      const payload = {
        action: 'edit',
        id: srv.id,
        name: srv.name || '',
        server_group: srv.server_group || 'Default',
        region: srv.region || '',
        tags: srv.tags || '',
        note: srv.note || '',
        price: srv.price ?? '',
        billing_cycle: normalizeBillingCycle(srv.billing_cycle),
        auto_renewal: srv.auto_renewal ? 1 : 0,
        currency: srv.currency || '$',
        expire_date: srv.expire_date || '',
        traffic_limit: srv.traffic_limit ?? '',
        traffic_calc_type: srv.traffic_calc_type || 'total',
        traffic_alert_percent: srv.traffic_alert_percent ?? null,
        traffic_overage_action: srv.traffic_overage_action || 'none',
        traffic_throttle_kbps: srv.traffic_throttle_kbps ?? null,
        interface: srv.interface || '',
        reset_day: srv.reset_day ?? 1,
        collect_interval: srv.collect_interval ?? 0,
        report_interval: srv.report_interval ?? 60,
        wss_report_interval: srv.wss_report_interval ?? 2,
        connection_mode: srv.connection_mode || 'auto',
        ping_mode: srv.ping_mode || 'tcp',
        auto_update: srv.auto_update ? 1 : 0,
        custom_ct: srv.custom_ct ?? '',
        custom_cu: srv.custom_cu ?? '',
        custom_cm: srv.custom_cm ?? '',
        custom_bd: srv.custom_bd ?? '',
        node_1: srv.node_1 ?? '',
        node_2: srv.node_2 ?? '',
        node_3: srv.node_3 ?? '',
        node_4: srv.node_4 ?? '',
        rx_correction: srv.rx_correction ?? null,
        tx_correction: srv.tx_correction ?? null,
        offline_notify_disabled: srv.offline_notify_disabled ? 1 : 0,
        is_hidden: srv.is_hidden ? 1 : 0
      }
      for (const k of activeKeys) {
        if (k === 'auto_renewal' || k === 'auto_update' || k === 'is_hidden') {
          payload[k] = values[k] ? 1 : 0
        } else if (k === 'traffic_overage_action') {
          payload.traffic_overage_action = values.traffic_overage_action
          payload.traffic_throttle_kbps =
            values.traffic_overage_action === 'throttle' && String(values.traffic_throttle_kbps).trim() !== ''
              ? Math.max(1, Math.round(Number(values.traffic_throttle_kbps)))
              : null
        } else {
          payload[k] = values[k]
        }
      }
      const res = await adminPost(payload, site)
      if (!res.error) okCount++
    }
    if (site !== props.apiIndex) return
    showAdminToast(`${okCount}/${targets.length} ✓`, 'success')
    emit('saved')
    emit('close')
  } catch (e) {
    errorMsg.value = e?.message || 'Batch edit failed'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[3px]" @click.self="emit('close')">
      <div class="w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl">
        <div class="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
          <div>
            <h3 class="text-sm font-bold text-foreground">{{ t('batchEditTitle') }} ({{ servers.length }})</h3>
            <p class="mt-0.5 text-[11px] text-muted-foreground">{{ t('batchEditTip') }}</p>
          </div>
          <button type="button" class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted" @click="emit('close')">
            <Icon icon="tabler:x" width="16" height="16" />
          </button>
        </div>

        <div class="max-h-[68vh] supports-[height:100dvh]:max-h-[68dvh] space-y-3 overflow-y-auto px-5 py-4 text-xs">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div class="rounded-xl border border-border/70 p-3">
              <label class="mb-1.5 flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input v-model="enabled.server_group" type="checkbox" class="accent-emerald-600">
                <span>{{ t('serverGroupLabel') }}</span>
              </label>
              <input v-model="values.server_group" :disabled="!enabled.server_group" type="text" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-foreground disabled:opacity-45">
            </div>

            <div class="rounded-xl border border-border/70 p-3">
              <label class="mb-1.5 flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input v-model="enabled.tags" type="checkbox" class="accent-emerald-600">
                <span>{{ t('serverTagsLabel') }}</span>
              </label>
              <input v-model="values.tags" :disabled="!enabled.tags" type="text" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-foreground disabled:opacity-45">
            </div>

            <div class="rounded-xl border border-border/70 p-3">
              <label class="mb-1.5 flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input v-model="enabled.currency" type="checkbox" class="accent-emerald-600">
                <span>{{ t('serverCurrencyLabel') }}</span>
              </label>
              <select v-model="values.currency" :disabled="!enabled.currency" class="cf-select h-8 w-full rounded-lg border border-input bg-background pl-2 text-foreground disabled:opacity-45">
                <option v-for="c in CURRENCY_OPTIONS" :key="c.symbol" :value="c.symbol">{{ c.symbol }} {{ currentLang === 'zh' ? c.nameZh : c.nameEn }}</option>
              </select>
            </div>

            <div class="rounded-xl border border-border/70 p-3">
              <label class="mb-1.5 flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input v-model="enabled.billing_cycle" type="checkbox" class="accent-emerald-600">
                <span>{{ t('serverBillingCycleLabel') }}</span>
              </label>
              <select v-model="values.billing_cycle" :disabled="!enabled.billing_cycle" class="cf-select h-8 w-full rounded-lg border border-input bg-background pl-2 text-foreground disabled:opacity-45">
                <option v-for="b in BILLING_CYCLES" :key="b.value" :value="b.value">{{ currentLang === 'zh' ? b.labelZh : b.labelEn }}</option>
              </select>
            </div>

            <div class="rounded-xl border border-border/70 p-3">
              <label class="mb-1.5 flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input v-model="enabled.connection_mode" type="checkbox" class="accent-emerald-600">
                <span>{{ t('serverConnectionModeLabel') }}</span>
              </label>
              <SegmentedControl v-model="values.connection_mode" :options="CONNECTION_MODE_OPTIONS" :disabled="!enabled.connection_mode" size="sm" />
            </div>

            <div class="rounded-xl border border-border/70 p-3">
              <label class="mb-1.5 flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input v-model="enabled.report_interval" type="checkbox" class="accent-emerald-600">
                <span>{{ t('serverReportIntervalLabel') }}</span>
              </label>
              <SegmentedControl v-model="values.report_interval" :options="REPORT_INTERVAL_OPTIONS" :disabled="!enabled.report_interval" size="sm" />
            </div>

            <div class="rounded-xl border border-border/70 p-3 sm:col-span-2">
              <label class="mb-1.5 flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input v-model="enabled.traffic_overage_action" type="checkbox" class="accent-emerald-600">
                <span>{{ t('serverTrafficOverageLabel') }}</span>
              </label>
              <SegmentedControl v-model="values.traffic_overage_action" :options="overageOptions" :disabled="!enabled.traffic_overage_action" size="sm" />
              <div v-if="enabled.traffic_overage_action && values.traffic_overage_action === 'throttle'" class="mt-2 flex items-center gap-2">
                <label class="shrink-0 text-[11px] text-muted-foreground">{{ t('serverTrafficThrottleKbpsLabel') }}</label>
                <input
                  v-model="values.traffic_throttle_kbps"
                  type="number"
                  min="1"
                  max="100000000"
                  step="1"
                  :placeholder="t('serverTrafficThrottlePlaceholder')"
                  class="h-8 w-full max-w-[220px] rounded-lg border border-input bg-background px-2.5 font-mono text-foreground"
                >
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div class="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <label class="flex items-center gap-1.5"><input v-model="enabled.auto_renewal" type="checkbox" class="accent-emerald-600"><span>{{ t('serverAutoRenewal') }}</span></label>
              <input v-model="values.auto_renewal" :disabled="!enabled.auto_renewal" type="checkbox" class="accent-emerald-600">
            </div>
            <div class="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <label class="flex items-center gap-1.5"><input v-model="enabled.auto_update" type="checkbox" class="accent-emerald-600"><span>{{ t('serverAutoUpdate') }}</span></label>
              <input v-model="values.auto_update" :disabled="!enabled.auto_update" type="checkbox" class="accent-emerald-600">
            </div>
            <div class="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <label class="flex items-center gap-1.5"><input v-model="enabled.is_hidden" type="checkbox" class="accent-emerald-600"><span>{{ t('serverHidden') }}</span></label>
              <input v-model="values.is_hidden" :disabled="!enabled.is_hidden" type="checkbox" class="accent-emerald-600">
            </div>
          </div>

          <p v-if="errorMsg" class="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-500">{{ errorMsg }}</p>
        </div>

        <div class="flex justify-end gap-2 border-t border-border/70 px-5 py-3">
          <button type="button" class="h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted" @click="emit('close')">{{ t('cancelBtn') }}</button>
          <button type="button" :disabled="saving" class="h-8 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950" @click="submit">
            {{ saving ? '...' : t('saveBtn') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
