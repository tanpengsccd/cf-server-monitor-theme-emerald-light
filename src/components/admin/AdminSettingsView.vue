<script setup>
import { Icon } from '@iconify/vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { showAdminToast, useAdminSession } from '../../composables/useAdminSession.js'
import {
  adminPost,
  saveChangedSettings,
  adminUploadImage,
  buildCloudflareTokenTemplateUrl,
  buildCloudflareTurnstileDashboardUrl
} from '../../utils/adminApi.js'
import SecurityCenter from './SecurityCenter.vue'
import { changedSettings, securityForm } from './securitySettings.js'
import { getApiBaseByIndex } from '../../utils/config.js'
import { currentLang, t } from '../../utils/i18n.js'
import LockedControlGuard from './LockedControlGuard.vue'
import SegmentedControl from './SegmentedControl.vue'

const props = defineProps({
  apiIndex: { type: Number, default: 0 }
})

const emit = defineEmits(['go-servers', 'settings-loaded'])

const { activeSettingsSection, adminGlobalDdnsEnabled, highlightedSettingId } = useAdminSession()

const baseline = shallowRef(null)
const security = reactive(securityForm({}))
const panel = new URL(getApiBaseByIndex(props.apiIndex) || (typeof window !== 'undefined' ? window.location.origin : 'https://localhost')).hostname
let disposed = false
onBeforeUnmount(() => { disposed = true })
const loading = ref(true)
const saving = ref(false)
const testingDdns = ref(false)
const ddnsTestStatus = ref(null) // { ok, text }
const settingUpTurnstile = ref(false)
const turnstileSetupStatus = ref(null) // { ok, text, needPermission }
const turnstileDomain = ref(typeof window !== 'undefined' ? String(window.location?.hostname || '').trim() : '')
const turnstileMode = ref('managed')
const testingNotify = ref(false)
const d1Loading = ref(false)
const d1Usage = ref(null) // { today: {...}, yesterday: {...} }
const changePassword = ref(false)
const tgChannelEnabled = ref(false)
const passkeys = ref([])
const passkeyName = ref('')
const passkeyBusy = ref(false)
const passkeySupported = computed(() =>
  typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined'
)

const secretVisible = reactive({
  cfToken: false,
  tgToken: false,
  turnstileSecret: false,
  jwtSecret: false,
  appPassword: false,
  password: false
})

const form = reactive({
  site_title: '',
  display_mode: 'table',
  preferred_theme: 'auto',
  default_language: 'auto',
  admin_theme: 'follow',
  custom_bg: '',
  custom_bg_mobile: '',
  favicon: '',
  custom_head: '',
  custom_script: '',
  theme_options: '{}',
  csp_static: '',
  csp_api: '',
  csp_frame_ancestors: '',
  csp_admin_frame_ancestors: '',
  is_public: true,
  auto_discovery: false,
  show_price: true,
  show_expire: true,
  show_tf: true,
  show_three_net_details: true,
  wss_report_enabled: true,
  frontend_ws_timeout_minutes: 0,
  long_history_points: 120,
  notification_timezone: 'Asia/Shanghai',
  // Notifications
  tg_notify: '0',
  tg_bot_token: '',
  tg_chat_id: '',
  notification_language: 'zh',
  expire_reminder: '0',
  expire_notification_time: '12',
  traffic_alert_threshold: 80,
  notification_webhook_enabled: false,
  notification_webhook_url: '',
  notification_webhook_method: 'POST',
  notification_webhook_format: 'json',
  notification_webhook_headers: '',
  notification_webhook_body: '',
  notification_template: '',
  // Cloudflare & Unified DDNS
  cloudflare_account_id: '',
  cloudflare_token: '',
  cf_dns_enabled: false,
  cf_dns_notify: true,
  cf_dns_zone_id: '',
  // Security & Login
  username: '',
  password_configured: false,
  password: '',
  confirm_password: '',
  jwt_secret: '',
  turnstile_enabled: false,
  turnstile_login_enabled: false,
  turnstile_site_key: '',
  turnstile_secret_key: '',
  ua: 'cfsm',
  app_password: '',
  // Ping Nodes
  custom_ct_name: '电信', custom_ct: '',
  custom_cu_name: '联通', custom_cu: '',
  custom_cm_name: '移动', custom_cm: '',
  custom_bd_name: 'BGP', custom_bd: '',
  node_1_name: 'Node 1', node_1: '',
  node_2_name: 'Node 2', node_2: '',
  node_3_name: 'Node 3', node_3: '',
  node_4_name: 'Node 4', node_4: ''
})

// ==================== DEPENDENCY COMPUTEDS ====================
const hasCfToken = computed(() => Boolean(String(form.cloudflare_token || '').trim()))
const hasCfAccountId = computed(() => Boolean(String(form.cloudflare_account_id || '').trim()))
const canQueryQuota = computed(() => hasCfToken.value && hasCfAccountId.value)

const cfTokenTemplateUrl = computed(() =>
  buildCloudflareTokenTemplateUrl({
    accountId: form.cloudflare_account_id,
    name: 'CFSM'
  })
)

const cfTurnstileDashboardUrl = computed(() =>
  buildCloudflareTurnstileDashboardUrl(form.cloudflare_account_id)
)

const turnstileModeHint = computed(() => {
  if (turnstileMode.value === 'non-interactive') return t('cfTurnstileModeNonInteractiveDesc')
  if (turnstileMode.value === 'invisible') return t('cfTurnstileModeInvisibleDesc')
  return t('cfTurnstileModeManagedDesc')
})

// Mutually exclusive 3-state protection scope mapped cleanly onto backend booleans:
// 'off' -> neither, 'login' -> login-only (recommended), 'global' -> full site + login
const turnstileScope = computed({
  get: () => {
    if (form.turnstile_enabled) return 'global'
    if (form.turnstile_login_enabled) return 'login'
    return 'off'
  },
  set: (val) => {
    if (val === 'global') {
      form.turnstile_enabled = true
      form.turnstile_login_enabled = true
    } else if (val === 'login') {
      form.turnstile_enabled = false
      form.turnstile_login_enabled = true
    } else {
      form.turnstile_enabled = false
      form.turnstile_login_enabled = false
    }
  }
})

const turnstileScopeHint = computed(() => {
  if (turnstileScope.value === 'global') return t('cfTurnstileGlobalSub')
  if (turnstileScope.value === 'login') return t('cfTurnstileLoginSub')
  return t('cfTurnstileScopeOffSub')
})

const isTgChannelReady = computed(() => {
  if (!tgChannelEnabled.value) return false
  const tok = String(form.tg_bot_token || '').trim()
  if (!tok) return false
  if (tok.toLowerCase().startsWith('smtp://')) return true
  return Boolean(String(form.tg_chat_id || '').trim())
})

const isWebhookChannelReady = computed(() =>
  Boolean(form.notification_webhook_enabled && String(form.notification_webhook_url || '').trim())
)

const hasConfiguredNotificationChannel = computed(() =>
  isTgChannelReady.value || isWebhookChannelReady.value
)

const expireReminderEnabled = computed(() => Number(form.expire_reminder) > 0)
const hasTurnstileKeys = computed(() =>
  Boolean(String(form.turnstile_site_key || '').trim() && String(form.turnstile_secret_key || '').trim())
)

const highlightRing = (id) =>
  highlightedSettingId.value === id
    ? 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-background transition-shadow duration-300'
    : ''

// ==================== QUOTA FORMATTING (Fixes "-" bug cleanly!) ====================
const QUOTA_LIMITS = {
  rowsRead: 5_000_000,
  rowsWritten: 100_000,
  workersRequests: 100_000,
  durableObjectsRequests: 100_000,
  durableObjectsDuration: 13_000
}

const formatQuotaNum = (val, decimals = 0) => {
  const n = Number(val)
  if (!Number.isFinite(n)) return '0'
  return n.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })
}

const calcQuotaPct = (val, limit) => {
  const n = Number(val) || 0
  if (!limit) return 0
  return Math.max(0, (n / limit) * 100)
}

const quotaBarTone = (pct) => {
  if (pct >= 90) return 'bg-rose-500'
  if (pct >= 70) return 'bg-amber-500'
  return 'bg-emerald-600 dark:bg-emerald-500'
}

const buildQuotaRows = (bucket) => {
  if (!bucket || typeof bucket !== 'object') return []
  return [
    {
      key: 'rowsRead',
      label: t('cfQuotaD1Read'),
      usedText: formatQuotaNum(bucket.rowsRead),
      limitText: formatQuotaNum(QUOTA_LIMITS.rowsRead),
      pct: calcQuotaPct(bucket.rowsRead, QUOTA_LIMITS.rowsRead)
    },
    {
      key: 'rowsWritten',
      label: t('cfQuotaD1Write'),
      usedText: formatQuotaNum(bucket.rowsWritten),
      limitText: formatQuotaNum(QUOTA_LIMITS.rowsWritten),
      pct: calcQuotaPct(bucket.rowsWritten, QUOTA_LIMITS.rowsWritten)
    },
    {
      key: 'workersRequests',
      label: t('cfQuotaWorkersReq'),
      usedText: formatQuotaNum(bucket.workersRequests),
      limitText: formatQuotaNum(QUOTA_LIMITS.workersRequests),
      pct: calcQuotaPct(bucket.workersRequests, QUOTA_LIMITS.workersRequests)
    },
    {
      key: 'durableObjectsRequests',
      label: t('cfQuotaDoReq'),
      usedText: formatQuotaNum(bucket.durableObjectsRequests),
      limitText: formatQuotaNum(QUOTA_LIMITS.durableObjectsRequests),
      pct: calcQuotaPct(bucket.durableObjectsRequests, QUOTA_LIMITS.durableObjectsRequests)
    },
    {
      key: 'durableObjectsDuration',
      label: t('cfQuotaDoDuration'),
      usedText: formatQuotaNum(bucket.durableObjectsDuration, 1),
      limitText: `${formatQuotaNum(QUOTA_LIMITS.durableObjectsDuration)} GB-s`,
      pct: calcQuotaPct(bucket.durableObjectsDuration, QUOTA_LIMITS.durableObjectsDuration)
    }
  ]
}

