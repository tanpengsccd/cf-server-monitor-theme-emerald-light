<script setup>
import { Icon } from '@iconify/vue'
import { nextTick, reactive, ref, watch } from 'vue'
import { showAdminToast } from '../../composables/useAdminSession.js'
import { adminPost } from '../../utils/adminApi.js'
import { t } from '../../utils/i18n.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  server: { type: Object, default: null },
  apiIndex: { type: Number, default: 0 },
  autoEnable: { type: Boolean, default: false }
})

const emit = defineEmits(['close', 'updated'])

const domainInputRef = ref(null)
const busy = ref('')
const errorMsg = ref('')

const form = reactive({
  enabled: false,
  domain: '',
  record_types: 'A',
  proxied: false,
  ttl: 1,
  zone_id: ''
})

watch(
  () => [props.open, props.server, props.autoEnable],
  async ([isOpen, srv, forceEnable]) => {
    if (!isOpen || !srv) return
    errorMsg.value = ''
    const ddns = srv.ddns || {}
    form.enabled = forceEnable ? true : Boolean(ddns.enabled)
    form.domain = ddns.domain || ''
    form.record_types = ddns.record_types || 'A'
    form.proxied = Boolean(ddns.proxied)
    form.ttl = Number(ddns.ttl) || 1
    form.zone_id = ddns.zone_id || ''
    await nextTick()
    if (!form.domain) domainInputRef.value?.focus()
  },
  { immediate: true }
)

const saveConfig = async ({ syncAfter = false } = {}) => {
  if (!props.server || busy.value) return
  errorMsg.value = ''
  busy.value = syncAfter ? 'sync' : 'save'
  try {
    const saveRes = await adminPost({
      action: 'ddns_save',
      server_id: props.server.id,
      config: {
        enabled: form.enabled,
        domain: form.domain.trim(),
        record_types: form.record_types,
        proxied: form.proxied,
        ttl: Number(form.ttl) || 1,
        zone_id: form.zone_id.trim()
      }
    }, props.apiIndex)

    if (saveRes.error) {
      errorMsg.value = saveRes.error
      return
    }

    let nextConfig = saveRes.data?.config || { ...form }

    if (syncAfter) {
      const syncRes = await adminPost({
        action: 'ddns_sync',
        server_id: props.server.id,
        force: true
      }, props.apiIndex)
      const first = syncRes.data?.results?.[0]
      if (syncRes.error || !first?.ok) {
        errorMsg.value = first?.error || syncRes.error || 'Sync failed'
        emit('updated', { serverId: props.server.id, refresh: true })
        return
      }
      showAdminToast(`${props.server.name}: ${first.comment || t('ddnsSyncSuccessToast')}`, 'success')
      emit('updated', { serverId: props.server.id, refresh: true })
      emit('close')
      return
    }

    showAdminToast(`${props.server.name}: ${t('ddnsSavedToast')}`, 'success')
    emit('updated', { serverId: props.server.id, config: nextConfig, refresh: true })
    emit('close')
  } finally {
    busy.value = ''
  }
}

