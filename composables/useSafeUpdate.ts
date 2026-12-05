// A new app version (a waiting service worker) is applied only at a safe point, because applying it
// reloads the page: never during a project, onboarding or the Taller libre, where a kid's circuit or answers would be lost.
// Safe points: the picker (/) or the map (/mapa), or any other non-protected page once it is hidden.
import { watch, type Ref } from 'vue'

const PROTECTED = [/^\/proyecto(\/|$)/i, /^\/bienvenida(\/|$)/i, /^\/taller(\/|$)/i]
const SAFE_VISIBLE = new Set(['/', '/mapa'])

/** Can a waiting update be applied (page reload) right now? */
export function isSafePoint(path: string, visibility: DocumentVisibilityState): boolean {
  const p = path.replace(/\/+$/, '') || '/'
  if (PROTECTED.some((re) => re.test(p))) return false
  return SAFE_VISIBLE.has(p) || visibility === 'hidden'
}

export interface SafeUpdateOptions {
  /** True once a new service worker is installed and waiting. */
  needRefresh: Ref<boolean>
  /** Activates the waiting worker and reloads (vite-pwa's updateServiceWorker(true)). */
  apply: () => Promise<void> | void
  path: () => string
  visibility: () => DocumentVisibilityState
}

/** Applies the waiting update once, at the first safe point. Call `check()` on route and visibility changes. */
export function createSafeUpdate(o: SafeUpdateOptions) {
  let applied = false
  function check() {
    if (applied || !o.needRefresh.value || !isSafePoint(o.path(), o.visibility())) return false
    applied = true
    void o.apply()
    return true
  }
  watch(o.needRefresh, () => check())
  return { check }
}
