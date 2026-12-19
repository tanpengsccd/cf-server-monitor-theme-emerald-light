<script setup>
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'

const props = defineProps({
  id: { type: String, required: true },
  title: { type: String, required: true },
  subtitle: String,
  icon: { type: String, default: 'tabler:adjustments' },
  badge: String,
  tone: { type: String, default: 'neutral' },
  defaultOpen: Boolean,
  open: { type: Boolean, default: undefined }
})
const emit = defineEmits(['update:open'])
const local = ref(props.defaultOpen)
const expanded = computed(() => props.open ?? local.value)
const animate = ref(false)
function setOpen(value, pointer = false) {
  animate.value = pointer
  local.value = value
  emit('update:open', value)
}
defineExpose({ expand: () => setOpen(true) })
</script>

<template>
  <section :data-setting-id="id" class="setting-section min-w-0 scroll-my-24 rounded-xl border border-border bg-card text-xs text-foreground"
    :class="{ 'with-motion': animate }" @reveal-setting="setOpen(true)" @invalid.capture="setOpen(true)">
    <h2>
      <button type="button" :aria-expanded="expanded" :aria-controls="'body-' + id"
        class="section-trigger flex w-full items-center gap-3 rounded-xl p-4 text-left sm:px-5"
        @click="setOpen(!expanded, $event.detail > 0)">
        <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <Icon :icon="icon" width="18" />
        </span>
        <span class="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <span class="min-w-0 grow basis-56 wrap-anywhere">
            <span class="block text-sm font-semibold leading-5">{{ title }}</span>
            <span v-if="subtitle" class="mt-1 block font-normal text-muted-foreground">{{ subtitle }}</span>
          </span>
          <span v-if="badge" class="max-w-full rounded-lg px-2 py-1 font-medium tabular-nums wrap-anywhere"
            :class="tone === 'on' ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : tone === 'warning' ? 'bg-amber-500/10 text-amber-900 dark:text-amber-300' : 'bg-muted text-muted-foreground'">{{ badge }}</span>
        </span>
        <Icon icon="tabler:chevron-down" width="17" class="chevron shrink-0 text-muted-foreground" :class="{ 'rotate-180': expanded }" />
      </button>
    </h2>
    <Transition name="disclose">
      <div v-show="expanded" :id="'body-' + id" :inert="!expanded" class="space-y-4 border-t border-border p-4 sm:p-5">
        <slot />
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.setting-section .setting-section { border-radius: 10px; background: var(--background); }
@media (hover: hover) and (pointer: fine) {
  .section-trigger:hover { background: var(--muted); }
}
@media (prefers-reduced-motion: no-preference) {
  .section-trigger { transition: transform 120ms cubic-bezier(.23,1,.32,1), background-color 120ms ease; }
  .section-trigger:active:not(:focus-visible) { transform: scale(.99); }
  .with-motion .chevron { transition: transform 180ms cubic-bezier(.23,1,.32,1); }
  .with-motion > .disclose-enter-active { transition: opacity 180ms ease, transform 180ms cubic-bezier(.23,1,.32,1); }
  .with-motion > .disclose-leave-active { transition: opacity 120ms ease, transform 120ms ease; }
  .disclose-enter-from, .disclose-leave-to { transform: translateY(-4px); opacity: 0; }
}
</style>
