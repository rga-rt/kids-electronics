import { getCurrentScope, onScopeDispose, ref, shallowRef, toRaw, type Ref } from 'vue'
import type { FromWorker, ToWorker } from '../engine/protocol'
import type { Netlist, SolveResult } from '../engine/types'
import { solve } from '../engine/solve'
import { Transient, hasReactive } from '../engine/transient'


/**
 * Worker bridge. `local` is the main-thread fallback: once the worker fails, every later request (and
 * the latest one in flight) is solved with it, so circuits keep working. `confused` turns true the
 * first time even the fallback gives no answer, so the UI can show a friendly message.
 */
export interface SimulationOpts {
  /** Schedules the main-thread fallback's time loop (default requestAnimationFrame). */
  raf?: (cb: () => void) => number
  caf?: (h: number) => void
  /** Wall-clock milliseconds (default performance.now). */
  now?: () => number
}

export function createSimulation(post: (m: ToWorker) => void, local?: (net: Netlist) => SolveResult, opts: SimulationOpts = {}): {
  request(net: Netlist): void
  receive(m: FromWorker): void
  fail(): void
  discharge(id: string): void
  pause(): void
  resume(): void
  /** Stops the main-thread time loop (the worker is the caller's to terminate). */
  dispose(): void
  /** Simulated seconds of the circuit that changes over time (0 for plain circuits). */
  time: Ref<number>
  result: Ref<SolveResult | null>
  /** The netlist (as requested) that `result` answers, or null when that isn't known. */
  solvedNet(): Netlist | null
  confused: Ref<boolean>
} {
  // Every consumer replaces or reads it (none mutates or deep-watches), so a shallow ref saves the deep proxying per frame.
  const result = shallowRef<SolveResult | null>(null) as Ref<SolveResult | null>
  const confused = ref(false)
  const time = ref(0)
  const raf = opts.raf ?? ((cb: () => void) => globalThis.requestAnimationFrame(cb))
  const caf = opts.caf ?? ((h: number) => globalThis.cancelAnimationFrame(h))
  const now = opts.now ?? (() => performance.now())
  let nextSeq = 1
  let inFlight: number | null = null
  let inFlightNet: Netlist | null = null
  let inFlightIsRun = false
  // The run whose frames are being applied, and the netlist it answers. 0 when the last answer was a plain result.
  let runSeq = 0
  let runNet: Netlist | null = null
  let resultNet: Netlist | null = null
  let pending: Netlist | null = null
  let newestApplied = 0
  let latest: Netlist | null = null
  let failed = false
  let paused = false
  // Main-thread time loop (after fail()). Charge resets on failure: the worker's Transient is gone, so this one starts fresh.
  let tr: Transient | null = null
  let handle: number | null = null
  let lastMs = 0

  function stopLoop() {
    if (handle !== null) caf(handle)
    handle = null
  }
  /** Publishes one frame; true when the circuit has settled. */
  function publishLocal(dt: number): boolean {
    let settled = false
    let out: { result: SolveResult; t: number }
    try {
      out = tr!.advance(dt)
      settled = tr!.settled
    } catch {
      out = { result: { ok: false, reason: 'no-converge' }, t: tr!.t }
    }
    result.value = out.result
    time.value = out.t
    if (!out.result.ok) confused.value = true
    return settled
  }
  function localTick() {
    handle = null
    const t = now()
    const dt = Math.max(0, (t - lastMs) / 1000)
    lastMs = t
    // A settled circuit goes idle until it is edited, emptied or the tab comes back.
    if (!publishLocal(dt)) handle = raf(localTick)
  }
  function startLoop() {
    stopLoop()
    lastMs = now()
    handle = raf(localTick)
  }
  function runHere(net: Netlist) {
    if (tr) tr.setNetlist(net)
    else tr = new Transient(net)
    resultNet = net
    publishLocal(0)
    if (!paused && handle === null) startLoop()
  }

  function solveHere(net: Netlist) {
    stopLoop()
    tr = null
    runSeq = 0
    time.value = 0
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
    inFlightIsRun = hasReactive(net)
    // Once a plain solve is posted, frames of any older run must not overwrite its answer.
    if (!inFlightIsRun) runSeq = 0
    post({ type: inFlightIsRun ? 'run' : 'solve', seq, netlist: net })
  }

  return {
    result,
    time,
    solvedNet: () => resultNet,
    confused,
    request(net) {
      // The netlist is built fresh per change (toNetlist) and never mutated; reading it through a reactive
      // store wraps it in a proxy, and toRaw hands back the plain object that postMessage can clone.
      const copy = toRaw(net)
      latest = copy
      if (failed && hasReactive(copy)) runHere(copy)
      else if (failed && local) solveHere(copy)
      else if (inFlight === null) send(copy)
      else pending = copy
    },
    receive(m) {
      // A seq we never sent (a future one) is ignored; it must not wedge or poison the state.
      if (m.seq >= nextSeq) return
      if (m.type === 'frame') {
        // Only the applied run and the run in flight may speak; older runs and plain-solve seqs are ignored.
        const live = m.seq === runSeq || (m.seq === inFlight && inFlightIsRun)
        if (live && m.seq >= newestApplied) {
          newestApplied = m.seq
          if (m.seq !== runSeq) { runSeq = m.seq; runNet = inFlightNet }
          resultNet = runNet
          result.value = m.result
          time.value = m.t
        }
      } else if (m.seq >= newestApplied) {
        newestApplied = m.seq
        resultNet = m.seq === inFlight ? inFlightNet : null
        runSeq = 0
        time.value = 0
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
      runSeq = 0
      failed = true
      if (latest && hasReactive(latest)) runHere(latest)
      else if (local && latest) solveHere(latest)
      else { resultNet = null; result.value = { ok: false, reason: 'no-converge' } }
    },
    discharge(id) {
      if (failed) {
        if (tr) { tr.discharge(id); publishLocal(0); if (!paused && handle === null) startLoop() }
      } else post({ type: 'discharge', id })
    },
    pause() {
      paused = true
      if (failed) stopLoop()
      else post({ type: 'pause' })
    },
    resume() {
      paused = false
      if (failed) { if (tr) startLoop() } // the clock restarts now: no catch-up burst
      else post({ type: 'resume' })
    },
    dispose: stopLoop,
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
  const onVisibility = () => (document.hidden ? sim.pause() : sim.resume())
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
    if (document.hidden) sim.pause()
  }
  if (getCurrentScope()) {
    onScopeDispose(() => {
      worker.terminate()
      sim.dispose()
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    })
  }
  return sim
}
