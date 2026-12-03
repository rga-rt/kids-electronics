// Goal checks for guided steps and challenges. Everything here is pure: the doc and the
// health record are only read (toNetlist copies part params, so forcing controls or knobs edits a copy).
import { solve } from '../engine/solve'
import { derive, LIT_MIN, type OutputKind } from '../engine/derive'
import { SPIN_V } from '../engine/models'
import type { PartHealth } from '../engine/health'
import type { Netlist, NetPart, SolveResult } from '../engine/types'
import { toNetlist } from './circuit/doc'
import type { CircuitDoc } from './circuit/doc'
import type { Check } from '../content/schema'

type Solved = Extract<SolveResult, { ok: true }>

const DEFAULT_MIN = LIT_MIN
const DEFAULT_MAX = 1
const REVERSE_V = -0.5 // volts across an LED (anode − cathode) that count as "connected backwards"
const PROBE_OHMS = 1000 // stand-in for the LED when checking that it sits in a closed loop
const PROBE_MIN_A = 1e-4 // 0.1 mA: a real loop with any World 1 source carries far more
const KNOB_LOW = 0.05 // the two knob positions knobControls compares
const KNOB_HIGH = 0.95
const DEFAULT_SPREAD = 0.5

/** Every check in the tree (depth-first, the root first): the check itself and everything inside its allOf. */
export function walkChecks(c: Check | null | undefined): Check[] {
  if (!c) return []
  return c.type === 'allOf' ? [c, ...c.checks.flatMap(walkChecks)] : [c]
}

/** The checks of `type` in the tree, in depth-first order. */
export function findChecks<T extends Check['type']>(c: Check | null | undefined, type: T): Extract<Check, { type: T }>[] {
  return walkChecks(c).filter((x): x is Extract<Check, { type: T }> => x.type === type)
}

/** The 0..1 level of an output (a light's brightness, a buzzer's loudness, a motor's speed). */
function level(res: Solved, part: NetPart): number {
  const r = res.parts[part.id]
  return r ? derive(part, r).lit : 0
}

/** `known` when it is a solved result for exactly `net`, else a fresh solve. */
const solved = (net: Netlist, known?: SolveResult | null): SolveResult => (known?.ok ? known : solve(net))

/** The level of every unpopped output of `kind`, in netlist order, or null when the circuit doesn't solve. */
function levels(net: Netlist, kind: OutputKind, known?: SolveResult | null): number[] | null {
  const res = solved(net, known)
  if (!res.ok) return null
  return net.parts.filter((p) => p.kind === kind).map((p) => level(res, p))
}

function withControls(net: Netlist, control: 'switch' | 'button', closed: boolean): Netlist {
  return { parts: net.parts.map((p) => (p.kind === control ? { ...p, params: { ...p.params, closed } } : p)) }
}

function withKnobsAt(net: Netlist, position: number): Netlist {
  return { parts: net.parts.map((p) => (p.kind === 'knob' ? { ...p, params: { ...p.params, position } } : p)) }
}

/** The volts V(+) − V(−) across every unpopped motor, or null when the circuit doesn't solve. */
function motorVolts(net: Netlist, known?: SolveResult | null): number[] | null {
  const res = solved(net, known)
  if (!res.ok) return null
  return net.parts.filter((p) => p.kind === 'motor').map((p) => res.parts[p.id]?.voltage ?? 0)
}

/**
 * Reversed: an unpopped LED with V(anode) − V(cathode) < −0.5 V that sits in a closed loop
 * with a source. The voltage alone is not enough: every node is tied to its island's reference
 * through GMIN, so an LED with one leg floating can read a large reverse voltage while no loop
 * exists. To prove the loop, we swap that LED for a resistor and re-solve: current flowing
 * cathode → anode (negative a→b current) through the stand-in means a source drives it backwards
 * through a closed path.
 */
function hasReversedLed(net: Netlist, known?: SolveResult | null): boolean {
  const res = solved(net, known)
  if (!res.ok) return false
  for (const led of net.parts.filter((p) => p.kind === 'led')) {
    const v = res.parts[led.id]?.voltage ?? 0
    if (v >= REVERSE_V) continue
    const probe: Netlist = {
      parts: net.parts.map((p) => (p.id === led.id ? { ...p, kind: 'resistor' as const, params: { ohms: PROBE_OHMS } } : p)),
    }
    const pr = solve(probe)
    if (pr.ok && (pr.parts[led.id]?.current ?? 0) < -PROBE_MIN_A) return true
  }
  return false
}

/**
 * Is the check met by this doc and health? `result`, when given, must be the solve of exactly
 * toNetlist(doc, health) (the simulation's latest answer for the current circuit): it then saves re-solving
 * that same circuit. Results that aren't ok are ignored, and the circuit is solved here instead.
 */
export function evaluate(check: Check, doc: CircuitDoc, health: Record<string, PartHealth>, result?: SolveResult | null): boolean {
  switch (check.type) {
    case 'hasPart':
      return doc.parts.filter((p) => p.kind === check.kind).length >= (check.count ?? 1)

    case 'popped':
      return doc.parts.some((p) => p.kind === check.kind && health[p.id]?.popped === true)

    case 'lit': {
      const lit = levels(toNetlist(doc, health), check.kind, result)
      if (!lit) return false
      const min = check.min ?? DEFAULT_MIN
      const max = check.max ?? DEFAULT_MAX
      return lit.filter((b) => b >= min && b <= max).length >= (check.count ?? 1)
    }

    case 'controls': {
      const net = toNetlist(doc, health)
      const controls = net.parts.filter((p) => p.kind === check.control)
      if (!controls.length) return false
      // The known result already answers for whichever state the controls are in right now.
      const now = (closed: boolean) => (controls.every((p) => (p.params.closed === true) === closed) ? result : undefined)
      const closed = levels(withControls(net, check.control, true), check.kind, now(true))
      if (!closed || closed.filter((b) => b >= LIT_MIN).length < (check.count ?? 1)) return false
      const open = levels(withControls(net, check.control, false), check.kind, now(false))
      return open !== null && open.every((b) => b === 0)
    }

    case 'knobControls': {
      const net = toNetlist(doc, health)
      if (!net.parts.some((p) => p.kind === 'knob')) return false
      const low = levels(withKnobsAt(net, KNOB_LOW), check.kind)
      const high = low && levels(withKnobsAt(net, KNOB_HIGH), check.kind)
      if (!low || !high) return false
      const spread = check.spread ?? DEFAULT_SPREAD
      const moved = low.filter((l, i) => Math.abs(l - high[i]!) >= spread && Math.max(l, high[i]!) >= LIT_MIN)
      return moved.length >= (check.count ?? 1)
    }

    case 'launched': {
      const net = toNetlist(doc, health)
      const res = solved(net, result)
      return res.ok && net.parts.some((p) => p.kind === 'motor' && res.parts[p.id] !== undefined && derive(p, res.parts[p.id]!).launchReady)
    }

    case 'spins': {
      const volts = motorVolts(toNetlist(doc, health), result)
      if (!volts) return false
      const turning = volts.filter((v) => (check.direction === 'forward' ? v > SPIN_V : v < -SPIN_V))
      return turning.length >= (check.count ?? 1)
    }

    case 'reversed':
      return hasReversedLed(toNetlist(doc, health), result)

    case 'allOf':
      return check.checks.every((c) => evaluate(c, doc, health, result))
  }
}
