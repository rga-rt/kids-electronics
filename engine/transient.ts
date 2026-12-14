import { TRANSIENT_STEP_S } from './models'
import { MODELS } from './parts'
import { stepNet } from './solve'
import type { Netlist, SolveResult } from './types'

/** The most simulated time one `advance` call runs. Anything beyond it is dropped, so a stall never bursts. */
export const MAX_ADVANCE_S = 0.05

const H = TRANSIENT_STEP_S
const EPS = 1e-9 // in steps: absorbs float noise so 12 ms of 4 ms steps is 3 steps, not 2.9999999

/** The reactive parts of a netlist, by id. Never throws, whatever the netlist holds. */
function reactiveIds(net: Netlist): string[] {
  const ids: string[] = []
  const parts: unknown = net?.parts
  if (!Array.isArray(parts)) return ids
  for (const p of parts) {
    if (p && typeof p === 'object' && Object.prototype.hasOwnProperty.call(MODELS, (p as { kind: string }).kind) && MODELS[(p as { kind: keyof typeof MODELS }).kind].reactive) {
      ids.push(String((p as { id: unknown }).id))
    }
  }
  return ids
}

/** True when some part has memory over time (a capacitor), so the circuit needs the clock. */
export function hasReactive(net: Netlist): boolean {
  return reactiveIds(net).length > 0
}

/** The clock and the per-part state of a circuit that changes over time. */
export class Transient {
  private net: Netlist
  private state: Record<string, unknown> = {}
  private steps = 0 // whole steps taken: t = steps × h, with no float drift
  private remainder = 0 // seconds, always below one step
  private last: SolveResult | null = null // the result for the current state, while nothing has changed
  private warm: Record<string, number> | undefined

  constructor(net: Netlist, initial?: Record<string, number>) {
    this.net = net
    if (initial) {
      const ids = new Set(reactiveIds(net))
      for (const [id, volts] of Object.entries(initial)) {
        if (ids.has(id) && typeof volts === 'number' && Number.isFinite(volts)) this.state[id] = volts
      }
    }
  }

  /** Simulated seconds so far. */
  get t(): number {
    return this.steps * H
  }

  /** Swaps the circuit: surviving reactive parts keep their state, the rest are dropped. */
  setNetlist(net: Netlist): void {
    const ids = new Set(reactiveIds(net))
    const kept: Record<string, unknown> = {}
    for (const id of Object.keys(this.state)) if (ids.has(id)) kept[id] = this.state[id]
    this.state = kept
    this.net = net
    this.last = null
  }

  /** Empties one part (unknown id: nothing happens). */
  discharge(partId: string): void {
    if (!Object.prototype.hasOwnProperty.call(this.state, partId)) return
    this.state = { ...this.state, [partId]: 0 }
    this.last = null
  }

  /** Runs `dtSeconds` of simulated time (capped), carrying the part of a step that does not fit yet. */
  advance(dtSeconds: number): { result: SolveResult; t: number } {
    const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? Math.min(dtSeconds, MAX_ADVANCE_S) : 0
    const total = this.remainder + dt
    const n = Math.floor(total / H + EPS)
    let result: SolveResult | null = null
    let failed = false
    let done = 0
    for (let k = 0; k < n; k++) {
      const step = stepNet(this.net, H, this.state, this.warm)
      result = step.result
      if (!step.result.ok) {
        failed = true
        break
      }
      this.state = step.state
      this.warm = step.result.nodes
      done++
    }
    if (done > 0) {
      this.steps += done
      this.last = result
    }
    this.remainder = failed ? 0 : Math.max(0, total - n * H)
    if (result === null) {
      // No whole step fit: report the current state with a step that is not kept.
      if (this.last === null) {
        const probe = stepNet(this.net, H, this.state, this.warm)
        result = probe.result
        if (probe.result.ok) this.last = probe.result
      } else result = this.last
    }
    return { result, t: this.t }
  }
}