const todayQuotaRows = computed(() => buildQuotaRows(d1Usage.value?.today))
const yesterdayQuotaRows = computed(() => buildQuotaRows(d1Usage.value?.yesterday))

const isTrue = (v) => v === true || v === 'true' || v === 1 || v === '1'

const loadSettings = async () => {
  if (disposed) return
  loading.value = true
  try {
    const res = await adminPost({ action: 'get_settings' }, props.apiIndex)
    if (disposed) return
    if (res.error || !res.data?.settings) {
      showAdminToast(res.error || 'Failed to load settings', 'error')
      return
    }
    const s = res.data.settings
    Object.assign(security, securityForm(s))
    form.site_title = s.site_title || ''
    form.display_mode = s.display_mode || 'table'
    form.preferred_theme = s.preferred_theme || 'auto'
    form.default_language = s.default_language || 'auto'
    form.admin_theme = s.admin_theme || 'builtin'
    form.custom_bg = s.custom_bg || ''
    form.custom_bg_mobile = s.custom_bg_mobile || ''
    form.favicon = s.favicon || ''
    form.custom_head = s.custom_head || ''
    form.custom_script = s.custom_script || ''
    form.theme_options = typeof s.theme_options === 'string'
      ? s.theme_options
      : JSON.stringify(s.theme_options || {}, null, 2)
    form.csp_static = s.csp_static || ''
    form.csp_api = s.csp_api || ''
    form.csp_frame_ancestors = s.csp_frame_ancestors || ''
    form.csp_admin_frame_ancestors = s.csp_admin_frame_ancestors || ''
    form.is_public = s.is_public !== 'false' && s.is_public !== false
    form.auto_discovery = isTrue(s.auto_discovery)
    form.show_price = s.show_price !== 'false' && s.show_price !== false
    form.show_expire = s.show_expire !== 'false' && s.show_expire !== false
    form.show_tf = s.show_tf !== 'false' && s.show_tf !== false
    form.show_three_net_details = isTrue(s.show_three_net_details)
    form.wss_report_enabled = isTrue(s.wss_report_enabled)
    form.frontend_ws_timeout_minutes = Number(s.frontend_ws_timeout_minutes || 0)
    form.long_history_points = Number(s.long_history_points || 120)
    form.notification_timezone = s.notification_timezone || 'Asia/Shanghai'

    form.tg_notify = String(s.tg_notify ?? '0')
    form.tg_bot_token = s.tg_bot_token || ''
    form.tg_chat_id = s.tg_chat_id || ''
    tgChannelEnabled.value = Boolean(String(s.tg_bot_token || '').trim())
    form.notification_language = s.notification_language || 'zh'
    form.expire_reminder = String(s.expire_reminder ?? '0')
    form.expire_notification_time = String(s.expire_notification_time ?? '12')
    form.traffic_alert_threshold = Number(s.traffic_alert_threshold ?? 80)
    form.notification_webhook_enabled = isTrue(s.notification_webhook_enabled)
    form.notification_webhook_url = s.notification_webhook_url || ''
    form.notification_webhook_method = s.notification_webhook_method || 'POST'
    form.notification_webhook_format = s.notification_webhook_format || 'json'
    form.notification_webhook_headers = s.notification_webhook_headers || ''
    form.notification_webhook_body = s.notification_webhook_body || ''
    form.notification_template = s.notification_template || ''

    form.cloudflare_account_id = s.cloudflare_account_id || ''
    // Unified token: prefer cloudflare_token, fall back to legacy cf_dns_token if user had only set that
    form.cloudflare_token = s.cloudflare_token || s.cf_dns_token || ''
    form.cf_dns_enabled = isTrue(s.cf_dns_enabled)
    form.cf_dns_notify = s.cf_dns_notify !== 'false' && s.cf_dns_notify !== false
    form.cf_dns_zone_id = s.cf_dns_zone_id || ''
    adminGlobalDdnsEnabled.value = form.cf_dns_enabled

    form.username = s.username || ''
    form.password_configured = Boolean(s.password_configured)
    form.password = ''
    form.confirm_password = ''
    form.jwt_secret = ''
    form.turnstile_enabled = isTrue(s.turnstile_enabled)
    form.turnstile_login_enabled = isTrue(s.turnstile_login_enabled)
    form.turnstile_site_key = s.turnstile_site_key || ''
    form.turnstile_secret_key = s.turnstile_secret_key || ''
    form.ua = s.ua || 'cfsm'
    form.app_password = s.app_password || ''

    for (const k of ['custom_ct', 'custom_cu', 'custom_cm', 'custom_bd', 'node_1', 'node_2', 'node_3', 'node_4']) {
      form[k] = s[k] || ''
      form[`${k}_name`] = s[`${k}_name`] || form[`${k}_name`]
    }

    changePassword.value = !form.password_configured
    baseline.value = serializeSettings()
    emit('settings-loaded', { settings: s, apiSecret: res.data.api_secret || '' })
  } finally {
    loading.value = false
  }
}

const loadPasskeys = async () => {
  const res = await adminPost({ action: 'passkey_list' }, props.apiIndex)
  if (!res.error && Array.isArray(res.data?.passkeys)) {
    passkeys.value = res.data.passkeys
  }
}

const registerPasskey = async () => {
  if (passkeyBusy.value || !passkeySupported.value) return
  passkeyBusy.value = true
  try {
    const { startRegistration } = await import('@simplewebauthn/browser')
    const optRes = await adminPost({ action: 'passkey_register_options' }, props.apiIndex)
    if (optRes.error || !optRes.data?.options) {
      showAdminToast(optRes.error || 'Failed to prepare Passkey', 'error')
      return
    }
    const credential = await startRegistration({ optionsJSON: optRes.data.options })
    const verifyRes = await adminPost({
      action: 'passkey_register_verify',
      challenge_id: optRes.data.challenge_id,
      name: passkeyName.value.trim() || 'Passkey',
      credential
    }, props.apiIndex)
    if (verifyRes.error) {
      showAdminToast(verifyRes.error, 'error')
      return
    }
    passkeyName.value = ''
    showAdminToast('Passkey ✓', 'success')
    await loadPasskeys()
  } catch (err) {
    if (err?.name !== 'AbortError') showAdminToast(err?.message || 'Passkey failed', 'error')
  } finally {
    passkeyBusy.value = false
  }
}

const deletePasskey = async (id) => {
  if (passkeyBusy.value) return
  passkeyBusy.value = true
  try {
    const res = await adminPost({ action: 'passkey_delete', id }, props.apiIndex)
    if (res.error) showAdminToast(res.error, 'error')
    else await loadPasskeys()
  } finally {
    passkeyBusy.value = false
  }
}

const handleUpload = async (event, field, type) => {
  const file = event?.target?.files?.[0]
  if (!file) return
  const res = await adminUploadImage(file, type, props.apiIndex)
  if (res.error || !res.data?.url) {
    showAdminToast(res.error || 'Upload failed', 'error')
    return
  }
  form[field] = res.data.url
  showAdminToast('Uploaded ✓', 'success')
}

const queryD1 = async () => {
  if (d1Loading.value || !canQueryQuota.value) return
  d1Loading.value = true
  try {
    const res = await adminPost({
      action: 'd1_usage',
      cloudflare_account_id: form.cloudflare_account_id.trim(),
      cloudflare_token: form.cloudflare_token.trim()
    }, props.apiIndex)
    if (res.error || !res.data?.usage) {
      showAdminToast(res.error || 'Quota query failed', 'error')
      return
    }
    d1Usage.value = res.data.usage
  } finally {
    d1Loading.value = false
  }
}

const testDdns = async () => {
  if (testingDdns.value || !hasCfToken.value) return
  testingDdns.value = true
  ddnsTestStatus.value = null
  try {
    const res = await adminPost({
      action: 'ddns_test',
      cloudflare_token: form.cloudflare_token.trim(),
      cf_dns_token: form.cloudflare_token.trim(),
      cf_dns_zone_id: form.cf_dns_zone_id.trim()
    }, props.apiIndex)
    if (res.error || !res.data?.success) {
      ddnsTestStatus.value = { ok: false, text: res.error || 'Connection failed' }
      return
    }
    const zones = Array.isArray(res.data.zones) ? res.data.zones : []
    const names = zones.slice(0, 3).map(z => z.name).join(', ')
    const suffix = zones.length > 3 ? ` +${zones.length - 3}` : ''
    ddnsTestStatus.value = { ok: true, text: `✓ ${zones.length} Zones (${names}${suffix})` }
  } finally {
    testingDdns.value = false
  }
}

