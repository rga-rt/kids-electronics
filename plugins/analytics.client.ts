import { defineNuxtPlugin, useRouter, useRuntimeConfig } from '#imports'
import { createAnalytics } from '~/lib/analytics'

// Page-view counts only, no ad signals (see lib/analytics.ts). Enabled by setting NUXT_PUBLIC_GA_ID at build time.
export default defineNuxtPlugin(() => {
  const router = useRouter()
  const { gaId } = useRuntimeConfig().public as { gaId?: string }
  const w = window as Window & { dataLayer?: unknown[] }

  const analytics = createAnalytics({
    id: gaId,
    dev: Boolean(import.meta.dev),
    online: () => navigator.onLine,
    origin: location.origin,
    // First visits bounce through guards (/mapa → / → /bienvenida): count only where the kid lands.
    settleMs: 1000,
    loadScript: (src) => {
      const s = document.createElement('script')
      s.async = true
      s.src = src
      document.head.appendChild(s)
    },
    // gtag.js expects the `arguments` object itself on the dataLayer.
    gtag: function () {
      // eslint-disable-next-line prefer-rest-params
      (w.dataLayer ||= []).push(arguments)
    },
  })

  const begin = () => {
    analytics.start()
    analytics.pageView(router.currentRoute.value.fullPath)
  }
  begin()
  // Launched offline: count the visit once the device is back online.
  if (!analytics.enabled) window.addEventListener('online', begin, { once: true })
  router.afterEach(to => analytics.pageView(to.fullPath))
})
