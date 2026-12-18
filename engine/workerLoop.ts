import type { FromWorker, ToWorker } from './protocol'
import { Transient } from './transient'
import type { SolveResult } from './types'

/** About 30 frames per second. */
export const FRAME_MS = 33

/**
 * The time loop of the worker, free of globals so tests can drive it: `now` is wall-clock milliseconds,
 * `schedule(fn, ms)` runs `fn` later and returns a canceller. Handles run / discharge / fastForward / pause / resume;
 * `stop()` is called when a plain `solve` arrives.
 */
export function createWorkerLoop(io: {
  post: (m: FromWorker) => void
  now: () => number
  schedule: (fn: () => void, ms: number) => () => void
}) {
  let tr: Transient | null = null
  let seq = 0
  let paused = false
  let cancel: (() => void) | null = null
  let last = 0

  /** Posts one frame; true when the circuit has settled (nothing changes until it is edited or emptied). */
  function publish(dtSeconds: number): boolean {
    let out: { result: SolveResult; t: number; flicker?: boolean }
    let settled = false
    try {
      out = tr!.advance(dtSeconds)
      settled = tr!.settled
    } catch {
      out = { result: { ok: false, reason: 'no-converge' }, t: tr!.t }
    }
    // `flicker` is sent only when true: a frame without it is a clean one.
    io.post({ type: 'frame', seq, result: out.result, t: out.t, ...(out.flicker ? { flicker: true as const } : {}) })
    return settled
  }
  function tick() {
    cancel = null
    const t = io.now()
    const dt = Math.max(0, (t - last) / 1000)
    last = t
    // A settled circuit posts this last frame and goes idle: run / discharge / resume start the clock again.
    if (!publish(dt)) cancel = io.schedule(tick, FRAME_MS)
  }
  function stop() {
    cancel?.()
    cancel = null
  }
  function start() {
    stop()
    last = io.now()
    cancel = io.schedule(tick, FRAME_MS)
  }

  return {
    stop() {
      stop()
      tr = null
    },
    handle(m: ToWorker) {
      switch (m.type) {
        case 'run': {
          seq = m.seq
          try {
            if (tr) tr.setNetlist(m.netlist)
            else tr = new Transient(m.netlist)
          } catch {
            tr = null
            stop()
            io.post({ type: 'frame', seq, result: { ok: false, reason: 'no-converge' }, t: 0 })
            break
          }
          if (paused) { publish(0); break }
          // One chain only: cancel the live timer, then (when it was running) take the time since the last tick now.
          const wasRunning = cancel !== null
          stop()
          if (wasRunning) tick()
          else { start(); publish(0) }
          break
        }
        case 'discharge':
          if (!tr) break
          tr.discharge(m.id)
          if (paused) publish(0)
          else if (cancel) { stop(); tick() }
          else { start(); publish(0) } // idle (settled): the emptied capacitor moves again
          break
        case 'fastForward': {
          if (!tr) break
          const out = tr.fastForward() // never throws: a failed solve is a null
          // Nothing to jump (a chip, no capacitor, already settled, a failed solve): nothing is posted. A running clock
          // carries on from the jumped state, and idles on its next tick since it has settled.
          if (out) io.post({ type: 'frame', seq, result: out.result, t: out.t, jumped: true })
          break
        }
        case 'pause':
          paused = true
          stop()
          break
        case 'resume':
          paused = false
          if (tr) start() // the clock restarts now: no catch-up burst
          break
        default:
          break
      }
    },
  }
}
