<script setup>
import { Icon } from '@iconify/vue'
import { showAdminToast } from '../../composables/useAdminSession.js'
import FieldHelpTip from './FieldHelpTip.vue'

defineProps({
  locked: Boolean,
  reason: { type: String, required: true },
  block: { type: Boolean, default: true },
  actionLabel: String,
  action: Function
})
</script>

<template>
  <div class="min-w-0 max-w-full" :class="block ? 'block w-full' : 'inline-block'">
    <div class="relative" :class="{ 'pr-7': locked }">
      <fieldset :disabled="locked" :inert="locked" class="min-w-0" :class="{ 'pointer-events-none select-none opacity-65': locked }">
        <slot />
      </fieldset>
      <FieldHelpTip v-if="locked" block class="absolute inset-0" :text="reason">
        <button type="button" data-lock-trigger class="flex size-full cursor-not-allowed justify-end rounded-lg"
          :class="block ? 'items-start' : 'items-center'"
          :aria-label="reason" @click.stop.prevent="showAdminToast(reason, 'error')">
          <span class="rounded-md bg-amber-500/10 p-1 text-amber-800 dark:text-amber-300">
            <Icon icon="tabler:lock" width="15" />
          </span>
        </button>
      </FieldHelpTip>
    </div>
    <button v-if="locked && action && actionLabel" type="button"
      class="mt-1 inline-flex min-h-8 items-center gap-1 rounded-md text-xs font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
      @click.stop="action()">{{ actionLabel }} ↗</button>
  </div>
</template>
