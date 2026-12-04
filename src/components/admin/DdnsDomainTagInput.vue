<script setup>
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import { isValidFqdn, parseDdnsDomains } from '../../utils/adminApi.js'
import { t } from '../../utils/i18n.js'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue', 'validation-error'])

const inputRef = ref(null)
const draft = ref('')
const invalidHint = ref('')

const domains = computed(() => parseDdnsDomains(props.modelValue))

const commitDraft = () => {
  const raw = draft.value.trim()
  if (!raw) {
    invalidHint.value = ''
    return true
  }
  const incoming = parseDdnsDomains(raw)
  const invalid = incoming.filter(d => !isValidFqdn(d))
  if (invalid.length > 0) {
    invalidHint.value = `${t('ddnsInvalidFqdn')}: ${invalid.join(', ')}`
    emit('validation-error', invalidHint.value)
    return false
  }
  invalidHint.value = ''
  const merged = [...domains.value]
  for (const d of incoming) {
    if (!merged.includes(d)) merged.push(d)
  }
  emit('update:modelValue', merged.join(','))
  draft.value = ''
  return true
}

const removeDomain = (target) => {
  if (props.disabled) return
  const next = domains.value.filter(d => d !== target)
  emit('update:modelValue', next.join(','))
}

const handleKeydown = (e) => {
  if (props.disabled) return
  if (e.key === 'Enter' || e.key === ',' || e.key === ';' || e.key === ' ') {
    if (draft.value.trim()) {
      e.preventDefault()
      commitDraft()
    } else if (e.key === 'Enter') {
      e.preventDefault()
    }
    return
  }
  if (e.key === 'Backspace' && !draft.value && domains.value.length > 0) {
    removeDomain(domains.value[domains.value.length - 1])
  }
}

const handlePaste = (e) => {
  const pasted = e.clipboardData?.getData('text') || ''
  if (/[,;\n\r\t ]/.test(pasted)) {
    e.preventDefault()
    draft.value = draft.value ? `${draft.value},${pasted}` : pasted
    commitDraft()
  }
}

defineExpose({
  commitDraft,
  focus: () => inputRef.value?.focus()
})
</script>

<template>
  <div class="space-y-1.5">
    <div
      class="flex min-h-[76px] flex-wrap content-start items-center gap-1.5 rounded-xl border border-input bg-background px-2.5 py-2 transition-colors focus-within:border-emerald-500"
      :class="disabled ? 'opacity-60' : 'cursor-text'"
      @click="inputRef?.focus()"
    >
      <span
        v-for="fqdn in domains"
        :key="fqdn"
        class="inline-flex items-center gap-1 rounded-md border border-border bg-muted/70 px-2 py-0.5 font-mono text-[11px] font-medium text-foreground"
      >
        <span>{{ fqdn }}</span>
        <button
          v-if="!disabled"
          type="button"
          class="inline-flex size-4 items-center justify-center rounded text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500"
          :aria-label="`Remove ${fqdn}`"
          @click.stop="removeDomain(fqdn)"
        >
          <Icon icon="tabler:x" width="11" height="11" />
        </button>
      </span>

      <input
        ref="inputRef"
        v-model="draft"
        type="text"
        :disabled="disabled"
        :placeholder="domains.length === 0 ? (placeholder || t('ddnsMultiDomainPlaceholder')) : t('ddnsMultiDomainMorePlaceholder')"
        class="min-w-[180px] flex-1 bg-transparent py-0.5 font-mono text-xs text-foreground placeholder:font-sans placeholder:text-muted-foreground/75 focus:outline-none"
        @keydown="handleKeydown"
        @blur="commitDraft"
        @paste="handlePaste"
      >
    </div>

    <div v-if="invalidHint" class="flex items-center gap-1 text-[11px] font-medium text-rose-500">
      <Icon icon="tabler:alert-circle" width="13" height="13" />
      <span>{{ invalidHint }}</span>
    </div>
    <p v-else class="text-[11px] text-muted-foreground">
      {{ t('ddnsMultiDomainHint') }}
    </p>
  </div>
</template>
