// Goal checks for guided steps and challenges. Everything here is pure: the doc and the
// health record are only read (toNetlist copies part params, so forcing controls edits a copy).
import { solve } from '../engine/solve'
import { derive, LIT_MIN, type LightKind } from '../engine/derive'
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

/** Every check in the tree (depth-first, the root first): the check itself and everything inside its allOf. */
export function walkChecks(c: Check | null | undefined): Check[] {
  if (!c) return []
  return c.type === 'allOf' ? [c, ...c.checks.flatMap(walkChecks)] : [c]
}

/** The checks of `type` in the tree, in depth-first order. */
export function findChecks<T extends Check['type']>(c: Check | null | undefined, type: T): Extract<Check, { type: T }>[] {
  return walkChecks(c).filter((x): x is Extract<Check, { type: T }> => x.type === type)
}

function brightness(res: Solved, part: NetPart): number {
  const r = res.parts[part.id]
  return r ? derive(part, r).lit : 0
}

/** Brightness of every unpopped light of `kind`, or null when the circuit doesn't solve. */
function lights(net: Netlist, kind: LightKind): number[] | null {
  const res = solve(net)
  if (!res.ok) return null
  return net.parts.filter((p) => p.kind === kind).map((p) => brightness(res, p))
}

function withControls(net: Netlist, control: 'switch' | 'button', closed: boolean): Netlist {
  return { parts: net.parts.map((p) => (p.kind === control ? { ...p, params: { ...p.params, closed } } : p)) }
}

/**
 * Reversed: an unpopped LED with V(anode) − V(cathode) < −0.5 V that sits in a closed loop
 * with a source. The voltage alone is not enough: every node is tied to its island's reference
 * through GMIN, so an LED with one leg floating can read a large reverse voltage while no loop
 * exists. To prove the loop, we swap that LED for a resistor and re-solve: current flowing
 * cathode → anode (negative a→b current) through the stand-in means a source drives it backwards
 * through a closed path.
 */
function hasReversedLed(net: Netlist): boolean {
  const res = solve(net)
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

export function evaluate(check: Check, doc: CircuitDoc, health: Record<string, PartHealth>): boolean {
  switch (check.type) {
    case 'hasPart':
      return doc.parts.filter((p) => p.kind === check.kind).length >= (check.count ?? 1)

    case 'popped':
      return doc.parts.some((p) => p.kind === check.kind && health[p.id]?.popped === true)

    case 'lit': {
      const lit = lights(toNetlist(doc, health), check.kind)
      if (!lit) return false
      const min = check.min ?? DEFAULT_MIN
      const max = check.max ?? DEFAULT_MAX
      return lit.filter((b) => b >= min && b <= max).length >= (check.count ?? 1)
    }

    case 'controls': {
      const net = toNetlist(doc, health)
      if (!net.parts.some((p) => p.kind === check.control)) return false
      const closed = lights(withControls(net, check.control, true), check.kind)
      if (!closed || closed.filter((b) => b >= LIT_MIN).length < (check.count ?? 1)) return false
      const open = lights(withControls(net, check.control, false), check.kind)
      return open !== null && open.every((b) => b === 0)
    }

    case 'reversed':
      return hasReversedLed(toNetlist(doc, health))

    case 'allOf':
      return check.checks.every((c) => evaluate(c, doc, health))
  }
}
