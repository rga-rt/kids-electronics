import { getCurrentScope, onScopeDispose } from 'vue'

type Handle = ReturnType<typeof setTimeout>

/**
 * setTimeout with bookkeeping: `later` schedules, `cancel` drops one, `clear` drops all. Everything still
 * pending is cleared when the calling scope (component or effect scope) is disposed.
 */
export function useTimers() {
  const pending = new Set<Handle>()
  function later(ms: number, fn: () => void): Handle {
    const h = setTimeout(() => { pending.delete(h); fn() }, ms)
    pending.add(h)
    return h
  }
  function cancel(h: Handle | null | undefined) {
    if (h === null || h === undefined) return
    clearTimeout(h)
    pending.delete(h)
  }
  function clear() {
    for (const h of pending) clearTimeout(h)
    pending.clear()
  }
  if (getCurrentScope()) onScopeDispose(clear)
  return { later, cancel, clear }
}
