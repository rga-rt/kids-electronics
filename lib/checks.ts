// Goal checks for guided steps and challenges. Everything here is pure: the doc and the
// health record are only read (toNetlist copies part params, so forcing controls or knobs edits a copy).
import { solve } from '../engine/solve'
import { derive, LIT_MIN, type OutputKind } from '../engine/derive'
import { SPIN_V } from '../engine/models'
import type { PartHealth } from '../engine/health'
import type { Netlist, NetPart, PartParams, PartResult, SolveResult } from '../engine/types'
import { isMomentary, toNetlist } from './circuit/doc'
import type { CircuitDoc } from './circuit/doc'
import type { Check, TimeCheck } from '../content/schema'
import type { Reading } from './meter'

const DEFAULT_MIN = LIT_MIN
const DEFAULT_MAX = 1
const REVERSE_V = -0.5 // volts across an LED (anode − cathode) that count as "connected backwards"
const PROBE_OHMS = 1000 // stand-in for the LED when checking that it sits in a closed loop
const PROBE_MIN_A = 1e-4 // 0.1 mA: a real loop with any World 1 source carries far more
const KNOB_LOW = 0.05 // the two knob positions knobControls compares
const KNOB_HIGH = 0.95
const DEFAULT_SPREAD = 0.5
/** What `responds` forces on a copy of the netlist: the sensor part, its params when "on" and when "off". */
const RESPONDS: Record<Extract<Check, { type: 'responds' }>['to'], readonly [kind: string, on: PartParams, off: PartParams]> = {
  light: ['ldr', { light: 1 }, { light: 0 }],
  dark: ['ldr', { light: 0 }, { light: 1 }],
  magnetAway: ['reed', { closed: false }, { closed: true }],
  touch: ['touch', { closed: true }, { closed: false }],
}

/** Every check in the tree (depth-first, the root first): the check itself and everything inside its allOf. */
export function walkChecks(c: Check | null | undefined): Check[] {
  if (!c) return []
  return c.type === 'allOf' ? [c, ...c.checks.flatMap(walkChecks)] : [c]
}

/** The checks of `type` in the tree, in depth-first order. */
export function findChecks<T extends Check['type']>(c: Check | null | undefined, type: T): Extract<Check, { type: T }>[] {
  return walkChecks(c).filter((x): x is Extract<Check, { type: T }> => x.type === type)
}

/** A copy of a netlist or doc with `patch` laid over the params of every part of one of `kinds`. */
export function withParams<T extends { parts: ReadonlyArray<{ kind: string; params: PartParams }> }>(x: T, kinds: readonly string[], patch: PartParams): T {
  return { ...x, parts: x.parts.map((p) => (kinds.includes(p.kind) ? { ...p, params: { ...p.params, ...patch } } : p)) } as T
}

/** `known` when it is a solved result for exactly `net`, else a fresh solve. */
const solved = (net: Netlist, known?: SolveResult | null): SolveResult => (known?.ok ? known : solve(net))

/** `read` for every unpopped output of `kind`, in netlist order, or null when the circuit doesn't solve. */
function eachOutput<T>(net: Netlist, kind: OutputKind, read: (part: NetPart, r: PartResult | undefined) => T, known?: SolveResult | null): T[] | null {
  const res = solved(net, known)
  if (!res.ok) return null
  return net.parts.filter((p) => p.kind === kind).map((p) => read(p, res.parts[p.id]))
}

/** The 0..1 level of an output (a light's brightness, a buzzer's loudness, a motor's speed). */
const level = (part: NetPart, r: PartResult | undefined): number => (r ? derive(part, r).lit : 0)
/** The levels of every output of `kind` in `net`, in netlist order; none when the circuit has no good result. */
export function outputLevels(net: Netlist, kind: OutputKind, result: SolveResult | null | undefined): number[] {
  return result?.ok ? net.parts.filter((p) => p.kind === kind).map((p) => level(p, result.parts[p.id])) : []
}
/** What a chaser's counters show this frame: every counter chip's count, joined ('' with none, or no usable result). */
export function counterTick(net: Netlist, result: SolveResult | null | undefined): string {
  const ok = result?.ok ? result : null
  return net.parts.filter((p) => p.kind === 'counter4017').map((p) => String(ok?.parts[p.id]?.out ?? '')).join(',')
}
/** Does a press of a button or touch pad leave this check's measurement running? Only a chaser's: a button that clocks a counter is the run itself. */
export const keepsPresses = (c: TimeCheck): boolean => c.type === 'sequence'

/**
 * What a time watch is keyed by: the netlist as JSON, so any change starts the measurement over. With `ignorePresses`, the
 * pressed state of momentary parts (button, touch pad) is left out, so pressing them is not a change.
 */
export function netKey(net: Netlist, ignorePresses = false): string {
  if (!ignorePresses || !net.parts.some((p) => isMomentary(p.kind))) return JSON.stringify(net)
  return JSON.stringify({ ...net, parts: net.parts.map((p) => (isMomentary(p.kind) ? { ...p, params: { ...p.params, closed: undefined } } : p)) })
}
/** The volts V(+) − V(−) across a motor. */
const volts = (_: NetPart, r: PartResult | undefined): number => r?.voltage ?? 0
const launchReady = (part: NetPart, r: PartResult | undefined): boolean => r !== undefined && derive(part, r).launchReady

/**
 * At least `count` outputs at level `min` or more when on, and every output at zero when off. `off` is only
 * solved once `on` has passed.
 */
