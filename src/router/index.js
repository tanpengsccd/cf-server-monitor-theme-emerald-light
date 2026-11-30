import { createRouter, createWebHashHistory } from 'vue-router'

/**
 * Route contract strictly per theme-ai-prompt.md:
 * - Home:   /#/
 * - Detail: /#/server/:id
 * - NO admin route inside third-party theme (admin entry always jumps to /admin#/admin).
 */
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
    path: '/:pathMatch(.*)*',
    redirect: '/'
  }
]

export const router = createRouter({
  history: createWebHashHistory(),
  routes
})

export default router
