import type { FromWorker, ToWorker } from './protocol'
import { Transient } from './transient'
import type { SolveResult } from './types'

/** About 30 frames per second. */
export const FRAME_MS = 33

/**
 * The time loop of the worker, free of globals so tests can drive it: `now` is wall-clock milliseconds,
 * `schedule(fn, ms)` runs `fn` later and returns a canceller. Handles run / discharge / pause / resume;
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

  function publish(dtSeconds: number) {
    let out: { result: SolveResult; t: number }
    try {
      out = tr!.advance(dtSeconds)
    } catch {
      out = { result: { ok: false, reason: 'no-converge' }, t: tr!.t }
    }
    io.post({ type: 'frame', seq, result: out.result, t: out.t })
  }
  function tick() {
    cancel = null
    const t = io.now()
    const dt = Math.max(0, (t - last) / 1000)
    last = t
    publish(dt)
    cancel = io.schedule(tick, FRAME_MS)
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
          break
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
