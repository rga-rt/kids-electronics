// A new app version (a waiting service worker) is applied, and a page reloaded into it, only at a safe point:
// never during a project, onboarding or the Taller libre, where a kid's circuit or answers would be lost.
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
  /** Activates the waiting worker (vite-pwa's updateServiceWorker); the reload follows through needReload(). */
  apply: () => Promise<void> | void
  /** Reloads the page into the new version. */
  reload: () => void
  path: () => string
  visibility: () => DocumentVisibilityState
  /** Nothing on screen to lose yet (storage still waiting behind the blocked message): any point is safe. */
  idle?: () => boolean
}

/**
 * Applies the waiting update once, at the first safe point, and reloads into a new version only at a safe point:
 * the new worker takes control of every open tab when any one of them applies it, so a tab mid-project keeps its
 * project and reloads at its next safe point. Call `check()` on route and visibility changes, and `needReload()`
 * when the new version takes control of this page (vite-pwa's onNeedReload).
 */
export function createSafeUpdate(o: SafeUpdateOptions) {
  let applied = false
  let reloadDue = false
  const safe = () => o.idle?.() === true || isSafePoint(o.path(), o.visibility())
  function check() {
    if (!safe()) return false
    if (reloadDue) {
      reloadDue = false
      o.reload()
      return true
    }
    if (applied || !o.needRefresh.value) return false
    applied = true
    void o.apply()
    return true
  }
  function needReload() {
    reloadDue = true
    check()
  }
  watch(o.needRefresh, () => check())
  return { check, needReload }
}
