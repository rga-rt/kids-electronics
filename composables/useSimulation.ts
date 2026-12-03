import { getCurrentScope, onScopeDispose, ref, toRaw, type Ref } from 'vue'
import type { FromWorker, ToWorker } from '../engine/protocol'
import type { Netlist, SolveResult } from '../engine/types'
import { solve } from '../engine/solve'


/**
 * Worker bridge. `local` is the main-thread fallback: once the worker fails, every later request (and
 * the latest one in flight) is solved with it, so circuits keep working. `confused` turns true the
 * first time even the fallback gives no answer, so the UI can show a friendly message.
 */
export function createSimulation(post: (m: ToWorker) => void, local?: (net: Netlist) => SolveResult): {
  request(net: Netlist): void
  receive(m: FromWorker): void
  fail(): void
  result: Ref<SolveResult | null>
  /** The netlist (as requested) that `result` answers, or null when that isn't known. */
  solvedNet(): Netlist | null
  confused: Ref<boolean>
} {
  const result = ref<SolveResult | null>(null) as Ref<SolveResult | null>
  const confused = ref(false)
  let nextSeq = 1
  let inFlight: number | null = null
  let inFlightNet: Netlist | null = null
  let resultNet: Netlist | null = null
  let pending: Netlist | null = null
  let newestApplied = 0
  let latest: Netlist | null = null
  let failed = false

  function solveHere(net: Netlist) {
    let r: SolveResult
    try {
      r = local!(net)
    } catch {
      r = { ok: false, reason: 'no-converge' }
    }
    resultNet = net
    result.value = r
    if (!r.ok) confused.value = true
  }

  function send(net: Netlist) {
    const seq = nextSeq++
    inFlight = seq
    inFlightNet = net
    post({ type: 'solve', seq, netlist: net })
  }

  return {
    result,
    solvedNet: () => resultNet,
    confused,
    request(net) {
      // The netlist is built fresh per change (toNetlist) and never mutated; reading it through a reactive
      // store wraps it in a proxy, and toRaw hands back the plain object that postMessage can clone.
      const copy = toRaw(net)
      latest = copy
      if (failed && local) solveHere(copy)
      else if (inFlight === null) send(copy)
      else pending = copy
    },
    receive(m) {
      // A seq we never sent (a future one) is ignored; it must not wedge or poison the state.
      if (m.seq >= nextSeq) return
      if (m.seq >= newestApplied) {
        newestApplied = m.seq
        resultNet = m.seq === inFlight ? inFlightNet : null
        result.value = m.result
      }
      if (m.seq === inFlight) {
        inFlight = null
        if (pending) {
          const next = pending
          pending = null
          send(next)
        }
      }
    },
    // The worker failed to load or crashed: nothing is in flight any more (late replies are ignored).
    // With a fallback, the newest circuit is solved here now; without one, the UI sees a not-ok result.
    fail() {
      inFlight = null
      pending = null
      newestApplied = nextSeq
      failed = true
      if (local && latest) solveHere(latest)
      else { resultNet = null; result.value = { ok: false, reason: 'no-converge' } }
    },
  }
}

export function useSimulation(): ReturnType<typeof createSimulation> {
  const worker = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' })
  const sim = createSimulation(m => worker.postMessage(m), solve)
  worker.onmessage = (e: MessageEvent<FromWorker>) => sim.receive(e.data)
  // From here on, circuits are solved on the main thread (createSimulation's fallback).
  const fail = () => { worker.terminate(); sim.fail() }
  worker.onerror = fail
  worker.onmessageerror = fail
  if (getCurrentScope()) onScopeDispose(() => worker.terminate())
  return sim
}