const autoSetupTurnstile = async () => {
  if (settingUpTurnstile.value || !canQueryQuota.value) return
  settingUpTurnstile.value = true
  turnstileSetupStatus.value = null
  try {
    const res = await adminPost({
      action: 'turnstile_auto_setup',
      cloudflare_account_id: form.cloudflare_account_id.trim(),
      cloudflare_token: form.cloudflare_token.trim(),
      domains: turnstileDomain.value.trim(),
      mode: turnstileMode.value
    }, props.apiIndex)
    if (res.error || !res.data?.sitekey || !res.data?.secret) {
      const isPermErr = res.code === 'turnstile_permission_denied' || res.error === 'turnstilePermissionDenied'
      turnstileSetupStatus.value = {
        ok: false,
        needPermission: isPermErr,
        text: isPermErr
          ? t('cfTurnstilePermError')
          : (res.message || res.error || t('cfTurnstileSetupFailed'))
      }
      return
    }
    form.turnstile_site_key = res.data.sitekey
    form.turnstile_secret_key = res.data.secret
    if (!form.turnstile_enabled && !form.turnstile_login_enabled) {
      form.turnstile_login_enabled = true
    }
    const domainsLabel = Array.isArray(res.data.widget?.domains) && res.data.widget.domains.length
      ? res.data.widget.domains.join(', ')
      : (turnstileDomain.value.trim() || '')
    const actionLabel = res.data.action === 'reused' ? t('cfTurnstileReusedLabel') : t('cfTurnstileCreatedLabel')
    turnstileSetupStatus.value = {
      ok: true,
      needPermission: false,
      text: `${actionLabel}${domainsLabel ? ` (${domainsLabel})` : ''} · ${t('cfTurnstileSaveReminder')}`
    }
    showAdminToast(t('cfTurnstileSetupToast'), 'success')
  } finally {
    settingUpTurnstile.value = false
  }
}

const sendTestNotification = async () => {
  if (testingNotify.value || !hasConfiguredNotificationChannel.value) return
  testingNotify.value = true
  try {
    const res = await adminPost({
      action: 'send_test_notification',
      tg_bot_token: tgChannelEnabled.value ? form.tg_bot_token : '',
      tg_chat_id: tgChannelEnabled.value ? form.tg_chat_id : '',
      notification_timezone: form.notification_timezone,
      notification_language: form.notification_language,
      notification_webhook_enabled: form.notification_webhook_enabled ? 'true' : 'false',
      notification_webhook_url: form.notification_webhook_url,
      notification_webhook_method: form.notification_webhook_method,
      notification_webhook_format: form.notification_webhook_format,
      notification_webhook_headers: form.notification_webhook_headers,
      notification_webhook_body: form.notification_webhook_body,
      notification_template: form.notification_template
    }, props.apiIndex)
    if (res.error) showAdminToast(res.error, 'error')
    else showAdminToast('Test notification sent ✓', 'success')
  } finally {
    testingNotify.value = false
  }
}

const serializeSettings = () => {
  const normalizedSecurity = Object.fromEntries(
    Object.entries(security).map(([k, v]) => [k, typeof v === 'number' ? String(v) : v])
  )
  const settingsPayload = {
    ...normalizedSecurity,
    site_title: form.site_title,
    display_mode: form.display_mode,
    preferred_theme: form.preferred_theme,
    default_language: form.default_language,
    admin_theme: form.admin_theme || 'builtin',
    custom_bg: form.custom_bg,
    custom_bg_mobile: form.custom_bg_mobile,
    favicon: form.favicon,
    custom_head: form.custom_head,
    custom_script: form.custom_script,
    csp_static: form.csp_static,
    csp_api: form.csp_api,
    csp_frame_ancestors: form.csp_frame_ancestors,
    csp_admin_frame_ancestors: form.csp_admin_frame_ancestors,
    theme_options: form.theme_options,
    is_public: form.is_public ? 'true' : 'false',
    auto_discovery: form.auto_discovery ? 'true' : 'false',
    show_price: form.show_price ? 'true' : 'false',
    show_expire: form.show_expire ? 'true' : 'false',
    show_tf: form.show_tf ? 'true' : 'false',
    show_three_net_details: form.show_three_net_details ? 'true' : 'false',
    wss_report_enabled: form.wss_report_enabled ? 'true' : 'false',
    frontend_ws_timeout_minutes: String(Math.max(0, Number(form.frontend_ws_timeout_minutes) || 0)),
    long_history_points: String(Number(form.long_history_points) || 120),
    notification_timezone: form.notification_timezone.trim() || 'Asia/Shanghai',
    tg_notify: String(form.tg_notify || '0'),
    tg_bot_token: tgChannelEnabled.value ? form.tg_bot_token : '',
    tg_chat_id: tgChannelEnabled.value ? form.tg_chat_id : '',
    notification_language: form.notification_language,
    expire_reminder: String(form.expire_reminder || '0'),
    expire_notification_time: String(form.expire_notification_time || '12'),
    traffic_alert_threshold: String(Math.max(0, Math.min(100, Number(form.traffic_alert_threshold) || 0))),
    notification_webhook_enabled: form.notification_webhook_enabled ? 'true' : 'false',
    notification_webhook_url: form.notification_webhook_url,
    notification_webhook_method: form.notification_webhook_method,
    notification_webhook_format: form.notification_webhook_format,
    notification_webhook_headers: form.notification_webhook_headers,
    notification_webhook_body: form.notification_webhook_body,
    notification_template: form.notification_template,
    // Unified Cloudflare token shared seamlessly by D1 Quota + DDNS
    cloudflare_account_id: form.cloudflare_account_id.trim(),
    cloudflare_token: form.cloudflare_token.trim(),
    cf_dns_enabled: (hasCfToken.value && form.cf_dns_enabled) ? 'true' : 'false',
    cf_dns_notify: form.cf_dns_notify ? 'true' : 'false',
    cf_dns_zone_id: form.cf_dns_zone_id.trim(),
    username: form.username.trim(),
    turnstile_enabled: (hasTurnstileKeys.value && form.turnstile_enabled) ? 'true' : 'false',
    turnstile_login_enabled: (hasTurnstileKeys.value && form.turnstile_login_enabled) ? 'true' : 'false',
    turnstile_site_key: form.turnstile_site_key.trim(),
    turnstile_secret_key: form.turnstile_secret_key.trim(),
    ua: form.ua.trim() || 'cfsm',
    app_password: form.app_password.trim(),
    custom_ct_name: form.custom_ct_name, custom_ct: form.custom_ct,
    custom_cu_name: form.custom_cu_name, custom_cu: form.custom_cu,
    custom_cm_name: form.custom_cm_name, custom_cm: form.custom_cm,
    custom_bd_name: form.custom_bd_name, custom_bd: form.custom_bd,
    node_1_name: form.node_1_name, node_1: form.node_1,
    node_2_name: form.node_2_name, node_2: form.node_2,
    node_3_name: form.node_3_name, node_3: form.node_3,
    node_4_name: form.node_4_name, node_4: form.node_4
  }
  if (changePassword.value && form.password) settingsPayload.password = form.password
  if (form.jwt_secret.trim()) settingsPayload.jwt_secret = form.jwt_secret.trim()
  return settingsPayload
}

const dirty = computed(() => baseline.value && JSON.stringify(serializeSettings()) !== JSON.stringify(baseline.value))
const errors = {
  invalidHost: ['请输入合法域名，面板列表仅支持逗号分隔的纯域名', 'Use valid hostnames and a comma-separated panel list'],
  sameHost: ['上报域不能与面板域相同', 'Report and panel hosts must differ'],
  invalidPath: ['路径须为 8–128 位字母、数字、斜杠、下划线或连字符，避开系统保留路径', 'Use 8–128 URL-safe characters outside reserved paths'],
  invalidZone: ['请检查 Zone ID 格式', 'Check the Zone ID format'],
  invalidToken: ['令牌须为 1–256 个可见 ASCII 字符且不含空格', 'Use up to 256 visible ASCII characters without spaces']
}
const saveAllSettings = async () => {
  if (saving.value || !dirty.value) return
  if (changePassword.value && form.password && form.password !== form.confirm_password) {
    showAdminToast('Passwords do not match', 'error')
    return
  }
  saving.value = true
  try {
    const settings = changedSettings(baseline.value, serializeSettings(), panel)
    if ('theme_options' in settings) {
      settings.appearance_options = { theme_options: JSON.parse(settings.theme_options.trim() || '{}') }
      delete settings.theme_options
    }
    if (!Object.keys(settings).length) {
      baseline.value = serializeSettings()
      return
    }
    const res = await saveChangedSettings(settings, props.apiIndex)
    if (disposed) return
    if (res.error || !res.data || res.data.success === false || res.data.error) {
      showAdminToast(res.message || res.data?.message || res.error || res.data?.error || t('loadError'), 'error')
      return
    }
    adminGlobalDdnsEnabled.value = Boolean(hasCfToken.value && form.cf_dns_enabled)
    showAdminToast(t('settingsSavedToast'), 'success')
    await loadSettings()
  } catch (err) {
    const message = errors[err.message]?.[currentLang.value === 'zh' ? 0 : 1]
    showAdminToast(err instanceof SyntaxError ? 'Invalid theme_options JSON' : message || err.message, 'error')
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  loadSettings()
  loadPasskeys()
})
</script>

