// "Did the kid test it?" bookkeeping for switch, button and knob goals. The pure `evaluate` proves the
// structure (forcing controls or knobs on a copy); this tracks what the kid actually did with the real
// circuit: for a switch or button, the outputs on (at least `count`) and off (none), in any order; for a
// knob, turning it across at least half its travel while the outputs are on.
import { derive, LIT_MIN, type OutputKind } from '../engine/derive'
import { knobPosition } from '../engine/parts/potentiometer'
import type { PartHealth } from '../engine/health'
import type { Netlist, SolveResult } from '../engine/types'
import type { Check } from '../content/schema'
import type { CircuitDoc } from './circuit/doc'
import { walkChecks, withParams } from './checks'

export type ControlsCheck = Extract<Check, { type: 'controls' }>
export type KnobCheck = Extract<Check, { type: 'knobControls' }>
export type RespondsCheck = Extract<Check, { type: 'responds' }>
/** A check the kid must also try out by hand. */
export type TestCheck = ControlsCheck | KnobCheck | RespondsCheck

export interface ControlTest { readonly sawOn: boolean; readonly sawOff: boolean }
/** Knob id -> the lowest and highest positions seen while the outputs were on. */
export interface KnobTest { readonly ranges: Readonly<Record<string, readonly [number, number]>> }
export type TestState = ControlTest | KnobTest

export const UNTESTED: ControlTest = Object.freeze({ sawOn: false, sawOff: false })
export const UNTURNED: KnobTest = Object.freeze({ ranges: Object.freeze({}) })
/** How much of its travel (0..1) one knob must cover for the knob test to pass. */
export const KNOB_SWEEP = 0.5

/** Every check in a goal that the kid must try out (itself, or inside an allOf), depth-first. */
export const testsIn = (c: Check | null | undefined): TestCheck[] =>
  walkChecks(c).filter((x): x is TestCheck => x.type === 'controls' || x.type === 'knobControls' || x.type === 'responds')

/** How many outputs of `kind` are on (level `min` or more) in a real simulation result; null when there is no usable result. */
export function activeCount(net: Netlist, result: SolveResult | null, kind: OutputKind, min = LIT_MIN): number | null {
  if (!result?.ok) return null
  return net.parts.filter((p) => {
    const r = result.parts[p.id]
    return p.kind === kind && r !== undefined && derive(p, r).lit >= min
  }).length
}

/**
 * The next state after one look at the circuit. A broken structure forgets everything; otherwise
 * `need` or more on counts as "on", none on as "off", anything in between as neither.
 */
export function observe(prev: ControlTest, structureOk: boolean, active: number | null, need: number): ControlTest {
  if (!structureOk) return UNTESTED
  if (active === null) return prev
  const sawOn = prev.sawOn || active >= need
  const sawOff = prev.sawOff || active === 0
  return sawOn === prev.sawOn && sawOff === prev.sawOff ? prev : { sawOn, sawOff }
}

export const tested = (s: ControlTest): boolean => s.sawOn && s.sawOff

/**
 * The next knob state after one look. A broken structure forgets everything; otherwise, only while at least
 * `need` outputs of `kind` are on, every knob's position widens its seen range.
 */
export function observeKnobs(prev: KnobTest, structureOk: boolean, net: Netlist, result: SolveResult | null, kind: OutputKind, need: number): KnobTest {
  if (!structureOk) return UNTURNED
  const active = activeCount(net, result, kind)
  if (active === null || active < need) return prev
  let ranges = prev.ranges
  for (const p of net.parts) {
    if (p.kind !== 'knob') continue
    const pos = knobPosition(p)
    const r = ranges[p.id]
    if (r && pos >= r[0] && pos <= r[1]) continue
    ranges = { ...ranges, [p.id]: r ? [Math.min(r[0], pos), Math.max(r[1], pos)] : [pos, pos] }
  }
  return ranges === prev.ranges ? prev : { ranges }
}

export const turned = (s: KnobTest): boolean => Object.values(s.ranges).some(([lo, hi]) => hi - lo >= KNOB_SWEEP)

/** A copy of the doc with every switch and button closed. */
export const closeControls = (doc: CircuitDoc): CircuitDoc => withParams(doc, ['switch', 'button'], { closed: true })

/** What one look at the live circuit needs. `known` is the solve of exactly toNetlist(doc, health), when known. */
export interface Look {
  doc: CircuitDoc
  health: Record<string, PartHealth>
  /** The netlist `result` answers. */
  net: Netlist
  result: SolveResult | null
  known?: SolveResult | null
  evaluate: (check: Check, doc: CircuitDoc, health: Record<string, PartHealth>, result?: SolveResult | null) => boolean
}

/**
 * One test of a goal after a look at the circuit. Its structure is the check on its own, so the rest of
 * the goal may be false meanwhile (a switch goal is false while the switch is open, yet that is when the
 * kid sees "off"). A knob's structure is checked with every switch and button closed, so an open switch
 * doesn't wipe the turning seen so far. `controlsOk`, when given, is a controls check's answer already known
 * (a knob's structure is never the live answer, so it is ignored there).
 */
export function lookAt(c: TestCheck, prev: TestState | undefined, look: Look, controlsOk?: boolean): { state: TestState; structure: boolean; passed: boolean } {
  if (c.type === 'controls' || c.type === 'responds') {
    // Both are tried by hand the same way: the outputs seen on (at least `count`, at level `min` for a control) and off.
    const structure = c.type === 'controls' ? controlsOk ?? look.evaluate(c, look.doc, look.health, look.known) : look.evaluate(c, look.doc, look.health)
    const min = c.type === 'controls' ? c.min : undefined
    const state = observe((prev as ControlTest | undefined) ?? UNTESTED, structure, activeCount(look.net, look.result, c.kind, min), c.count ?? 1)
    return { state, structure, passed: tested(state) }
  }
  const structure = look.evaluate(c, closeControls(look.doc), look.health)
  const state = observeKnobs((prev as KnobTest | undefined) ?? UNTURNED, structure, look.net, look.result, c.kind, c.count ?? 1)
  return { state, structure, passed: turned(state) }
}
