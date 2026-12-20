<script setup>
import { computed, onMounted, ref } from 'vue'
import { showAdminToast } from '../../composables/useAdminSession.js'
import { adminPost } from '../../utils/adminApi.js'
import { t } from './i18n.js'
import CollapsibleSection from './CollapsibleSection.vue'
import DangerConfirmModal from './DangerConfirmModal.vue'
import FieldHelpTip from './FieldHelpTip.vue'
import LockedControlGuard from './LockedControlGuard.vue'

const props = defineProps({ form: Object, apiIndex: Number })
const changePassword = defineModel('changePassword', { type: Boolean })
const confirmDialog = ref(null)
function togglePassword() {
  changePassword.value = !changePassword.value
  if (!changePassword.value) {
    props.form.password = ''
    props.form.confirm_password = ''
  }
}
const strength = computed(() => {
  const value = props.form.password
  const groups = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter(re => re.test(value)).length
  return t(value.length < 10 || groups < 2 ? 'passwordWeak' : value.length >= 14 && groups >= 3 ? 'passwordStrong' : 'passwordFair')
})
const loaded = ref(false)
const passkeys = ref([])
const passkeyName = ref('')
const passkeyBusy = ref(false)
const passkeySupported = computed(() =>
  typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined'
)
const loadPasskeys = async () => {
  const res = await adminPost({ action: 'passkey_list' }, props.apiIndex)
  if (!res.error && Array.isArray(res.data?.passkeys)) {
    passkeys.value = res.data.passkeys
    loaded.value = true
  } else showAdminToast(res.error || t('loadError'), 'error')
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

const deletePasskey = async ({ id, name }) => {
  if (passkeyBusy.value || !canRemove.value) return
  if (!await confirmDialog.value.confirm(t('removeKey'), name || id, t('removeKeyImpact'), 'DELETE')) return
  passkeyBusy.value = true
  try {
    const res = await adminPost({ action: 'passkey_delete', id }, props.apiIndex)
    if (res.error) showAdminToast(res.error, 'error')
    else await loadPasskeys()
  } finally {
    passkeyBusy.value = false
  }
}
const canRemove = computed(() => props.form.password_configured || passkeys.value.length > 1)
onMounted(loadPasskeys)
</script>

<template>
  <h1 class="text-xl font-bold tracking-tight">{{ t('navAccount') }}</h1>
  <CollapsibleSection id="sec_credentials" default-open icon="tabler:user-shield" :title="t('secAdminUserTitle')" :subtitle="t('loginSub')"
    :badge="form.password_configured ? t('passwordReady') : t('passwordNeeded')" :tone="form.password_configured ? 'neutral' : 'warning'">
    <div>
      <label for="username">{{ t('adminUsername') }}</label><FieldHelpTip :text="t('helpUsername')" />
      <input id="username" data-setting-id="username" v-model.trim="form.username" class="setting-input" autocomplete="username">
    </div>
    <div class="flex items-center">
      <button type="button" class="action" :aria-expanded="changePassword" @click="togglePassword">
        {{ changePassword ? t('cancelBtn') : t('secChangePasswordBtn') }}
      </button>
      <FieldHelpTip :text="t('helpPassword')" />
    </div>
    <div v-show="changePassword" data-setting-id="password" class="space-y-3" @reveal-setting="changePassword = true">
      <label class="block">{{ t('secNewPassword') }}
        <input v-model="form.password" type="password" class="setting-input" autocomplete="new-password">
      </label>
      <p class="text-muted-foreground" aria-live="polite">{{ form.password ? strength : t('helpPassword') }}</p>
      <label class="block">{{ t('secConfirmPassword') }}
        <input v-model="form.confirm_password" type="password" class="setting-input" autocomplete="new-password">
      </label>
      <p v-if="form.confirm_password && form.password !== form.confirm_password" role="alert" class="text-rose-700 dark:text-rose-300">{{ t('passwordMismatch') }}</p>
    </div>
  </CollapsibleSection>

  <CollapsibleSection id="sec_passkey" icon="tabler:fingerprint" :title="t('secPasskeyTitle')"
    :subtitle="passkeySupported ? t('passkeyReady') : t('passkeyUnsupported')"
    :badge="!loaded ? '—' : passkeys.length ? t('keyCount', { n: passkeys.length }) : t('noKeys')" :tone="passkeys.length ? 'on' : 'neutral'">
    <span>{{ t('secPasskeyAddBtn') }}<FieldHelpTip :text="t('helpPasskey')" /></span>
    <LockedControlGuard :locked="!passkeySupported" :reason="t('passkeyUnsupported')">
      <div class="mt-1 flex flex-wrap items-center gap-2">
        <input v-model.trim="passkeyName" :aria-label="t('secPasskeyNamePlaceholder')" :placeholder="t('secPasskeyNamePlaceholder')" class="setting-input !mt-0 flex-1 basis-52">
        <button type="button" :disabled="passkeyBusy" class="action" @click="registerPasskey">{{ t('secPasskeyAddBtn') }}</button>
      </div>
    </LockedControlGuard>
    <p v-if="loaded && !passkeys.length" class="text-muted-foreground">{{ t('secPasskeyEmpty') }}</p>
    <ul v-else class="divide-y divide-border">
      <li v-for="pk in passkeys" :key="pk.id" class="flex items-center justify-between gap-3 py-2">
        <div class="min-w-0 wrap-anywhere">{{ pk.name || pk.id }}
          <p class="text-muted-foreground">{{ pk.created_at ? new Date(pk.created_at).toLocaleString() : '' }}</p>
        </div>
        <LockedControlGuard class="shrink-0" :block="false" :locked="!canRemove" :reason="t('lastKeyLock')">
          <button type="button" class="action text-rose-700 dark:text-rose-300" :disabled="passkeyBusy" @click="deletePasskey(pk)">{{ t('deleteBtn') }}</button>
        </LockedControlGuard>
      </li>
    </ul>
  </CollapsibleSection>

  <CollapsibleSection id="sec_advanced" icon="tabler:lock" :title="t('secAdvancedTitle')" :subtitle="t('accessSub')"
    :badge="form.is_public ? t('publicPanel') : t('privatePanel')">
    <div>
      <label class="inline-flex items-center gap-2"><input v-model="form.is_public" type="checkbox">{{ t('settingsPublicAccess') }}</label>
      <FieldHelpTip :text="t('helpPublic')" />
      <p class="notice">{{ t('privateRisk') }}</p>
    </div>
    <div>
      <label for="app-password">{{ t('secAppPassword') }}</label><FieldHelpTip :text="t('helpAppPassword')" />
      <input id="app-password" data-setting-id="app_password" v-model.trim="form.app_password" type="password" class="setting-input" autocomplete="new-password">
    </div>
    <div>
      <label for="jwt-secret">{{ t('secJwtSecret') }}</label><FieldHelpTip :text="t('helpJWT')" />
      <input id="jwt-secret" data-setting-id="jwt_secret" v-model.trim="form.jwt_secret" type="password" class="setting-input" autocomplete="new-password">
      <p class="mt-2 text-rose-700 dark:text-rose-300">{{ t('helpJWT') }}</p>
    </div>
  </CollapsibleSection>
  <DangerConfirmModal ref="confirmDialog" />
</template>
