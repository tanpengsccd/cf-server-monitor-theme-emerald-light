import { nextTick, shallowRef, watch } from 'vue'
import { useAdminSession } from '../../composables/useAdminSession.js'

// 等待目标页和 get_settings 都就绪，避免固定延时在慢网下丢失定位。
const pending = shallowRef(null)
const { navigateAdmin, activeAdminTab, activeSettingsSection, highlightSetting } = useAdminSession()

export function jumpToSetting(id, section = activeSettingsSection.value, tab = 'settings') {
  navigateAdmin(tab, section)
  pending.value = { id, tab, section }
}

export function useSettingFocus(loading) {
  watch([pending, loading, activeAdminTab, activeSettingsSection], async ([target, busy, tab, section]) => {
    if (!target || busy) return
    if (target.tab !== tab || (tab === 'settings' && target.section !== section)) {
      pending.value = null
      return
    }
    await nextTick()
    if (pending.value !== target) return
    const el = document.querySelector(`[data-setting-id="${CSS.escape(target.id)}"]`)
    pending.value = null
    if (!el) return
    el.dispatchEvent(new Event('reveal-setting', { bubbles: true }))
    await nextTick()
    const field = 'input:not(:disabled), textarea:not(:disabled), select:not(:disabled)'
    const focus = el.matches(field) ? el : el.querySelector(field) || el.querySelector('button:not(:disabled)') || el
    const anchor = el.matches('section') ? el.querySelector('button') : focus
    if (!anchor?.isConnected) return
    anchor.focus({ preventScroll: true })
    anchor.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    highlightSetting(target.id)
    anchor.classList.add('setting-highlight')
    setTimeout(() => anchor.classList.remove('setting-highlight'), 2600)
  }, { flush: 'post', immediate: true })
}
