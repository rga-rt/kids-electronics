import { toRef } from 'vue'
import { defineNuxtPlugin, useRouter } from '#imports'
import { createSafeUpdate } from '~/composables/useSafeUpdate'

interface Pwa { needRefresh: boolean; updateServiceWorker: (reload?: boolean) => Promise<void> }

// registerType 'prompt': a new version waits until the kid is somewhere safe (see composables/useSafeUpdate.ts).
export default defineNuxtPlugin((nuxtApp) => {
  const router = useRouter()
  // $pwa is provided by a post plugin, so wire up once the app has mounted.
  nuxtApp.hook('app:mounted', () => {
    const pwa = (nuxtApp as unknown as { $pwa?: Pwa }).$pwa
    if (!pwa) return
    const updater = createSafeUpdate({
      needRefresh: toRef(pwa, 'needRefresh'),
      apply: () => pwa.updateServiceWorker(true),
      path: () => router.currentRoute.value.path,
      visibility: () => document.visibilityState,
    })
    router.afterEach(() => { updater.check() })
    document.addEventListener('visibilitychange', () => { updater.check() })
  })
})
