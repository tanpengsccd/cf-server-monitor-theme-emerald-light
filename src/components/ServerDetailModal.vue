<script setup>
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useClientPreferences } from '../composables/useClientPreferences.js'
import { isServerOnline } from '../utils/api.js'
import { buildAdminEntryUrl } from '../utils/config.js'
import { t } from '../utils/i18n.js'
import ServerDetailContent from './ServerDetailContent.vue'
import ModalDialog from './ui/ModalDialog.vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  server: { type: Object, default: null },
  sysConfig: { type: Object, default: () => ({}) },
  isLoggedIn: { type: Boolean, default: false }
})

const emit = defineEmits(['update:open'])
const router = useRouter()
const { openEditUrl } = useClientPreferences()

const online = computed(() => props.server ? isServerOnline(props.server) : false)
const editUrl = computed(() =>
  props.server && props.isLoggedIn
    ? buildAdminEntryUrl({ editServerId: props.server.id, apiIndex: props.server.apiIndex || 0 })
    : ''
)

const openFullDetailPage = () => {
  if (!props.server) return
  emit('update:open', false)
  router.push({
    name: 'server-detail',
    params: { id: props.server.id },
    query: props.server.apiIndex ? { apiIndex: String(props.server.apiIndex) } : undefined
  })
}
</script>

<template>
  <ModalDialog
    :open="open && Boolean(server)"
    :title="server?.name || ''"
    max-width-class="max-w-5xl"
    @update:open="emit('update:open', $event)"
  >
    <template #header-prefix>
      <span
        class="inline-block size-2.5 shrink-0 rounded-full"
        :class="online ? 'bg-emerald-500' : 'bg-rose-500'"
      />
    </template>

    <template #header-actions>
      <button
        v-if="editUrl"
        type="button"
        class="inline-flex items-center gap-1 rounded-md border border-border/70 px-2.5 py-1 text-xs font-medium text-muted-foreground hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400"
        @click="openEditUrl(editUrl)"
      >
        <Icon icon="tabler:edit" width="14" height="14" />
        <span>{{ t('editNode') }}</span>
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-md border border-border/70 px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        @click="openFullDetailPage"
      >
        <Icon icon="tabler:external-link" width="14" height="14" />
        <span class="hidden sm:inline">{{ t('openFullPage') }}</span>
      </button>
    </template>

    <ServerDetailContent
      v-if="server"
      :server="server"
      :sys-config="sysConfig"
      :is-logged-in="isLoggedIn"
    />
  </ModalDialog>
</template>
