import { FAST_FORWARD_S, FLICKER_FLIPS, TRANSIENT_STEP_S } from './models'
import { MODELS } from './parts'
import { stepNet } from './solve'
import { buildTopology, type Topology } from './topology'
import type { Netlist, SolveResult } from './types'

/** The most simulated time one `advance` call runs. Anything beyond it is dropped, so a stall never bursts. */
export const MAX_ADVANCE_S = 0.05

/** A part's state that moves less than this in a call (volts, for a capacitor) counts as standing still. */
const SETTLED_EPS = 1e-6

/**
 * The most FAST_FORWARD_S steps one `fastForward` takes. Each step leaves (τ / FAST_FORWARD_S) of the gap to the settled
 * value, so one is not always enough for 1 µV: a 1 s RC from 0 V is still 0.9 mV short after one, 0.1 µV after two.
 */
const FAST_FORWARD_STEPS = 8

/** The largest change of any stored value between two states (Infinity when the parts or a non-number value differ). */
function stateShift(a: Record<string, unknown>, b: Record<string, unknown>): number {
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return Infinity
  let max = 0
  for (const k of ka) {
    const x = a[k]
    const y = b[k]
    if (typeof x === 'number' && typeof y === 'number') max = Math.max(max, Math.abs(x - y))
    else if (x !== y) return Infinity
  }
  return max
}

const H = TRANSIENT_STEP_S
const EPS = 1e-9 // in steps: absorbs float noise so 6 ms of 2 ms steps is 3 steps, not 2.9999999

const partsOf = (net: Netlist): unknown[] => (Array.isArray(net?.parts) ? net.parts : [])

/** True for a part whose kind has memory over time. Never throws, whatever it is given. */
function isReactive(p: unknown): p is { id: unknown; kind: keyof typeof MODELS } {
  if (!p || typeof p !== 'object') return false
  const kind = (p as { kind: string }).kind
  return Object.prototype.hasOwnProperty.call(MODELS, kind) && !!MODELS[kind as keyof typeof MODELS].reactive
}

/** The reactive parts of a netlist, by id. */
const reactiveIds = (net: Netlist): string[] => partsOf(net).filter(isReactive).map((p) => String(p.id))

/** True when some part has memory over time (a capacitor), so the circuit needs the clock. */
export function hasReactive(net: Netlist): boolean {
  return partsOf(net).some(isReactive)
}

/** The clock and the per-part state of a circuit that changes over time. */
export class Transient {
  private net: Netlist
  // Keyed by part id only: ids are unique across kinds. A capacitor's state is its volts, a 555's is its latch (0 or 1).
  private state: Record<string, unknown> = {}
  private steps = 0 // whole steps taken: t = steps × h, with no float drift
  private remainder = 0 // seconds, always below one step
  private last: SolveResult | null = null // the result for the current state, while nothing has changed
  private warm: Record<string, number> | undefined
  private still = false
  private latches: [string, (a: unknown, b: unknown) => boolean][] | null = null // the ids of `net`'s discrete parts, each with how to tell a flip, built on first use and dropped with the topology
  private topology: Topology | null = null // the topology of `net`, built on the first step and dropped when the netlist changes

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

  /**
   * True when the last `advance` took whole steps, they all succeeded and no stored value moved by 1 µV: nothing will
   * change until `setNetlist` or `discharge`, so a caller may stop its clock. Never true before a first step, and never true on the very first advance (the state goes from none to its start values).
   */
  get settled(): boolean {
    return this.still
  }

  /** Swaps the circuit: surviving reactive parts keep their state, the rest are dropped. */
  setNetlist(net: Netlist): void {
    const ids = new Set(reactiveIds(net))
    const kept: Record<string, unknown> = {}
    for (const id of Object.keys(this.state)) if (ids.has(id)) kept[id] = this.state[id]
    this.state = kept
    this.net = net
    this.topology = null
    this.latches = null
    this.last = null
    this.still = false
  }

  /** Empties one part (unknown id: nothing happens). */
  discharge(partId: string): void {
    if (!Object.prototype.hasOwnProperty.call(this.state, partId)) return
    this.state = { ...this.state, [partId]: 0 }
    this.last = null
    this.still = false
  }

