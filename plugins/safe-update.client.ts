/// <reference types="@unplugin-pwa/core/vanillajs" />
import { ref, watch } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import { defineNuxtPlugin, useRouter } from '#imports'
import { createSafeUpdate } from '~/composables/useSafeUpdate'
import { useProfilesStore } from '~/stores/profiles'

// We register the service worker ourselves (nuxt.config.ts: pwa.client.registerPlugin false) to own both halves of
// an update (registerType 'prompt'), each only at a safe point (composables/useSafeUpdate.ts):
// - applying a waiting worker (skipWaiting);
// - reloading into it. The new worker takes control of every open tab when any one of them applies it; vite-pwa's
//   own plugin then reloaded them all at once, even a tab mid-project. onNeedReload lets each tab wait for its own
//   next safe point instead. The first installation never calls it (nothing to reload into).
export default defineNuxtPlugin(() => {
  const router = useRouter()
  const profiles = useProfilesStore()
  const needRefresh = ref(false)
  let activate: () => Promise<void> = async () => {}

  const updater = createSafeUpdate({
    needRefresh,
    apply: () => activate(),
    reload: () => window.location.reload(),
    path: () => router.currentRoute.value.path,
    visibility: () => document.visibilityState,
    idle: () => profiles.blocked,
  })
  activate = registerSW({
    immediate: true,
    onNeedRefresh: () => { needRefresh.value = true },
    onNeedReload: () => updater.needReload(),
  })

  router.afterEach(() => { updater.check() })
  document.addEventListener('visibilitychange', () => { updater.check() })
  watch(() => profiles.blocked, () => { updater.check() })
})