const formatTime = (ms) => {
  if (!ms) return ''
  const d = new Date(Number(ms))
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString()
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && server"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[3px]"
      @click.self="emit('close')"
    >
      <div class="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl">
        <div class="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
          <div class="min-w-0">
            <h3 class="truncate text-sm font-bold text-foreground">{{ t('ddnsQuickTitle') }}</h3>
            <p class="mt-0.5 truncate text-xs text-muted-foreground">
              {{ server.name }}
              <span v-if="server.ip_v4 && server.ip_v4 !== '0'" class="ml-1.5 font-mono text-[11px]">v4: {{ server.ip_v4 }}</span>
              <span v-if="server.ip_v6 && server.ip_v6 !== '0'" class="ml-1.5 font-mono text-[11px]">v6: {{ server.ip_v6 }}</span>
            </p>
          </div>
          <button
            type="button"
            class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            @click="emit('close')"
          >
            <Icon icon="tabler:x" width="16" height="16" />
          </button>
        </div>

        <div class="space-y-4 px-5 py-4 text-xs">
          <!-- Enable switch -->
          <div class="flex items-center justify-between rounded-xl border border-border/70 bg-muted/35 px-3.5 py-2.5">
            <span class="font-medium text-foreground">{{ t('ddnsEnabledLabel') }}</span>
            <button
              type="button"
              role="switch"
              :aria-checked="form.enabled"
              class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
              :class="form.enabled ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-muted-foreground/30'"
              @click="form.enabled = !form.enabled"
            >
              <span
                class="inline-block size-3.5 rounded-full bg-white shadow-xs transition-transform"
                :class="form.enabled ? 'translate-x-4.5' : 'translate-x-1'"
              />
            </button>
          </div>

          <!-- Domain FQDN (Manual Input Only — No CMDB Import) -->
          <div>
            <label class="mb-1.5 block font-medium text-foreground">{{ t('ddnsDomainLabel') }}</label>
            <input
              ref="domainInputRef"
              v-model.trim="form.domain"
              type="text"
              autocomplete="off"
              :placeholder="t('ddnsDomainPlaceholder')"
              class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="mb-1.5 block font-medium text-foreground">{{ t('ddnsRecordTypeLabel') }}</label>
              <select
                v-model="form.record_types"
                class="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground focus:border-emerald-500 focus:outline-none"
              >
                <option value="A">A (IPv4)</option>
                <option value="AAAA">AAAA (IPv6)</option>
                <option value="both">A + AAAA</option>
              </select>
            </div>
            <div>
              <label class="mb-1.5 block font-medium text-foreground">{{ t('ddnsTtlLabel') }}</label>
              <select
                v-model.number="form.ttl"
                :disabled="form.proxied"
                class="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground focus:border-emerald-500 focus:outline-none disabled:opacity-50"
              >
                <option :value="1">Auto</option>
                <option :value="60">60s</option>
                <option :value="300">300s</option>
                <option :value="600">600s</option>
                <option :value="3600">3600s</option>
              </select>
            </div>
          </div>

          <label class="flex cursor-pointer items-center gap-2 text-foreground">
            <input v-model="form.proxied" type="checkbox" class="size-4 rounded border-input accent-emerald-600">
            <span>{{ t('ddnsProxyLabel') }}</span>
          </label>

          <div>
            <label class="mb-1.5 block font-medium text-foreground">{{ t('ddnsZoneOverrideLabel') }}</label>
            <input
              v-model.trim="form.zone_id"
              type="text"
              autocomplete="off"
              :placeholder="t('ddnsZoneOverridePlaceholder')"
              class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:border-emerald-500 focus:outline-none"
            >
          </div>

          <!-- Last sync telemetry -->
          <div
            v-if="server.ddns?.last_status || server.ddns?.last_error"
            class="rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-medium text-foreground">
                {{ server.ddns.last_status === 'error' ? t('ddnsError') : t('ddnsSynced') }}
                <span v-if="server.ddns.last_trigger" class="ml-1 opacity-75">({{ server.ddns.last_trigger }})</span>
              </span>
              <span v-if="server.ddns.last_synced_at" class="font-mono">{{ formatTime(server.ddns.last_synced_at) }}</span>
            </div>
            <p v-if="server.ddns.last_error" class="mt-1 break-all text-rose-500">{{ server.ddns.last_error }}</p>
          </div>

          <p v-if="errorMsg" class="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
            {{ errorMsg }}
          </p>
        </div>

        <div class="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-3">
          <button
            type="button"
            class="h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted"
            @click="emit('close')"
          >
            {{ t('cancelBtn') }}
          </button>
          <button
            type="button"
            :disabled="Boolean(busy)"
            class="h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
            @click="saveConfig({ syncAfter: false })"
          >
            {{ busy === 'save' ? '...' : t('ddnsSaveOnly') }}
          </button>
          <button
            type="button"
            :disabled="Boolean(busy) || !form.domain.trim()"
            class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            @click="saveConfig({ syncAfter: true })"
          >
            <Icon v-if="busy === 'sync'" icon="tabler:loader-2" width="14" height="14" class="animate-spin" />
            <span>{{ t('ddnsSaveAndSync') }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
