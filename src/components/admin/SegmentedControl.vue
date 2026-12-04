<script setup>
const props = defineProps({
  modelValue: { type: [String, Number, Boolean], default: '' },
  options: { type: Array, required: true }, // [{ value, label }]
  disabled: { type: Boolean, default: false },
  size: { type: String, default: 'md' }, // 'sm' | 'md'
  wrap: { type: Boolean, default: true }
})

const emit = defineEmits(['update:modelValue'])

const selectOption = (value) => {
  if (!props.disabled) {
    emit('update:modelValue', value)
  }
}
</script>

<template>
  <div
    role="radiogroup"
    class="inline-flex max-w-full items-center gap-0.5 rounded-lg border border-input bg-muted/55 p-0.5"
    :class="[wrap ? 'flex-wrap' : 'flex-nowrap', disabled ? 'opacity-60' : '']"
  >
    <button
      v-for="opt in options"
      :key="String(opt.value)"
      type="button"
      role="radio"
      :aria-checked="modelValue === opt.value"
      :disabled="disabled"
      class="rounded-md font-medium transition-colors whitespace-nowrap disabled:cursor-not-allowed"
      :class="[
        size === 'sm' ? 'h-7 px-2 text-[11px]' : 'h-8 px-2.5 text-xs',
        modelValue === opt.value
          ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950'
          : 'text-muted-foreground hover:bg-background/70 hover:text-foreground'
      ]"
      @click="selectOption(opt.value)"
    >
      {{ opt.label }}
    </button>
  </div>
</template>
