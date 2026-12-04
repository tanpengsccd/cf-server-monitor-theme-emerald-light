import { createRouter, createWebHashHistory } from 'vue-router'

/**
 * Gen-2 entry normalization:
 * If loaded at /admin (via Worker serving admin.html), normalize URL hash to #/admin
 * while preserving query params such as ?edit=<serverId>&apiIndex=<n>&tab=<tab>.
 */
function normalizeAdminEntryUrl() {
  if (typeof window === 'undefined') return
  const { pathname, search, hash } = window.location
  if (pathname !== '/admin' && !pathname.startsWith('/admin/')) return
  const match = /^#\/?admin(\?.*)?$/.exec(hash || '')
  const suffix = match?.[1] || search || ''
  const target = `/admin#/admin${suffix}`
  if (target !== `${pathname}${search}${hash}`) {
    window.history.replaceState(null, '', target)
  }
}

normalizeAdminEntryUrl()

const routes = [
  {
    path: '/',
    name: 'dashboard',
    component: () => import('../views/Dashboard.vue')
  },
  {
    path: '/server/:id',
    name: 'server-detail',
    component: () => import('../views/ServerDetail.vue')
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('../views/AdminConsole.vue')
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/'
  }
]

export const router = createRouter({
  history: createWebHashHistory(),
  routes
})

export default router
