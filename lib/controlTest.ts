// "Did the kid test it?" bookkeeping for switch and button goals. The pure `evaluate` proves the
// structure (forcing the control closed and open on a copy); this tracks what the kid actually saw
// on the real circuit: the lights on (at least `count` lit) and off (none lit), in any order.
import { isLit, type LightKind } from '../engine/derive'
import type { Netlist, SolveResult } from '../engine/types'
import type { Check } from '../content/schema'
import { findChecks } from './checks'

export type ControlsCheck = Extract<Check, { type: 'controls' }>
export interface ControlTest { readonly sawOn: boolean; readonly sawOff: boolean }

export const UNTESTED: ControlTest = Object.freeze({ sawOn: false, sawOff: false })

/** The controls check a goal asks for (itself, or inside an allOf), if any. */
export const controlsIn = (c: Check | null | undefined): ControlsCheck | null => findChecks(c, 'controls')[0] ?? null

/** How many lights of `kind` glow in a real simulation result; null when there is no usable result. */
export function litCount(net: Netlist, result: SolveResult | null, kind: LightKind): number | null {
  if (!result?.ok) return null
  return net.parts.filter((p) => p.kind === kind && isLit(p, result)).length
}

/**
 * The next state after one look at the circuit. A broken structure forgets everything; otherwise
 * `need` or more lit counts as "on", none lit as "off", anything in between as neither.
 */
export function observe(prev: ControlTest, structureOk: boolean, lit: number | null, need: number): ControlTest {
  if (!structureOk) return UNTESTED
  if (lit === null) return prev
  const sawOn = prev.sawOn || lit >= need
  const sawOff = prev.sawOff || lit === 0
  return sawOn === prev.sawOn && sawOff === prev.sawOff ? prev : { sawOn, sawOff }
}

export const tested = (s: ControlTest): boolean => s.sawOn && s.sawOff
