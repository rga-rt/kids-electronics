import { getCurrentScope, onScopeDispose, watch } from 'vue'
import type { Ref } from 'vue'
import type { useWorkbenchStore } from '~/stores/workbench'
import type { SolveResult } from '~/engine/types'
import { stepHealth } from '~/engine/health'

// A backgrounded tab delivers one huge frame; never let it pop parts instantly.
const MAX_DT_MS = 100

// Advances part health in real time while the circuit is solved and something is overloaded.
// Idle otherwise (the loop stops and the counters are reset by one last zero-length step).
export function useHealthTicker(opts: {
  store: ReturnType<typeof useWorkbenchStore>
  result: Ref<SolveResult | null>
  onPop: (id: string) => void
}) {
  const { store, result, onPop } = opts
  let handle: number | null = null
  let last = 0

  function okResult() {
    const r = result.value
    return r && r.ok ? r : null
  }
  /** Is anything in the circuit overloaded right now? (A zero-length step changes nothing that is overloaded.) */
  function anyOverloaded(): boolean {
    const r = okResult()
    return r !== null && stepHealth(store.health, store.netlist, r, 0).overloaded
  }
  /** Advances health by `dt` ms; true while something is still overloaded afterwards. */
  function step(dt: number): boolean {
    const r = okResult()
    const prev = store.health
    if (!r) {
      // A failed solve says nothing about load: drop accumulated overload time so stale time can't pop a part.
      let dirty = false
      const cleared: typeof prev = {}
      for (const [id, h] of Object.entries(prev)) {
        if (!h.popped && h.overloadedMs > 0) { cleared[id] = { overloadedMs: 0, popped: false }; dirty = true }
        else cleared[id] = h
      }
      if (dirty) store.health = cleared
      return false
    }
    const { health: next, overloaded, changed } = stepHealth(prev, store.netlist, r, dt)
    if (changed) {
      store.health = next
      for (const [id, h] of Object.entries(next)) if (h.popped && !prev[id]?.popped) onPop(id)
    }
    return overloaded
  }
  function frame() {
    handle = null
    const now = performance.now()
    const dt = Math.min(MAX_DT_MS, Math.max(0, now - last))
    last = now
    if (step(dt)) handle = globalThis.requestAnimationFrame(frame)
    else step(0)
  }
  function start() {
    if (handle !== null) return
    last = performance.now()
    handle = globalThis.requestAnimationFrame(frame)
  }
  function stop() {
    if (handle !== null) globalThis.cancelAnimationFrame(handle)
    handle = null
  }

  watch(
    [result, () => store.netlistKey],
    () => {
      if (anyOverloaded()) start()
      else if (handle !== null) { stop(); step(0) }
      else if (!okResult()) step(0)
    },
    { immediate: true },
  )
  if (getCurrentScope()) onScopeDispose(stop)
  return { stop }
}
