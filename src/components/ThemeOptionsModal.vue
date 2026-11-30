<script setup>
import { reactive, ref, watch } from 'vue'
import { useThemeOptions } from '../composables/useThemeOptions.js'
import { t } from '../utils/i18n.js'
import ModalDialog from './ui/ModalDialog.vue'

const props = defineProps({
  open: { type: Boolean, default: false }
})

const emit = defineEmits(['update:open'])

const { themeOptions, savingThemeOptions, persistThemeOptions } = useThemeOptions()
const form = reactive({ ...themeOptions })
const feedback = ref('')
const feedbackError = ref(false)

watch(() => props.open, (isOpen) => {
  if (isOpen) {
    Object.assign(form, themeOptions)
    feedback.value = ''
    feedbackError.value = false
  }
})

const handleSave = async () => {
  feedback.value = ''
  feedbackError.value = false
  try {
    await persistThemeOptions({ ...form }, 0)
    feedback.value = t('themeOptionsSaved')
  } catch (err) {
    feedbackError.value = true
    feedback.value = `${t('themeOptionsFailed')}: ${err?.message || ''}`
  }
}
</script>

<template>
  <ModalDialog
    :open="open"
    :title="t('themeOptionsTitle')"
    max-width-class="max-w-lg"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-4 text-xs">
      <p class="text-muted-foreground">{{ t('themeOptionsSubtitle') }}</p>

      <div class="space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <label class="font-medium">{{ t('defaultViewModeLabel') }}</label>
          <select
            v-model="form.defaultViewMode"
            class="rounded-md border border-input bg-background px-2.5 py-1 text-xs"
          >
            <option value="list">{{ t('viewList') }}</option>
            <option value="card">{{ t('viewCard') }}</option>
          </select>
        </div>

        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span class="font-medium">{{ t('defaultDetailModeLabel') }}</span>
          <input v-model="form.defaultDetailMode" type="checkbox" class="size-4 accent-emerald-600">
        </label>

        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span class="font-medium">{{ t('defaultWorldMapLabel') }}</span>
          <input v-model="form.defaultShowWorldMap" type="checkbox" class="size-4 accent-emerald-600">
        </label>

        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span class="font-medium">{{ t('defaultOfflineLastLabel') }}</span>
          <input v-model="form.offlineNodesLast" type="checkbox" class="size-4 accent-emerald-600">
        </label>

        <div class="border-t border-border/60 pt-2.5 space-y-2">
          <label class="flex cursor-pointer items-center justify-between gap-2">
            <span class="font-medium">{{ t('alertEnabledLabel') }}</span>
            <input v-model="form.alertEnabled" type="checkbox" class="size-4 accent-emerald-600">
          </label>
          <input
            v-if="form.alertEnabled"
            v-model="form.alertTitle"
            type="text"
            :placeholder="t('alertTitleLabel')"
            class="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
          >
          <textarea
            v-if="form.alertEnabled"
            v-model="form.alertContent"
            rows="3"
            :placeholder="t('alertContentLabel')"
            class="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
          />
        </div>

        <div class="border-t border-border/60 pt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            v-model="form.icpNumber"
            type="text"
            :placeholder="t('icpNumberLabel')"
            class="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
          >
          <input
            v-model="form.policeNumber"
            type="text"
            :placeholder="t('policeNumberLabel')"
            class="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
          >
        </div>
      </div>

      <div
        v-if="feedback"
        class="rounded-lg px-3 py-2 text-xs"
        :class="feedbackError ? 'bg-rose-500/15 text-rose-500' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'"
      >
        {{ feedback }}
      </div>

      <div class="flex justify-end gap-2 border-t border-border/60 pt-3">
        <button
          type="button"
          class="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-muted"
          @click="emit('update:open', false)"
        >
          {{ t('close') }}
        </button>
        <button
          type="button"
          class="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          :disabled="savingThemeOptions"
          @click="handleSave"
        >
          {{ savingThemeOptions ? t('themeOptionsSaving') : t('themeOptionsSave') }}
        </button>
      </div>
    </div>
  </ModalDialog>
</template>
