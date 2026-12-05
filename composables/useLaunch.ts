import { onScopeDispose, ref, watch, getCurrentScope, type Ref } from 'vue'
import { useTimers } from './useTimers'

/** How long a motor needs enough volts before its propeller takes off. */
export const LAUNCH_HOLD_MS = 400
/** How long the propeller is in the air. */
export const FLIGHT_MS = 1000
// A backgrounded tab delivers one huge frame; never let it launch instantly.
const MAX_DT_MS = 100

/** The launch rule: one launch per stretch of `ready`, once it has lasted LAUNCH_HOLD_MS. */
export function useLaunch(): { step(id: string, ready: boolean, dtMs: number): boolean; launched: Ref<Set<string>> } {
  const held = new Map<string, number>()
  const launched = ref(new Set<string>())
  /** Advances motor `id` by `dtMs`; true on the step a launch starts. */
  function step(id: string, ready: boolean, dtMs: number): boolean {
    if (!ready) {
      held.delete(id)
      if (launched.value.has(id)) launched.value = without(launched.value, id)
      return false
    }
    if (launched.value.has(id)) return false
    const ms = (held.get(id) ?? 0) + dtMs
    held.set(id, ms)
    if (ms < LAUNCH_HOLD_MS) return false
    held.delete(id)
    launched.value = new Set(launched.value).add(id)
    return true
  }
  return { step, launched }
}

const without = (set: Set<string>, id: string) => new Set([...set].filter((x) => x !== id))

/**
 * Runs the launch rule in real time for the motors that have enough volts (`ready`: their ids) and tracks the
 * propellers in the air. A flight lasts FLIGHT_MS and finishes even if the power is cut meanwhile.
 * The frame loop only runs while some ready motor has yet to launch.
 */
export function useLaunchClock(ready: () => string[]) {
  const { step, launched } = useLaunch()
  const flying = ref(new Set<string>())
  const { later } = useTimers()
  let ids: string[] = []
  let handle: number | null = null
  let last = 0

  function fly(id: string) {
    // Still in the air from the last time: it has to land first.
    if (flying.value.has(id)) return
    flying.value = new Set(flying.value).add(id)
    later(FLIGHT_MS, () => { flying.value = without(flying.value, id) })
  }
  function frame() {
    handle = null
    const now = performance.now()
    const dt = Math.min(MAX_DT_MS, Math.max(0, now - last))
    last = now
    for (const id of ids) if (step(id, true, dt)) fly(id)
    schedule()
  }
  function schedule() {
    if (handle === null && ids.some((id) => !launched.value.has(id))) handle = globalThis.requestAnimationFrame(frame)
  }
  watch(ready, (next) => {
    for (const id of ids) if (!next.includes(id)) step(id, false, 0)
    ids = next
    if (handle === null) last = performance.now()
    schedule()
  }, { immediate: true })
  if (getCurrentScope()) onScopeDispose(() => { if (handle !== null) globalThis.cancelAnimationFrame(handle) })
  return { flying, launched }
}