<template>
  <div class="flex min-h-[calc(100vh-56px)] supports-[height:100dvh]:min-h-[calc(100dvh-56px)] flex-col">
    <div :inert="saving" class="mx-auto w-full max-w-[880px] flex-1 space-y-5 px-4 py-6 pb-24 sm:px-6">
      <div v-if="loading" class="flex items-center justify-center gap-2 py-20 text-xs text-muted-foreground">
        <Icon icon="tabler:loader-2" width="18" height="18" class="animate-spin text-emerald-500" />
        <span>{{ t('loading') }}</span>
      </div>

      <div v-else-if="!baseline" class="py-16 text-center text-sm">{{ t('loadError') }}</div>
      <template v-else>
        <!-- ==================== 1. APPEARANCE & DISPLAY ==================== -->
        <template v-if="activeSettingsSection === 'display'">
          <div>
            <h1 class="text-xl font-bold tracking-tight text-foreground">{{ t('navSettingsDisplay') }}</h1>
            <p class="mt-1 text-xs text-muted-foreground">{{ t('settingsTimezoneTip') }}</p>
          </div>

          <section
            data-setting-id="display_basic"
            class="rounded-xl border border-border bg-card p-6 space-y-5 text-xs"
            :class="highlightRing('display_basic')"
          >
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label class="mb-1.5 block font-medium text-foreground">{{ t('settingsSiteTitle') }}</label>
                <input v-model="form.site_title" type="text" class="h-9 w-full rounded-lg border border-input bg-background px-3 text-foreground focus:border-emerald-500 focus:outline-none">
              </div>
              <div>
                <label class="mb-1.5 block font-medium text-foreground">{{ t('settingsTimezone') }}</label>
                <input v-model.trim="form.notification_timezone" type="text" placeholder="Asia/Shanghai" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
              </div>
            </div>

            <!-- Segmented Pills replacing short dropdowns -->
            <div
              data-setting-id="display_modes"
              class="space-y-4 border-t border-border/60 pt-4"
              :class="highlightRing('display_modes')"
            >
              <div class="flex flex-wrap items-center justify-between gap-3">
                <label class="font-medium text-foreground">{{ t('settingsDisplayMode') }}</label>
                <SegmentedControl
                  v-model="form.display_mode"
                  :options="[
                    { value: 'table', label: 'Table' },
                    { value: 'card', label: 'Card' }
                  ]"
                />
              </div>

              <div class="flex flex-wrap items-center justify-between gap-3">
                <label class="font-medium text-foreground">{{ t('settingsDefaultTheme') }}</label>
                <SegmentedControl
                  v-model="form.preferred_theme"
                  :options="[
                    { value: 'auto', label: 'Auto' },
                    { value: 'light', label: 'Light' },
                    { value: 'dark', label: 'Dark' }
                  ]"
                />
              </div>

              <div class="flex flex-wrap items-center justify-between gap-3">
                <label class="font-medium text-foreground">{{ t('settingsDefaultLang') }}</label>
                <SegmentedControl
                  v-model="form.default_language"
                  :options="[
                    { value: 'auto', label: 'Auto' },
                    { value: 'zh', label: '简体中文' },
                    { value: 'zh-TW', label: '繁體中文' },
                    { value: 'en', label: 'English' },
                    { value: 'ja', label: '日本語' }
                  ]"
                />
              </div>
            </div>

            <div
              data-setting-id="display_switches"
              class="grid grid-cols-1 gap-2.5 border-t border-border/60 pt-4 sm:grid-cols-2"
              :class="highlightRing('display_switches')"
            >
              <label class="flex cursor-pointer items-center justify-between rounded-lg border border-border/60 px-3 py-2.5 hover:bg-muted/30">
                <span class="font-medium text-foreground">{{ t('settingsPublicAccess') }}</span>
                <input v-model="form.is_public" type="checkbox" class="size-4 accent-emerald-600">
              </label>
              <label class="flex cursor-pointer items-center justify-between rounded-lg border border-border/60 px-3 py-2.5 hover:bg-muted/30">
                <span class="font-medium text-foreground">{{ t('settingsAutoDiscovery') }}</span>
                <input v-model="form.auto_discovery" type="checkbox" class="size-4 accent-emerald-600">
              </label>
              <label class="flex cursor-pointer items-center justify-between rounded-lg border border-border/60 px-3 py-2.5 hover:bg-muted/30">
                <span class="font-medium text-foreground">{{ t('settingsShowPrice') }}</span>
                <input v-model="form.show_price" type="checkbox" class="size-4 accent-emerald-600">
              </label>
              <label class="flex cursor-pointer items-center justify-between rounded-lg border border-border/60 px-3 py-2.5 hover:bg-muted/30">
                <span class="font-medium text-foreground">{{ t('settingsShowExpire') }}</span>
                <input v-model="form.show_expire" type="checkbox" class="size-4 accent-emerald-600">
              </label>
              <label class="flex cursor-pointer items-center justify-between rounded-lg border border-border/60 px-3 py-2.5 hover:bg-muted/30">
                <span class="font-medium text-foreground">{{ t('settingsShowTf') }}</span>
                <input v-model="form.show_tf" type="checkbox" class="size-4 accent-emerald-600">
              </label>
              <label class="flex cursor-pointer items-center justify-between rounded-lg border border-border/60 px-3 py-2.5 hover:bg-muted/30">
                <span class="font-medium text-foreground">{{ t('settingsShowThreeNet') }}</span>
                <input v-model="form.show_three_net_details" type="checkbox" class="size-4 accent-emerald-600">
              </label>
            </div>

            <!-- Realtime WS Dependency Sub-section -->
            <div
              data-setting-id="display_wss"
              class="space-y-3 border-t border-border/60 pt-4"
              :class="highlightRing('display_wss')"
            >
              <label class="flex cursor-pointer items-center justify-between rounded-lg border border-border/60 px-3 py-2.5 hover:bg-muted/30">
                <span class="font-semibold text-foreground">{{ t('settingsWssEnabled') }}</span>
                <input v-model="form.wss_report_enabled" type="checkbox" class="size-4 accent-emerald-600">
              </label>

              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <LockedControlGuard :locked="!form.wss_report_enabled" :reason="t('displayLockNeedWss')">
                  <div>
                    <label class="mb-1.5 flex items-center gap-1.5 font-medium text-foreground">
                      <span>{{ t('settingsWsTimeout') }}</span>
                      <Icon v-if="!form.wss_report_enabled" icon="tabler:lock" width="12" height="12" class="text-muted-foreground" />
                    </label>
                    <input
                      v-model.number="form.frontend_ws_timeout_minutes"
                      :disabled="!form.wss_report_enabled"
                      type="number"
                      min="0"
                      max="1440"
                      class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground"
                    >
                  </div>
                </LockedControlGuard>
                <div>
                  <label class="mb-1.5 block font-medium text-foreground">{{ t('settingsHistoryPoints') }}</label>
                  <SegmentedControl
                    v-model="form.long_history_points"
                    :options="[60, 120, 180, 240].map(n => ({ value: n, label: String(n) }))"
                  />
                </div>
              </div>
            </div>
          </section>

          <section
            data-setting-id="display_assets"
            class="rounded-xl border border-border bg-card p-6 space-y-4 text-xs"
            :class="highlightRing('display_assets')"
          >
            <div class="space-y-3">
              <div v-for="item in [
                { field: 'custom_bg', label: t('settingsBgDesktop'), type: 'bg' },
                { field: 'custom_bg_mobile', label: t('settingsBgMobile'), type: 'bg_mobile' },
                { field: 'favicon', label: t('settingsFavicon'), type: 'favicon' }
              ]" :key="item.field">
                <label class="mb-1 block font-medium text-foreground">{{ item.label }}</label>
                <div class="flex gap-2">
                  <input v-model="form[item.field]" type="text" placeholder="https://..." class="h-9 flex-1 rounded-lg border border-input bg-background px-3 font-mono text-foreground">
                  <label class="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 font-medium text-foreground hover:bg-muted">
                    <Icon icon="tabler:upload" width="14" height="14" />
                    <span>{{ t('settingsUploadBtn') }}</span>
                    <input type="file" accept="image/*,.ico" class="hidden" @change="e => handleUpload(e, item.field, item.type)">
                  </label>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-4 border-t border-border/60 pt-4 sm:grid-cols-2">
              <div><label class="mb-1 block font-medium text-foreground">{{ t('settingsCspStatic') }}</label><input v-model="form.csp_static" type="text" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground"></div>
              <div><label class="mb-1 block font-medium text-foreground">{{ t('settingsCspApi') }}</label><input v-model="form.csp_api" type="text" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground"></div>
            </div>
            <div
              data-setting-id="csp_frame_ancestors"
              class="grid grid-cols-1 gap-4 rounded-xl border border-border/70 bg-muted/25 p-3.5 sm:grid-cols-2"
              :class="highlightRing('csp_frame_ancestors')"
            >
              <div>
                <label class="mb-1 block font-medium text-foreground">{{ t('settingsCspFrameAncestors') }}</label>
                <input
                  v-model="form.csp_frame_ancestors"
                  type="text"
                  placeholder="https://panel.example.com"
                  class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground"
                >
                <p class="mt-1 text-[11px] leading-relaxed text-muted-foreground">{{ t('settingsCspFrameAncestorsHint') }}</p>
              </div>
              <div>
                <label class="mb-1 block font-medium text-foreground">{{ t('settingsCspAdminFrameAncestors') }}</label>
                <input
                  v-model="form.csp_admin_frame_ancestors"
                  type="text"
                  placeholder="默认留空 = 严禁嵌入 /admin"
                  class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground"
                >
                <p class="mt-1 text-[11px] leading-relaxed text-muted-foreground">{{ t('settingsCspAdminFrameAncestorsHint') }}</p>
              </div>
            </div>
            <div><label class="mb-1 block font-medium text-foreground">{{ t('settingsThemeOptionsJson') }}</label><textarea v-model="form.theme_options" rows="3" class="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-foreground" /></div>
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div><label class="mb-1 block font-medium text-foreground">{{ t('settingsCustomHead') }}</label><textarea v-model="form.custom_head" rows="2" class="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-foreground" /></div>
              <div><label class="mb-1 block font-medium text-foreground">{{ t('settingsCustomScript') }}</label><textarea v-model="form.custom_script" rows="2" class="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-foreground" /></div>
            </div>
          </section>
        </template>

        <!-- ==================== 2. NOTIFICATIONS & ALERTS (Dependency Timeline + Locked States) ==================== -->
        <template v-else-if="activeSettingsSection === 'notifications'">
          <div>
            <h1 class="text-xl font-bold tracking-tight text-foreground">{{ t('navSettingsNotifications') }}</h1>
            <p class="mt-1 text-xs text-muted-foreground">{{ t('notifPageSubtitle') }}</p>
          </div>

          <div class="relative space-y-5 pl-0 sm:pl-6">
            <!-- Vertical Dependency Connector Line -->
            <div class="pointer-events-none absolute left-2 top-6 bottom-6 hidden w-px bg-border sm:block" />

            <!-- STEP 1: Prerequisite Notification Channels -->
            <section
              data-setting-id="notif_channels"
              class="relative rounded-xl border border-border bg-card p-6 space-y-4 text-xs"
              :class="highlightRing('notif_channels')"
            >
              <span
                class="pointer-events-none absolute -left-[21px] top-6 hidden size-3 rounded-full ring-4 ring-background sm:block"
                :class="hasConfiguredNotificationChannel ? 'bg-emerald-500' : 'bg-amber-500'"
              />

              <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3.5">
                <div class="flex items-center gap-2">
                  <span class="rounded-md bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
                    {{ t('notifStep1Badge') }}
                  </span>
                  <h2 class="text-sm font-bold text-foreground">{{ t('notifStep1Title') }}</h2>
                </div>
                <span
                  class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                  :class="hasConfiguredNotificationChannel
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400'"
                >
                  <Icon :icon="hasConfiguredNotificationChannel ? 'tabler:circle-check' : 'tabler:alert-triangle'" width="13" height="13" />
                  <span>{{ hasConfiguredNotificationChannel ? t('notifChannelReady') : t('notifChannelMissing') }}</span>
                </span>
              </div>

              <!-- Channel Card A: Telegram / SMTP -->
              <div
                class="rounded-xl border p-4 transition-colors"
                :class="tgChannelEnabled ? 'border-emerald-500/40 bg-emerald-500/[0.03]' : 'border-border/80 bg-background/50'"
              >
                <label class="flex cursor-pointer items-start justify-between gap-3">
                  <span class="flex items-start gap-2.5">
                    <input v-model="tgChannelEnabled" type="checkbox" class="mt-0.5 size-4 rounded accent-emerald-600">
                    <span>
                      <span class="block text-[13px] font-semibold text-foreground">{{ t('notifChannelTgTitle') }}</span>
                      <span class="mt-0.5 block text-muted-foreground">{{ t('notifChannelTgDesc') }}</span>
                    </span>
                  </span>
                  <span class="hidden shrink-0 rounded bg-muted px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground sm:inline">Telegram / SMTP</span>
                </label>

                <div v-if="tgChannelEnabled" class="mt-3.5 grid grid-cols-1 gap-3 border-t border-border/60 pt-3.5 sm:grid-cols-2">
                  <div>
                    <label class="mb-1.5 block font-medium text-foreground">{{ t('settingsTgBotToken') }}</label>
                    <div class="relative">
                      <input v-model.trim="form.tg_bot_token" :type="secretVisible.tgToken ? 'text' : 'password'" autocomplete="off" placeholder="123456:ABC-DEF... / smtp://..." class="h-9 w-full rounded-lg border border-input bg-background pl-3 pr-9 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
                      <button type="button" class="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground" @click="secretVisible.tgToken = !secretVisible.tgToken">
                        <Icon :icon="secretVisible.tgToken ? 'tabler:eye-off' : 'tabler:eye'" width="15" height="15" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label class="mb-1.5 block font-medium text-foreground">{{ t('settingsTgChatId') }}</label>
                    <input v-model.trim="form.tg_chat_id" type="text" placeholder="1759018630" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
                  </div>
                </div>
              </div>

              <!-- Channel Card B: Custom Webhook -->
              <div
                class="rounded-xl border p-4 transition-colors"
                :class="form.notification_webhook_enabled ? 'border-emerald-500/40 bg-emerald-500/[0.03]' : 'border-border/80 bg-background/50'"
              >
                <label class="flex cursor-pointer items-start justify-between gap-3">
                  <span class="flex items-start gap-2.5">
                    <input v-model="form.notification_webhook_enabled" type="checkbox" class="mt-0.5 size-4 rounded accent-emerald-600">
                    <span>
                      <span class="block text-[13px] font-semibold text-foreground">{{ t('notifChannelWebhookTitle') }}</span>
                      <span class="mt-0.5 block text-muted-foreground">{{ t('notifChannelWebhookDesc') }}</span>
                    </span>
                  </span>
                  <span class="hidden shrink-0 rounded bg-muted px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground sm:inline">HTTP Webhook</span>
                </label>

                <div v-if="form.notification_webhook_enabled" class="mt-3.5 space-y-3 border-t border-border/60 pt-3.5">
                  <div>
                    <label class="mb-1 block font-medium text-foreground">{{ t('settingsWebhookUrl') }}</label>
                    <input v-model.trim="form.notification_webhook_url" type="url" placeholder="https://..." class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
                  </div>
                  <div class="flex flex-wrap items-center gap-5">
                    <div class="flex items-center gap-2">
                      <span class="font-medium text-foreground">{{ t('settingsWebhookMethod') }}</span>
                      <SegmentedControl
                        v-model="form.notification_webhook_method"
                        size="sm"
                        :options="[{ value: 'POST', label: 'POST' }, { value: 'GET', label: 'GET' }]"
                      />
                    </div>
                    <div class="flex items-center gap-2">
                      <span class="font-medium text-foreground">{{ t('settingsWebhookFormat') }}</span>
                      <SegmentedControl
                        v-model="form.notification_webhook_format"
                        size="sm"
                        :options="[{ value: 'json', label: 'JSON' }, { value: 'form', label: 'Form' }, { value: 'text', label: 'Text' }]"
                      />
                    </div>
                  </div>
                  <div><label class="mb-1 block font-medium text-foreground">{{ t('settingsWebhookHeaders') }}</label><textarea v-model="form.notification_webhook_headers" rows="2" class="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-foreground" /></div>
                  <div><label class="mb-1 block font-medium text-foreground">{{ t('settingsWebhookBody') }}</label><textarea v-model="form.notification_webhook_body" rows="3" class="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-foreground" /></div>
                </div>
              </div>
            </section>

            <!-- STEP 2: Dependent Alert Events & Delivery Policy (Locked until Step 1 ready!) -->
            <section
              class="relative rounded-xl border bg-card p-6 space-y-5 text-xs transition-colors"
              :class="hasConfiguredNotificationChannel ? 'border-border' : 'border-dashed border-border/90'"
            >
              <span
                class="pointer-events-none absolute -left-[21px] top-6 hidden size-3 rounded-full ring-4 ring-background sm:block"
                :class="hasConfiguredNotificationChannel ? 'bg-emerald-500' : 'bg-muted-foreground/40'"
              />

              <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3.5">
                <div class="flex items-center gap-2">
                  <Icon
                    :icon="hasConfiguredNotificationChannel ? 'tabler:bell-ringing' : 'tabler:lock'"
                    width="16"
                    height="16"
                    :class="hasConfiguredNotificationChannel ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'"
                  />
                  <span class="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    {{ t('notifStep2Badge') }}
                  </span>
                  <h2 class="text-sm font-bold text-foreground">{{ t('notifStep2Title') }}</h2>
                </div>
                <span
                  v-if="!hasConfiguredNotificationChannel"
                  class="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                >
                  <Icon icon="tabler:lock" width="12" height="12" />
                  <span>{{ t('notifSectionLockedPill') }}</span>
                </span>
              </div>

              <LockedControlGuard
                :locked="!hasConfiguredNotificationChannel"
                :reason="t('notifLockNeedChannel')"
                tooltip-position="top"
              >
                <div class="space-y-5">
                  <!-- Numeric Alert Thresholds -->
                  <div
                    data-setting-id="notif_rules"
                    class="grid grid-cols-1 gap-4 sm:grid-cols-3"
                    :class="highlightRing('notif_rules')"
                  >
                    <div>
                      <label class="mb-1.5 flex items-center justify-between font-medium text-foreground">
                        <span>{{ t('settingsOfflineNotify') }}</span>
                        <Icon v-if="!hasConfiguredNotificationChannel" icon="tabler:lock" width="12" height="12" class="text-muted-foreground" />
                      </label>
                      <input v-model="form.tg_notify" type="number" min="0" max="30" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground">
                    </div>
                    <div>
                      <label class="mb-1.5 flex items-center justify-between font-medium text-foreground">
                        <span>{{ t('settingsExpireReminder') }}</span>
                        <Icon v-if="!hasConfiguredNotificationChannel" icon="tabler:lock" width="12" height="12" class="text-muted-foreground" />
                      </label>
                      <input v-model="form.expire_reminder" type="number" min="0" max="365" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground">
                    </div>
                    <div>
                      <label class="mb-1.5 flex items-center justify-between font-medium text-foreground">
                        <span>{{ t('settingsTrafficThreshold') }}</span>
                        <Icon v-if="!hasConfiguredNotificationChannel" icon="tabler:lock" width="12" height="12" class="text-muted-foreground" />
                      </label>
                      <input v-model.number="form.traffic_alert_threshold" type="number" min="0" max="100" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground">
                    </div>
                  </div>

                  <!-- Sub-dependent: Daily Expire Notification Time (depends on expire_reminder > 0!) -->
                  <LockedControlGuard
                    :locked="hasConfiguredNotificationChannel && !expireReminderEnabled"
                    :reason="t('notifLockNeedExpireDays')"
                  >
                    <div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border-l-2 border-border pl-3.5">
                      <div>
                        <label class="flex items-center gap-1.5 font-medium text-foreground">
                          <span>{{ t('settingsExpireTime') }}</span>
                          <Icon v-if="!expireReminderEnabled || !hasConfiguredNotificationChannel" icon="tabler:lock" width="12" height="12" class="text-muted-foreground" />
                        </label>
                      </div>
                      <input
                        v-model="form.expire_notification_time"
                        :disabled="!expireReminderEnabled"
                        type="text"
                        placeholder="12"
                        class="h-8 w-28 rounded-lg border border-input bg-background px-3 text-center font-mono text-foreground"
                      >
                    </div>
                  </LockedControlGuard>

                  <!-- Moved from Cloudflare Page: DNS Update Change Notification -->
                  <div
                    data-setting-id="cf_dns_notify"
                    class="flex items-center justify-between gap-4 rounded-xl border border-border/80 bg-muted/20 px-4 py-3"
                    :class="highlightRing('cf_dns_notify')"
                  >
                    <div>
                      <div class="flex items-center gap-1.5 font-semibold text-foreground">
                        <span>{{ t('cfDdnsNotifyGlobal') }}</span>
                        <Icon v-if="!hasConfiguredNotificationChannel" icon="tabler:lock" width="13" height="13" class="text-muted-foreground" />
                      </div>
                      <p class="mt-0.5 text-muted-foreground">{{ t('cfDdnsNotifyGlobalSub') }}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      :aria-checked="form.cf_dns_notify"
                      class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
                      :class="form.cf_dns_notify ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-muted-foreground/30'"
                      @click="form.cf_dns_notify = !form.cf_dns_notify"
                    >
                      <span class="inline-block size-3.5 rounded-full bg-white shadow-xs transition-transform" :class="form.cf_dns_notify ? 'translate-x-4.5' : 'translate-x-1'" />
                    </button>
                  </div>

                  <!-- Notification Language (Segmented Pills, NO dropdown!) & Template -->
                  <div
                    data-setting-id="notif_lang_template"
                    class="space-y-4 border-t border-border/60 pt-4"
                    :class="highlightRing('notif_lang_template')"
                  >
                    <div class="flex flex-wrap items-center justify-between gap-3">
                      <label class="font-medium text-foreground">{{ t('settingsNotifyLang') }}</label>
                      <SegmentedControl
                        v-model="form.notification_language"
                        :options="[
                          { value: 'zh', label: '简体中文' },
                          { value: 'zh-TW', label: '繁體中文' },
                          { value: 'en', label: 'English' },
                          { value: 'ja', label: '日本語' }
                        ]"
                      />
                    </div>

                    <div>
                      <label class="mb-1.5 block font-medium text-foreground">{{ t('settingsNotifyTemplate') }}</label>
                      <textarea v-model="form.notification_template" rows="3" class="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-foreground" />
                    </div>

                    <div class="flex justify-end">
                      <button
                        type="button"
                        :disabled="testingNotify || !hasConfiguredNotificationChannel"
                        class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 font-medium text-foreground hover:bg-muted disabled:opacity-50"
                        @click="sendTestNotification"
                      >
                        <Icon icon="tabler:send" width="14" height="14" />
                        <span>{{ testingNotify ? '...' : t('settingsTestNotifyBtn') }}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </LockedControlGuard>
            </section>
          </div>
        </template>

        <!-- ==================== 3. CLOUDFLARE & GLOBAL DDNS (V2 Simplified + Top Master Switch + Fixed Quota) ==================== -->
        <template v-else-if="activeSettingsSection === 'cloudflare'">
          <div>
            <h1 class="text-xl font-bold tracking-tight text-foreground">{{ t('cfSectionTitle') }}</h1>
            <p class="mt-1 text-xs text-muted-foreground">{{ t('cfSectionSubtitle') }}</p>
          </div>

          <!-- TOP HERO CARD: Master Global DNS Auto-Update Toggle (Locked if Token missing!) -->
          <section
            data-setting-id="cf_dns_enabled"
            class="overflow-hidden rounded-xl border border-border bg-card text-xs"
            :class="highlightRing('cf_dns_enabled')"
          >
            <LockedControlGuard :locked="!hasCfToken" :reason="t('cfLockNeedToken')">
              <div class="flex items-center justify-between gap-4 p-5">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-sm font-bold text-foreground">{{ t('cfDdnsEnableGlobal') }}</span>
                    <span
                      class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                      :class="(hasCfToken && form.cf_dns_enabled)
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-muted text-muted-foreground'"
                    >
                      <span class="size-1.5 rounded-full" :class="(hasCfToken && form.cf_dns_enabled) ? 'bg-emerald-500' : 'bg-slate-400'" />
                      <span>{{ (hasCfToken && form.cf_dns_enabled) ? t('cfMasterRunning') : t('cfMasterStopped') }}</span>
                    </span>
                    <Icon v-if="!hasCfToken" icon="tabler:lock" width="13" height="13" class="text-muted-foreground" />
                  </div>
                  <p class="mt-1 text-muted-foreground">{{ t('cfDdnsEnableGlobalSub') }}</p>
                </div>

                <button
                  type="button"
                  role="switch"
                  :aria-checked="hasCfToken && form.cf_dns_enabled"
                  class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors"
                  :class="(hasCfToken && form.cf_dns_enabled) ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-muted-foreground/30'"
                  @click="form.cf_dns_enabled = !form.cf_dns_enabled"
                >
                  <span
                    class="inline-block size-4 rounded-full bg-white shadow-xs transition-transform"
                    :class="(hasCfToken && form.cf_dns_enabled) ? 'translate-x-5.5' : 'translate-x-1'"
                  />
                </button>
              </div>
            </LockedControlGuard>

            <!-- Inline Callout Strip Linking to Servers -->
            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/20 bg-accent/70 px-5 py-2.5 text-accent-foreground">
              <span class="flex items-center gap-2 font-medium">
                <Icon icon="tabler:info-circle" width="15" height="15" class="shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{{ t('cfDdnsPerNodeCallout') }}</span>
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                @click="emit('go-servers')"
              >
                <span>{{ t('cfDdnsGoServersBtn') }}</span>
                <Icon icon="tabler:arrow-right" width="14" height="14" />
              </button>
            </div>
          </section>

          <!-- SECTION 01: Unified Cloudflare API Credentials + 1-Click CFSM Template Button -->
          <section
            data-setting-id="cf_token_template"
            class="rounded-xl border border-border bg-card p-6 space-y-4 text-xs"
            :class="highlightRing('cf_token_template')"
          >
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
              <div class="flex items-center gap-2">
                <span class="rounded border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-muted-foreground">01</span>
                <h2 class="text-sm font-bold text-foreground">{{ t('cfUnifiedCredTitle') }}</h2>
              </div>
              <a
                :href="cfTokenTemplateUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-3 font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
              >
                <span>{{ t('cfCreateTokenBtn') }}</span>
                <Icon icon="tabler:arrow-up-right" width="14" height="14" />
              </a>
            </div>

            <!-- Permission Tags Preview -->
            <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              <span class="rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono font-medium text-foreground">CFSM</span>
              <span>·</span>
              <span class="rounded-md border border-border bg-muted/40 px-2 py-0.5 font-mono">Zone:Read</span>
              <span class="rounded-md border border-border bg-muted/40 px-2 py-0.5 font-mono">DNS:Edit</span>
              <span class="rounded-md border border-border bg-muted/40 px-2 py-0.5 font-mono">Account Analytics:Read</span>
              <span class="rounded-md border border-border bg-muted/40 px-2 py-0.5 font-mono">Turnstile:Edit</span>
            </div>

            <div>
              <label class="mb-1.5 block font-medium text-foreground">Cloudflare Account ID</label>
              <input v-model.trim="form.cloudflare_account_id" type="text" autocomplete="off" placeholder="32-char Account ID" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
            </div>

            <div>
              <label class="mb-1.5 block font-medium text-foreground">Cloudflare API Token</label>
              <div class="relative">
                <input v-model.trim="form.cloudflare_token" :type="secretVisible.cfToken ? 'text' : 'password'" autocomplete="off" placeholder="cfat_... / Bearer API Token" class="h-9 w-full rounded-lg border border-input bg-background pl-3 pr-9 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
                <button type="button" class="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground" @click="secretVisible.cfToken = !secretVisible.cfToken">
                  <Icon :icon="secretVisible.cfToken ? 'tabler:eye-off' : 'tabler:eye'" width="15" height="15" />
                </button>
              </div>
            </div>

            <div data-setting-id="cf_dns_zone_id" :class="highlightRing('cf_dns_zone_id')">
              <label class="mb-1.5 block font-medium text-foreground">{{ t('cfDdnsZoneIdLabel') }}</label>
              <input v-model.trim="form.cf_dns_zone_id" type="text" autocomplete="off" :placeholder="t('ddnsZoneOverridePlaceholder')" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
            </div>
          </section>

          <!-- SECTION 02: Connectivity Test & Fixed Today/Yesterday Free-Tier Quota Dashboard -->
          <section
            data-setting-id="cf_quota_test"
            class="rounded-xl border border-border bg-card p-6 space-y-5 text-xs"
            :class="highlightRing('cf_quota_test')"
          >
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
              <div class="flex flex-wrap items-center gap-2">
                <span class="rounded border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-muted-foreground">02</span>
                <h2 class="text-sm font-bold text-foreground">{{ t('cfVerifyQuotaTitle') }}</h2>
                <span class="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10.5px] text-muted-foreground">
                  <Icon icon="tabler:link" width="11" height="11" />
                  <span>{{ t('cfLinkedCredBadge') }}</span>
                </span>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <span
                  v-if="ddnsTestStatus"
                  class="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                  :class="ddnsTestStatus.ok
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'"
                >
                  {{ ddnsTestStatus.text }}
                </span>

                <LockedControlGuard :locked="!hasCfToken" :reason="t('cfLockNeedToken')" :block="false">
                  <button
                    type="button"
                    :disabled="testingDdns || !hasCfToken"
                    class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    @click="testDdns"
                  >
                    <Icon icon="tabler:plug-connected" width="14" height="14" />
                    <span>{{ testingDdns ? '...' : t('cfDdnsTestBtn') }}</span>
                  </button>
                </LockedControlGuard>

                <LockedControlGuard :locked="!canQueryQuota" :reason="t('cfLockNeedAccountAndToken')" :block="false">
                  <button
                    type="button"
                    :disabled="d1Loading || !canQueryQuota"
                    class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-3 font-semibold text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-300"
                    @click="queryD1"
                  >
                    <Icon :icon="d1Loading ? 'tabler:loader-2' : 'tabler:chart-bar'" width="14" height="14" :class="d1Loading ? 'animate-spin' : ''" />
                    <span>{{ t('cfQueryQuotaBtn') }}</span>
                  </button>
                </LockedControlGuard>
              </div>
            </div>

            <!-- Fixed 2-Column Today vs Yesterday 5-Bar Quota Comparison -->
            <div v-if="d1Usage" class="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div
                v-for="panel in [
                  { title: t('cfQuotaTodayTitle'), badge: t('cfQuotaRealtimeBadge'), rows: todayQuotaRows },
                  { title: t('cfQuotaYesterdayTitle'), badge: t('cfQuotaFullDayBadge'), rows: yesterdayQuotaRows }
                ]"
                :key="panel.title"
                class="space-y-3.5"
              >
                <div class="flex items-center justify-between border-b border-border/60 pb-2">
                  <span class="font-bold text-foreground">{{ panel.title }}</span>
                  <span class="text-[11px] text-muted-foreground">{{ panel.badge }}</span>
                </div>

                <div v-for="row in panel.rows" :key="row.key" class="space-y-1.5 tabular-nums">
                  <div class="flex items-baseline justify-between gap-2 text-[11.5px]">
                    <span class="font-medium text-foreground">{{ row.label }}</span>
                    <div class="flex items-baseline gap-2 font-mono">
                      <span class="text-muted-foreground">{{ row.usedText }} / {{ row.limitText }}</span>
                      <span
                        class="w-11 text-right font-semibold"
                        :class="row.pct >= 90 ? 'text-rose-500' : row.pct >= 70 ? 'text-amber-500' : 'text-emerald-600 dark:text-emerald-400'"
                      >
                        {{ row.pct.toFixed(1) }}%
                      </span>
                    </div>
                  </div>
                  <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      class="h-full rounded-full transition-all duration-300"
                      :class="quotaBarTone(row.pct)"
                      :style="{ width: `${Math.min(100, Math.max(row.pct > 0 ? 1.5 : 0, row.pct))}%` }"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div v-else class="rounded-xl border border-dashed border-border/80 bg-muted/20 py-7 text-center text-muted-foreground">
              {{ t('cfQuotaEmptyHint') }}
            </div>
          </section>

          <!-- SECTION 03: Cloudflare Turnstile Bot Protection + 1-Click Auto Setup -->
          <section
            data-setting-id="sec_turnstile"
            class="rounded-xl border border-border bg-card p-6 space-y-4 text-xs"
            :class="highlightRing('sec_turnstile')"
          >
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
              <div class="flex flex-wrap items-center gap-2">
                <span class="rounded border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-muted-foreground">03</span>
                <h2 class="text-sm font-bold text-foreground">{{ t('secTurnstileSectionTitle') }}</h2>
                <span class="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10.5px] text-muted-foreground">
                  <Icon icon="tabler:link" width="11" height="11" />
                  <span>{{ t('cfLinkedCredBadge') }}</span>
                </span>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <a
                  :href="cfTurnstileDashboardUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <span>{{ t('cfTurnstileConsoleBtn') }}</span>
                  <Icon icon="tabler:external-link" width="13" height="13" class="opacity-75" />
                </a>

                <LockedControlGuard :locked="!canQueryQuota" :reason="t('cfTurnstileLockNeedAccountAndToken')" :block="false">
                  <button
                    type="button"
                    :disabled="settingUpTurnstile || !canQueryQuota"
                    class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-3 font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-300"
                    @click="autoSetupTurnstile"
                  >
                    <Icon :icon="settingUpTurnstile ? 'tabler:loader-2' : 'tabler:wand'" width="14" height="14" :class="settingUpTurnstile ? 'animate-spin' : ''" />
                    <span>{{ settingUpTurnstile ? t('cfTurnstileSettingUpBtn') : t('cfTurnstileAutoSetupBtn') }}</span>
                  </button>
                </LockedControlGuard>
              </div>
            </div>

            <p class="text-muted-foreground leading-relaxed">{{ t('cfTurnstileIntro') }}</p>

            <!-- Auto-Setup Target Domain & Widget Mode -->
            <div class="grid grid-cols-1 gap-4 rounded-xl border border-border/70 bg-muted/20 p-4 sm:grid-cols-2">
              <div>
                <label class="mb-1.5 block font-medium text-foreground">{{ t('cfTurnstileDomainLabel') }}</label>
                <input
                  v-model.trim="turnstileDomain"
                  type="text"
                  autocomplete="off"
                  :placeholder="t('cfTurnstileDomainPlaceholder')"
                  class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none"
                >
              </div>
              <div>
                <div class="mb-1.5 flex items-center gap-1.5">
                  <label class="font-medium text-foreground">{{ t('cfTurnstileModeLabel') }}</label>
                  <span class="group/mode relative inline-flex cursor-help items-center text-muted-foreground hover:text-foreground">
                    <Icon icon="tabler:help-circle" width="14" height="14" />
                    <span
                      role="tooltip"
                      class="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 hidden w-72 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-[11px] font-normal leading-relaxed text-slate-100 shadow-lg group-hover/mode:block"
                    >
                      <span class="block font-semibold text-emerald-300">{{ t('cfTurnstileModeManaged') }}</span>
                      <span class="mb-1.5 block text-slate-200">{{ t('cfTurnstileModeManagedDesc') }}</span>
                      <span class="block font-semibold text-amber-300">{{ t('cfTurnstileModeNonInteractive') }}</span>
                      <span class="mb-1.5 block text-slate-200">{{ t('cfTurnstileModeNonInteractiveDesc') }}</span>
                      <span class="block font-semibold text-sky-300">{{ t('cfTurnstileModeInvisible') }}</span>
                      <span class="block text-slate-200">{{ t('cfTurnstileModeInvisibleDesc') }}</span>
                    </span>
                  </span>
                </div>
                <SegmentedControl
                  v-model="turnstileMode"
                  :options="[
                    { value: 'managed', label: t('cfTurnstileModeManaged') },
                    { value: 'non-interactive', label: t('cfTurnstileModeNonInteractive') },
                    { value: 'invisible', label: t('cfTurnstileModeInvisible') }
                  ]"
                />
                <p class="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{{ turnstileModeHint }}</p>
              </div>
            </div>

            <!-- Context-Sensitive Auto-Setup Feedback Banner -->
            <div
              v-if="turnstileSetupStatus"
              class="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-[11.5px]"
              :class="turnstileSetupStatus.ok
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'"
            >
              <span class="flex items-center gap-2 font-medium">
                <Icon :icon="turnstileSetupStatus.ok ? 'tabler:circle-check' : 'tabler:alert-circle'" width="15" height="15" class="shrink-0" />
                <span>{{ turnstileSetupStatus.text }}</span>
              </span>
              <a
                v-if="turnstileSetupStatus.needPermission"
                :href="cfTokenTemplateUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-rose-500/40 bg-background/80 px-2.5 font-semibold text-rose-700 hover:bg-background dark:text-rose-300"
              >
                <span>{{ t('cfTurnstileFixTokenBtn') }}</span>
                <Icon icon="tabler:arrow-up-right" width="13" height="13" />
              </a>
            </div>

            <!-- Site Key & Secret Key -->
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label class="mb-1 block font-medium text-foreground">{{ t('secTurnstileSiteKey') }}</label>
                <input v-model.trim="form.turnstile_site_key" type="text" autocomplete="off" placeholder="0x4AAAAAAA..." class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
              </div>
              <div>
                <label class="mb-1 block font-medium text-foreground">{{ t('secTurnstileSecretKey') }}</label>
                <div class="relative">
                  <input v-model.trim="form.turnstile_secret_key" :type="secretVisible.turnstileSecret ? 'text' : 'password'" autocomplete="off" placeholder="0x4AAAAAAA..." class="h-9 w-full rounded-lg border border-input bg-background pl-3 pr-9 font-mono text-foreground focus:border-emerald-500 focus:outline-none">
                  <button type="button" class="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground" @click="secretVisible.turnstileSecret = !secretVisible.turnstileSecret">
                    <Icon :icon="secretVisible.turnstileSecret ? 'tabler:eye-off' : 'tabler:eye'" width="15" height="15" />
                  </button>
                </div>
              </div>
            </div>

            <!-- Mutually Exclusive Verification Scope (Locked until Site Key & Secret Key are filled) -->
            <LockedControlGuard :locked="!hasTurnstileKeys" :reason="t('secLockNeedTurnstileKeys')">
              <div class="space-y-2 border-t border-border/60 pt-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5 font-medium text-foreground">
                    <span>{{ t('cfTurnstileScopeLabel') }}</span>
                    <Icon v-if="!hasTurnstileKeys" icon="tabler:lock" width="12" height="12" class="text-muted-foreground" />
                  </div>
                  <span
                    v-if="turnstileScope === 'login'"
                    class="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    {{ t('cfTurnstileRecommendedTag') }}
                  </span>
                </div>
                <SegmentedControl
                  v-model="turnstileScope"
                  :disabled="!hasTurnstileKeys"
                  :options="[
                    { value: 'off', label: t('cfTurnstileScopeOff') },
                    { value: 'login', label: t('cfTurnstileScopeLogin') },
                    { value: 'global', label: t('cfTurnstileScopeGlobal') }
                  ]"
                />
                <p class="text-[11px] leading-relaxed text-muted-foreground">{{ turnstileScopeHint }}</p>
              </div>
            </LockedControlGuard>
          </section>
        </template>

        <!-- ==================== 4. SECURITY & LOGIN (incl. Passkey & Turnstile Dependency Section) ==================== -->
        <template v-else-if="activeSettingsSection === 'security'">
          <div>
            <h1 class="text-xl font-bold tracking-tight text-foreground">{{ t('navSettingsSecurity') }}</h1>
          </div>

          <SecurityCenter :token-configured="Boolean(baseline.cf_waf_token)" :form="security" :api-index="apiIndex" :panel="panel" :dirty="dirty" :saving="saving" />
          <section
            data-setting-id="sec_credentials"
            class="rounded-xl border border-border bg-card p-6 space-y-4 text-xs"
            :class="highlightRing('sec_credentials')"
          >
            <h2 class="border-b border-border/60 pb-3 text-sm font-bold text-foreground">{{ t('secAdminUserTitle') }}</h2>
            <div>
              <label class="mb-1.5 block font-medium text-foreground">{{ t('adminUsername') }}</label>
              <input v-model="form.username" type="text" autocomplete="off" class="h-9 w-full rounded-lg border border-input bg-background px-3 text-foreground">
            </div>
            <div>
              <button type="button" class="h-8 rounded-lg border border-border bg-card px-3 font-medium text-foreground hover:bg-muted" @click="changePassword = !changePassword">
                {{ t('secChangePasswordBtn') }}
              </button>
            </div>
            <div v-if="changePassword" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div><label class="mb-1 block font-medium text-foreground">{{ t('secNewPassword') }}</label><input v-model="form.password" type="password" autocomplete="new-password" class="h-9 w-full rounded-lg border border-input bg-background px-3 text-foreground"></div>
              <div><label class="mb-1 block font-medium text-foreground">{{ t('secConfirmPassword') }}</label><input v-model="form.confirm_password" type="password" autocomplete="new-password" class="h-9 w-full rounded-lg border border-input bg-background px-3 text-foreground"></div>
            </div>
          </section>

          <section
            data-setting-id="sec_passkey"
            class="rounded-xl border border-border bg-card p-6 space-y-4 text-xs"
            :class="highlightRing('sec_passkey')"
          >
            <h2 class="border-b border-border/60 pb-3 text-sm font-bold text-foreground">{{ t('secPasskeyTitle') }}</h2>
            <div class="flex flex-wrap gap-2">
              <input v-model.trim="passkeyName" type="text" :placeholder="t('secPasskeyNamePlaceholder')" class="h-9 flex-1 rounded-lg border border-input bg-background px-3 text-foreground">
              <button type="button" :disabled="passkeyBusy || !passkeySupported" class="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950" @click="registerPasskey">
                <Icon icon="tabler:fingerprint" width="15" height="15" />
                <span>{{ t('secPasskeyAddBtn') }}</span>
              </button>
            </div>
            <p v-if="!passkeys.length" class="text-muted-foreground">{{ t('secPasskeyEmpty') }}</p>
            <ul v-else class="divide-y divide-border/60 rounded-lg border border-border/70">
              <li v-for="pk in passkeys" :key="pk.id" class="flex items-center justify-between px-3.5 py-2.5">
                <div>
                  <div class="font-medium text-foreground">{{ pk.name || pk.id }}</div>
                  <div class="font-mono text-[11px] text-muted-foreground">{{ pk.created_at ? new Date(pk.created_at).toLocaleString() : '' }}</div>
                </div>
                <button type="button" class="rounded-md px-2 py-1 text-rose-500 hover:bg-rose-500/10" @click="deletePasskey(pk.id)">{{ t('deleteBtn') }}</button>
              </li>
            </ul>
          </section>

          <section
            data-setting-id="sec_advanced"
            class="rounded-xl border border-border bg-card p-6 space-y-4 text-xs"
            :class="highlightRing('sec_advanced')"
          >
            <h2 class="border-b border-border/60 pb-3 text-sm font-bold text-foreground">{{ t('secAdvancedTitle') }}</h2>
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div><label class="mb-1 block font-medium text-foreground">{{ t('secCustomUa') }}</label><input v-model="form.ua" type="text" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground"></div>
              <div>
                <label class="mb-1 block font-medium text-foreground">{{ t('secAppPassword') }}</label>
                <div class="relative">
                  <input v-model="form.app_password" :type="secretVisible.appPassword ? 'text' : 'password'" class="h-9 w-full rounded-lg border border-input bg-background pl-3 pr-9 font-mono text-foreground">
                  <button type="button" class="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground" @click="secretVisible.appPassword = !secretVisible.appPassword">
                    <Icon :icon="secretVisible.appPassword ? 'tabler:eye-off' : 'tabler:eye'" width="15" height="15" />
                  </button>
                </div>
              </div>
            </div>
            <div>
              <label class="mb-1 block font-medium text-foreground">{{ t('secJwtSecret') }}</label>
              <input v-model="form.jwt_secret" type="password" autocomplete="off" class="h-9 w-full rounded-lg border border-input bg-background px-3 font-mono text-foreground">
            </div>
          </section>
        </template>

        <!-- ==================== 5. PING NODES ==================== -->
        <template v-else-if="activeSettingsSection === 'ping'">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 class="text-xl font-bold tracking-tight text-foreground">{{ t('pingNodesTitle') }}</h1>
              <p class="mt-1 text-xs text-muted-foreground">{{ t('pingNodesDesc') }}</p>
            </div>
            <a
              href="https://www.zstaticcdn.com/"
              target="_blank"
              rel="noopener noreferrer"
              :title="t('pingNodesLookupTip')"
              class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <Icon icon="tabler:world-search" width="14" height="14" />
              <span>{{ t('pingNodesLookupBtn') }}</span>
              <Icon icon="tabler:external-link" width="12" height="12" class="opacity-75" />
            </a>
          </div>

          <section
            data-setting-id="ping_nodes"
            class="rounded-xl border border-border bg-card p-6 space-y-3 text-xs"
            :class="highlightRing('ping_nodes')"
          >
            <div
              v-for="field in ['custom_ct', 'custom_cu', 'custom_cm', 'custom_bd', 'node_1', 'node_2', 'node_3', 'node_4']"
              :key="field"
              class="grid grid-cols-1 items-center gap-2 sm:grid-cols-[150px_1fr]"
            >
              <input v-model.trim="form[`${field}_name`]" type="text" class="h-9 rounded-lg border border-input bg-background px-3 font-medium text-foreground">
              <input v-model.trim="form[field]" type="text" placeholder="host[:port]" class="h-9 rounded-lg border border-input bg-background px-3 font-mono text-foreground">
            </div>
          </section>
        </template>
      </template>
    </div>

    <!-- Sticky Bottom Frosted Glass Save Bar -->
    <div class="emerald-surface sticky bottom-0 z-30 border-t border-border/80 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
      <div class="mx-auto flex max-w-[880px] flex-wrap items-center justify-between gap-3">
        <span class="flex items-center gap-2 text-xs text-muted-foreground">
          <span class="size-2 rounded-full" :class="dirty ? 'bg-amber-500' : 'bg-emerald-500'" />
          <span>{{ dirty ? t('settingsUnsavedHint') : panel }}</span>
        </span>
        <div class="flex items-center gap-2.5">
          <button
            type="button"
            :disabled="loading || saving"
            class="h-9 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
            @click="loadSettings"
          >
            {{ t('settingsDiscardBtn') }}
          </button>
          <button
            type="button"
            :disabled="loading || saving || !dirty"
            class="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            @click="saveAllSettings"
          >
            <Icon v-if="saving" icon="tabler:loader-2" width="15" height="15" class="animate-spin" />
            <span>{{ t('settingsSaveAllBtn') }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