function onThenOff(on: () => number[] | null, off: () => number[] | null, count: number, min: number): boolean {
  const lit = on()
  if (!lit || lit.filter((b) => b >= min).length < count) return false
  const dark = off()
  return dark !== null && dark.every((b) => b === 0)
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
  const onQ = onCounterOutput(net)
  for (const led of net.parts.filter((p) => p.kind === 'led')) {
    const v = res.parts[led.id]?.voltage ?? 0
    if (v >= REVERSE_V) continue
    // An LED whose anode sits on a counter's output is off, not backwards: a lit output beside it on a shared resistor pushes its
    // cathode up while its own output holds the anode low. One with its cathode on an output is still checked.
    if (onQ(led.nodes.a!)) continue
    const probe: Netlist = {
      parts: net.parts.map((p) => (p.id === led.id ? { ...p, kind: 'resistor' as const, params: { ohms: PROBE_OHMS } } : p)),
    }
    const pr = solve(probe)
    if (pr.ok && (pr.parts[led.id]?.current ?? 0) < -PROBE_MIN_A) return true
  }
  return false
}

/**
 * Is a node joined (through wires) to a counter chip's output, Q0 to Q5? In a netlist every terminal is its own node and wires
 * are parts that join two nodes, so the groups are found here.
 */
function onCounterOutput(net: Netlist): (node: string) => boolean {
  const chips = net.parts.filter((p) => p.kind === 'counter4017')
  if (!chips.length) return () => false
  const up = new Map<string, string>()
  const root = (n: string): string => {
    let r = n
    while (up.has(r)) r = up.get(r)!
    return r
  }
  for (const w of net.parts) {
    if (w.kind !== 'wire') continue
    const a = root(w.nodes.a!), b = root(w.nodes.b!)
    if (a !== b) up.set(a, b)
  }
  const qs = new Set(chips.flatMap((p) => Object.entries(p.nodes).filter(([pin]) => pin.startsWith('q')).map(([, node]) => root(node))))
  return (node) => qs.has(root(node))
}

/** Is this one multimeter reading the one a `measured` check asks for? Either probe order counts. */
export const readingMeets = (r: Reading, check: Extract<Check, { type: 'measured' }>): boolean =>
  r.quantity === check.quantity && Math.abs(r.value) >= check.min && Math.abs(r.value) <= check.max

const NO_TIME = (): boolean => false

/**
 * Is the check met by this doc and health? `result`, when given, must be the solve of exactly
 * toNetlist(doc, health) (the simulation's latest answer for the current circuit): it then saves re-solving
 * that same circuit. Results that aren't ok are ignored, and the circuit is solved here instead.
 * `readings` are what the kid has measured with the multimeter for the current goal (only `measured` looks at them).
 * `time` answers the checks that need simulated time (blinks, holds, sequence); without it they are false.
 */
export function evaluate(check: Check, doc: CircuitDoc, health: Record<string, PartHealth>, result?: SolveResult | null, readings: readonly Reading[] = [], time: (c: TimeCheck) => boolean = NO_TIME): boolean {
  switch (check.type) {
    case 'hasPart':
      return doc.parts.filter((p) => p.kind === check.kind).length >= (check.count ?? 1)

    case 'popped':
      return doc.parts.some((p) => p.kind === check.kind && health[p.id]?.popped === true)

    case 'lit': {
      const lit = eachOutput(toNetlist(doc, health), check.kind, level, result)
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
      const at = (closed: boolean) => eachOutput(withParams(net, [check.control], { closed }), check.kind, level, now(closed))
      return onThenOff(() => at(true), () => at(false), check.count ?? 1, check.min ?? LIT_MIN)
    }

    case 'responds': {
      const net = toNetlist(doc, health)
      const [kind, on, off] = RESPONDS[check.to]
      if (!net.parts.some((p) => p.kind === kind)) return false
      const at = (patch: PartParams) => eachOutput(withParams(net, [kind], patch), check.kind, level)
      return onThenOff(() => at(on), () => at(off), check.count ?? 1, LIT_MIN)
    }

    case 'knobControls': {
      const net = toNetlist(doc, health)
      if (!net.parts.some((p) => p.kind === 'knob')) return false
      const at = (position: number) => eachOutput(withParams(net, ['knob'], { position }), check.kind, level)
      const low = at(KNOB_LOW)
      const high = low && at(KNOB_HIGH)
      if (!low || !high) return false
      const spread = check.spread ?? DEFAULT_SPREAD
      const moved = low.filter((l, i) => Math.abs(l - high[i]!) >= spread && Math.max(l, high[i]!) >= LIT_MIN)
      return moved.length >= (check.count ?? 1)
    }

    case 'launched':
      return eachOutput(toNetlist(doc, health), 'motor', launchReady, result)?.includes(true) ?? false

    case 'spins': {
      const motors = eachOutput(toNetlist(doc, health), 'motor', volts, result)
      if (!motors) return false
      const turning = motors.filter((v) => (check.direction === 'forward' ? v > SPIN_V : v < -SPIN_V))
      return turning.length >= (check.count ?? 1)
    }

    case 'reversed':
      return hasReversedLed(toNetlist(doc, health), result)

    case 'measured':
      return readings.some((r) => readingMeets(r, check))

    case 'blinks':
    case 'holds':
    case 'sequence':
      return time(check)

    case 'allOf':
      return check.checks.every((c) => evaluate(c, doc, health, result, readings, time))
  }
}
