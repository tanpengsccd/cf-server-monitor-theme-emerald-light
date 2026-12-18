import { createRouter, createWebHashHistory } from 'vue-router'
import { resolveNormalizedAdminEntryTarget } from '../utils/adminEntryUrl.js'

/**
 * Gen-2 entry normalization:
 * If loaded at /admin (via Worker serving admin.html), normalize empty/root/admin hash
 * to #/admin while preserving query params and explicit SPA routes like #/server/:id.
 */
function normalizeAdminEntryUrl() {
  if (typeof window === 'undefined') return
  const { pathname, search, hash } = window.location
  const target = resolveNormalizedAdminEntryTarget(pathname, search, hash)
  if (target) {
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
