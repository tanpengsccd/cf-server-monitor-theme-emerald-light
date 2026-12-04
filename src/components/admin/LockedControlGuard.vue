<script setup>
import { Icon } from '@iconify/vue'
import { ref } from 'vue'
import { showAdminToast } from '../../composables/useAdminSession.js'

const props = defineProps({
  locked: { type: Boolean, default: false },
  reason: { type: String, default: '' },
  block: { type: Boolean, default: true },
  tooltipPosition: { type: String, default: 'top' } // 'top' | 'bottom'
})

const hovered = ref(false)

const handleMouseEnter = () => {
  if (props.locked) hovered.value = true
}

const handleClickCapture = (event) => {
  if (!props.locked) return
  event.stopPropagation()
  event.preventDefault()
  hovered.value = true
  if (props.reason) {
    showAdminToast(props.reason, 'error', 3400)
  }
}
</script>

<template>
  <div
    class="relative"
    :class="[
      block ? 'block w-full' : 'inline-block',
      locked ? 'cursor-not-allowed' : ''
    ]"
    @mouseenter="handleMouseEnter"
    @mouseleave="hovered = false"
    @click.capture="handleClickCapture"
  >
    <div :class="locked ? 'pointer-events-none select-none opacity-50' : ''">
      <slot />
    </div>

    <Transition name="fade">
      <div
        v-if="locked && hovered && reason"
        role="tooltip"
        class="pointer-events-none absolute right-0 z-50 flex max-w-xs items-start gap-2 rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-[11px] font-medium leading-relaxed text-slate-100 shadow-xl dark:border-slate-600/80 dark:bg-slate-800"
        :class="tooltipPosition === 'bottom' ? 'top-full mt-1.5' : 'bottom-full mb-1.5'"
      >
        <Icon icon="tabler:lock" width="13" height="13" class="mt-0.5 shrink-0 text-amber-400" />
        <span>{{ reason }}</span>
      </div>
    </Transition>
  </div>
</template>