  /**
   * Runs `dtSeconds` of simulated time, carrying the part of a step that does not fit yet. The total (carry + dt) is
   * clamped to MAX_ADVANCE_S first, so a capped call is always 25 steps with nothing carried.
   * A failing step (also one that throws, e.g. an unknown kind) stops the call: state and `t` stay at the last good
   * step, the `ok:false` result is returned, and it is kept as `last`, so a sub-step advance shows the same failure
   * until `setNetlist` or `discharge` (which can change the outcome) clear it and the next advance retries.
   * `flicker` is true when the discrete parts (a 555's latch, a counter's count going up) flipped FLICKER_FLIPS times or more inside this call: too fast
   * to be seen as a blink. A failed call, or one with no whole step, is never a flicker.
   */
  advance(dtSeconds: number): { result: SolveResult; t: number; flicker: boolean } {
    const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0
    const total = Math.min(this.remainder + dt, MAX_ADVANCE_S)
    const n = Math.floor(total / H + EPS)
    let result: SolveResult | null = null
    let failed = false
    let done = 0
    const before = this.state
    const latches = (this.latches ??= this.latchIds())
    let flips = 0
    for (let k = 0; k < n; k++) {
      let step: { result: SolveResult; state: Record<string, unknown> }
      try {
        step = stepNet(this.net, H, this.state, this.warm, (this.topology ??= buildTopology(this.net)))
      } catch {
        step = { result: { ok: false, reason: 'no-converge' }, state: this.state }
      }
      result = step.result
      if (!step.result.ok) {
        failed = true
        break
      }
      for (const [id, flipped] of latches) if (id in this.state && flipped(this.state[id], step.state[id])) flips++
      this.state = step.state
      this.warm = step.result.nodes
      done++
    }
    this.steps += done
    if (done > 0 || failed) this.still = !failed && stateShift(before, this.state) < SETTLED_EPS
    if (result !== null) this.last = result // a failure stays shown until something changes
    this.remainder = failed ? 0 : Math.max(0, total - n * H)
    if (result === null) {
      if (this.last === null) {
        // No whole step fit yet: report the current state with a step that is not kept.
        try {
          this.last = stepNet(this.net, H, this.state, this.warm).result
        } catch {
          this.last = { ok: false, reason: 'no-converge' }
        }
      }
      result = this.last
    }
    return { result, t: this.t, flicker: !failed && flips >= FLICKER_FLIPS }
  }

  /**
   * Jumps the circuit to where it settles: FAST_FORWARD_S backward-Euler steps from the current state (warm-started),
   * until no stored value moves by 1 µV or FAST_FORWARD_STEPS are taken. `t` and the step count do not move: a jump is
   * no time. Returns null and changes nothing when the circuit has a discrete part (a 555, a counter: they tick by
   * themselves), has no reactive part, is already settled, or a step fails. On success the new state is kept, its result
   * becomes `last`, the carried part of a step is dropped, and `settled` says whether the jump reached the settled state.
   */
  fastForward(): { result: SolveResult; t: number } | null {
    if (this.still || !hasReactive(this.net)) return null
    if ((this.latches ??= this.latchIds()).length > 0) return null
    let state = this.state
    let warm = this.warm
    let result: SolveResult | null = null
    let shift = Infinity
    try {
      const topology = (this.topology ??= buildTopology(this.net))
      for (let k = 0; k < FAST_FORWARD_STEPS && shift >= SETTLED_EPS; k++) {
        const step = stepNet(this.net, FAST_FORWARD_S, state, warm, topology)
        if (!step.result.ok) return null
        shift = stateShift(state, step.state)
        state = step.state
        warm = step.result.nodes
        result = step.result
      }
    } catch {
      return null
    }
    this.state = state
    this.warm = warm
    this.last = result
    this.remainder = 0
    this.still = shift < SETTLED_EPS
    return { result: result!, t: this.t }
  }

  /** The ids of the parts whose state is discrete (a latch, a count), each with its flip test: `!==` for `discrete: true`, else the part's own. */
  private latchIds(): [string, (a: unknown, b: unknown) => boolean][] {
    const out: [string, (a: unknown, b: unknown) => boolean][] = []
    for (const p of partsOf(this.net).filter(isReactive)) {
      const d = MODELS[p.kind].reactive?.discrete as true | ((a: unknown, b: unknown) => boolean) | undefined
      if (d) out.push([String(p.id), d === true ? (a, b) => a !== b : d])
    }
    return out
  }
}
