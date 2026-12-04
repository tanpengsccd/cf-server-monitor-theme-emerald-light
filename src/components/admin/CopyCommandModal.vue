<script setup>
import { Icon } from '@iconify/vue'
import { computed, ref, watch } from 'vue'
import { copyTextToClipboard, GH_PROXY_OPTIONS } from '../../utils/adminApi.js'
import { getApiBaseByIndex } from '../../utils/config.js'
import { currentLang, t } from '../../utils/i18n.js'
import { buildCustomInstallCommand } from '../../utils/installCommand.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  server: { type: Object, default: null },
  apiSecret: { type: String, default: '' },
  siteUa: { type: String, default: 'cfsm' },
  apiIndex: { type: Number, default: 0 }
})

const emit = defineEmits(['close', 'open-edit'])

const targetOs = ref('linux')
const installMode = ref('current-user')
const ghProxy = ref('')
const version = ref('')
const instance = ref('')
const copied = ref(false)

watch(() => props.open, (isOpen) => {
  if (!isOpen) return
  targetOs.value = 'linux'
  installMode.value = 'current-user'
  ghProxy.value = ''
  version.value = ''
  instance.value = ''
  copied.value = false
})

const installCommand = computed(() => {
  if (!props.server) return ''
  const ua = String(props.siteUa || '').trim()
  return buildCustomInstallCommand({
    host: getApiBaseByIndex(props.apiIndex),
    targetOs: targetOs.value,
    installMode: installMode.value,
    ghProxy: ghProxy.value,
    version: version.value,
    instance: instance.value,
    autoUpdate: Boolean(props.server.auto_update === 1 || props.server.auto_update === '1' || props.server.auto_update === true),
    serverId: props.server.id,
    secret: props.apiSecret,
    ua: ua && ua !== 'cfsm' ? ua : ''
  })
})

const copyCmd = async () => {
  if (await copyTextToClipboard(installCommand.value)) {
    copied.value = true
    setTimeout(() => { copied.value = false }, 1600)
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open && server" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[3px]" @click.self="emit('close')">
      <div class="w-full max-w-2xl rounded-2xl border border-border bg-card shadow-2xl">
        <div class="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
          <div>
            <h3 class="text-sm font-bold text-foreground">{{ t('copyCmdTitle') }} · {{ server.name }}</h3>
            <p class="mt-0.5 font-mono text-[11px] text-muted-foreground">{{ server.id }}</p>
          </div>
          <button type="button" class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted" @click="emit('close')">
            <Icon icon="tabler:x" width="16" height="16" />
          </button>
        </div>

        <div class="space-y-4 px-5 py-4 text-xs">
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('targetOsLabel') }}</label>
              <select v-model="targetOs" class="h-8 w-full rounded-lg border border-input bg-background px-2 text-foreground">
                <option value="linux">Linux / macOS</option>
                <option value="windows">Windows (PS)</option>
                <option value="docker">Docker</option>
              </select>
            </div>
            <div v-if="targetOs === 'linux'">
              <label class="mb-1 block font-medium text-foreground">{{ t('installModeLabel') }}</label>
              <select v-model="installMode" class="h-8 w-full rounded-lg border border-input bg-background px-2 text-foreground">
                <option value="current-user">{{ t('installModeCurrent') }}</option>
                <option value="cfsm-user">{{ t('installModeCfsm') }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('ghProxyLabel') }}</label>
              <select v-model="ghProxy" class="h-8 w-full rounded-lg border border-input bg-background px-2 text-foreground">
                <option v-for="o in GH_PROXY_OPTIONS" :key="o.value" :value="o.value">{{ currentLang === 'zh' ? o.labelZh : o.labelEn }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('agentVersionLabel') }}</label>
              <input v-model.trim="version" type="text" placeholder="latest" class="h-8 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-foreground">
            </div>
          </div>

          <pre class="max-h-56 overflow-x-auto rounded-xl border border-border bg-muted/60 p-3.5 font-mono text-[11px] leading-relaxed text-foreground whitespace-pre-wrap break-all">{{ installCommand }}</pre>
        </div>

        <div class="flex items-center justify-between border-t border-border/70 px-5 py-3">
          <button type="button" class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted" @click="emit('open-edit', server)">
            <Icon icon="tabler:edit" width="14" height="14" />
            <span>{{ t('editBtn') }}</span>
          </button>
          <div class="flex gap-2">
            <button type="button" class="h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted" @click="emit('close')">{{ t('cancelBtn') }}</button>
            <button type="button" class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950" @click="copyCmd">
              <Icon :icon="copied ? 'tabler:check' : 'tabler:copy'" width="14" height="14" />
              <span>{{ copied ? t('copiedBtn') : t('copyBtn') }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
