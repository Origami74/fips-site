import { ViteSSG } from 'vite-ssg'
import App from './App.vue'
import HomePage from './pages/HomePage.vue'

const routes = [
  { path: '/', component: HomePage },
  { path: '/blog', component: () => import('./pages/BlogPage.vue') },
]

export const createApp = ViteSSG(
  App,
  {
    routes,
    scrollBehavior(to, _from, savedPosition) {
      if (savedPosition) return savedPosition
      // `#read=…` is the blog's in-page article selector, not a scroll target.
      if (to.hash && !to.hash.startsWith('#read=')) {
        return { el: to.hash, behavior: 'smooth', top: 0 }
      }
      return { top: 0 }
    },
  },
  () => {
    // App initialization complete
  },
)
