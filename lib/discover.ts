// When a discovery (content/discoveries.ts) counts. Pure: nothing it is given is changed.
import { solve } from '../engine/solve'
import { hasReactive } from '../engine/transient'
import { derive, isActive, isLightKind } from '../engine/derive'
import type { PartHealth } from '../engine/health'
import type { Netlist, NetPart, SolveResult } from '../engine/types'
import type { DiscoveryId } from '../content/discoveries'
import { counterTick, evaluate, netKey, outputLevels } from './checks'
import { createTimeWatch } from './timeChecks'
import type { CircuitDoc } from './circuit/doc'
import type { Reading } from './meter'

const STACKED_MARGIN_V = 0.1 // volts above the largest battery that only batteries working together can give

export interface Observation {
  doc: CircuitDoc; health: Record<string, PartHealth>
  net: Netlist; result: SolveResult | null   // `result` is the solve of `net`
  launched: boolean; reading: Reading | null
  /** Simulated seconds of `result` (a time circuit's clock). Without it the clock discovery is not fed. */
  t?: number
  /** The frame was a flicker (a 555 flipping too fast to see): it is no blink. */
  flicker?: boolean
  /** The frame was a fast-forward jump: no time passed, so the clock watches start over. */
  jumped?: boolean
}

/** The outputs whose blinking by itself earns `clock`. */
const CLOCK_KINDS = ['led', 'lamp', 'buzzer'] as const
/** `count`: at least this many LEDs on a circuit with a counter, each lit alone at least twice (the `sequence` check). */
const COUNT_LEDS = 3

type Solved = Extract<SolveResult, { ok: true }>

/** The "true right now" discoveries: pop, reversed, liftoff, series, parallel, stacked, band. Ids `skip` accepts are not evaluated. */
export function holding(o: Observation, skip: (id: DiscoveryId) => boolean, memo?: PairMemo): Set<DiscoveryId> {
  const found = new Set<DiscoveryId>()
  const check = (id: DiscoveryId, holds: () => boolean) => {
    if (!skip(id) && holds()) found.add(id)
  }
  check('pop', () => Object.values(o.health).some((h) => h.popped))

  const { net, result } = o
  if (!result?.ok) return found
  let on: NetPart[] | undefined
  const active = (): NetPart[] => (on ??= net.parts.filter((p) => isActive(p, result)))

  check('reversed', () => evaluate({ type: 'reversed', kind: 'led' }, o.doc, o.health, result))
  check('liftoff', () => o.launched)
  // The DC re-solve treats a capacitor as open, so with one in the circuit it would read lamps lit by a capacitor as
  // "series" and a charged capacitor in series with a battery as "stacked": those three wait for the DC-only circuits.
  const timed = hasReactive(net)
  check('stacked', () => !timed && stacked(net, result, active()))
  check('band', () => active().some((p) => isLightKind(p.kind)) && ['buzzer', 'motor'].every((k) => active().some((p) => p.kind === k)))

  const wanted = timed ? [] : (['series', 'parallel'] as const).filter((id) => !skip(id))
  const lamps = wanted.length ? active().filter((p) => p.kind === 'lamp') : []
  if (lamps.length >= 2) for (const id of memoPairs(net, lamps, wanted, memo)) found.add(id)
  return found
}

/** The most recent lamp-pair verdict and what it was reached for. One entry only, so it can never grow. */
export interface PairMemo { key: string; verdict: Set<DiscoveryId> }

/**
 * `lampPairs`, reused while only a light sensor's light or a knob's slider moved: those change no part, wire or
 * battery/resistor value, so the same lamps are lit and the same pairs hold. Key: the net without those two params,
 * the wanted ids and the lit lamps.
 */
function memoPairs(net: Netlist, lamps: NetPart[], wanted: readonly ('series' | 'parallel')[], memo?: PairMemo): Set<DiscoveryId> {
  if (!memo) return lampPairs(net, lamps, wanted)
  const key = JSON.stringify([wanted, lamps.map((l) => l.id), net.parts.map((p) => {
    const { light, position, ...rest } = p.params
    return [p.id, p.kind, p.nodes, rest]
  })])
  if (memo.key !== key) { memo.verdict = lampPairs(net, lamps, wanted); memo.key = key }
  return new Set(memo.verdict)
}

/**
 * Batteries joined so their volts add up: inside one island of the solve, the nodes spread over more volts than the
 * largest battery gives, and an output that is on sits in that island. Batteries side by side, against each other
 * or alone never spread that far. The output must be on: an LED hanging by one leg reads volts that aren't there.
 */
function stacked(net: Netlist, result: Solved, active: NetPart[]): boolean {
  const top = Math.max(0, ...net.parts.filter((p) => p.kind === 'battery').map((p) => p.params.voltage ?? 0)) + STACKED_MARGIN_V
  const span = new Map<string, { lo: number; hi: number }>()
  for (const [node, v] of Object.entries(result.nodes)) {
    const island = result.islands[node]!
    const s = span.get(island)
    if (s) { s.lo = Math.min(s.lo, v); s.hi = Math.max(s.hi, v) } else span.set(island, { lo: v, hi: v })
  }
  return active.some((p) => {
    const s = span.get(result.islands[Object.values(p.nodes)[0]!]!)
    return s !== undefined && s.hi - s.lo > top
  })
}

/**
 * Which of `wanted` some two of the lit `lamps` show: `series` when taking either one out puts the other out,
 * `parallel` when taking either one out leaves the other lit. One extra solve per lamp taken out, at most.
 */
function lampPairs(net: Netlist, lamps: NetPart[], wanted: readonly ('series' | 'parallel')[]): Set<DiscoveryId> {
  const cache = new Map<string, SolveResult>()
  const without = (id: string): SolveResult => {
    let res = cache.get(id)
    if (!res) {
      res = solve({ parts: net.parts.filter((p) => p.id !== id) })
      cache.set(id, res)
    }
    return res
  }
  /** Is `lamp` still lit with `gone` taken out? Null when that circuit doesn't solve. */
  const stays = (lamp: NetPart, gone: NetPart): boolean | null => {
    const res = without(gone.id)
    return res.ok ? isActive(lamp, res) : null
  }

  const found = new Set<DiscoveryId>()
  for (let i = 0; i < lamps.length; i++) {
    for (let j = i + 1; j < lamps.length; j++) {
      const second = stays(lamps[j]!, lamps[i]!)
      if (second === null || stays(lamps[i]!, lamps[j]!) !== second) continue
      const id = second ? 'parallel' : 'series'
      if (wanted.includes(id)) found.add(id)
      if (found.size === wanted.length) return found
    }
  }
  return found
}

/** Part ids, kinds, battery volts, resistor ohms and wire ends, order-independent. Positions, rotation, switches, presses and sliders are not rewiring. */
export function rewireKey(doc: CircuitDoc): string {
  const parts = doc.parts.map((p) => `${p.id}|${p.kind}|${p.kind === 'battery' ? p.params.voltage : p.kind === 'resistor' ? p.params.ohms : ''}`)
  const wires = doc.wires.map((w) => [w.from, w.to].sort().join('~'))
  return `${parts.sort().join(';')}#${wires.sort().join(';')}`
}

const INSTANT: readonly DiscoveryId[] = ['pop', 'reversed', 'liftoff', 'series', 'parallel', 'stacked', 'band']

/** A part's param that differs between two netlists; `closedIn` says which one has it `true`. */
interface ParamChange { kind: string; key: string; closedIn: 'a' | 'b' | null }

/** The one param of one part that differs between two netlists, or null when they differ in anything else (or not at all). */
function onlyParamChange(a: Netlist, b: Netlist): ParamChange | null {
  if (a === b || a.parts.length !== b.parts.length) return null
  let change: ParamChange | null = null
  for (let i = 0; i < a.parts.length; i++) {
    const p = a.parts[i]!, q = b.parts[i]!
    if (p === q) continue
    if (p.id !== q.id || p.kind !== q.kind) return null
    const pn = Object.entries(p.nodes)
    if (pn.length !== Object.keys(q.nodes).length || pn.some(([pin, node]) => q.nodes[pin] !== node)) return null
    const keys = new Set([...Object.keys(p.params), ...Object.keys(q.params)])
    for (const key of keys) {
      const x: unknown = (p.params as Record<string, unknown>)[key], y: unknown = (q.params as Record<string, unknown>)[key]
      if (x === y) continue
      if (change) return null
      change = { kind: p.kind, key, closedIn: x === true ? 'a' : y === true ? 'b' : null }
    }
  }
  return change
}

const activeIds = (o: Observation, kind?: string): Set<string> =>
  new Set(!o.result?.ok ? [] : o.net.parts.filter((p) => (!kind || p.kind === kind) && isActive(p, o.result as Solved)).map((p) => p.id))

const sameSet = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((x) => b.has(x))

/**
 * Watches one bench for discoveries that count only for the kid's own experiments. Call `open` when a bench
 * opens, then `see` on every change. The composable should call `see` right after `open` when a fresh result
 * exists: that first observation is the baseline (what was already true is stale until seen false, its meter
 * reading is ignored), so the first real change after opening is not swallowed as baseline.
 */
export function createDiscoveryTracker() {
  let startKey: string | null = null // null until `open` (or, failing that, the first `see`, which then acts as the open)
  let edited = false
  let baselined = false
  let stale = new Set<DiscoveryId>()
  let earned = new Set<DiscoveryId>()
  let prev: Observation | null = null
  let spins = new Map<string, Set<number>>()
  let metered = new Set<string>()
  const memo: PairMemo = { key: '', verdict: new Set() }
  // `clock`: one blink watch per output kind, restarted whenever the netlist differs (keyed once per object, like the player's).
  const clockWatches = CLOCK_KINDS.map((kind) => createTimeWatch({ type: 'blinks', kind }))
  let clockNet: Netlist | null = null
  let clockKey = ''
  let clockTimed = false
  // `count`: one chaser watch, restarted whenever the netlist differs except for a press (a button may be the clock).
  const countWatch = createTimeWatch({ type: 'sequence', kind: 'led', min: COUNT_LEDS })
  let countNet: Netlist | null = null
  let countKey = ''
  let counted = false

  /** Feeds the clock watches with this frame; true once an output has blinked by itself. */
  function feedClock(o: Observation): boolean {
    if (o.net !== clockNet) {
      clockNet = o.net
      clockTimed = hasReactive(o.net)
      const key = clockTimed ? JSON.stringify(o.net) : ''
      if (key !== clockKey) { for (const w of clockWatches) w.reset(); clockKey = key }
    }
    if (o.jumped) { for (const w of clockWatches) w.reset(); return false }
    if (!clockTimed || o.t === undefined) return false
    const good = o.result?.ok ? o.result : null
    CLOCK_KINDS.forEach((kind, i) => {
      const levels = outputLevels(o.net, kind, good)
      clockWatches[i]!.feed(levels, o.t!, good !== null, o.flicker === true)
    })
    return clockWatches.some((w) => w.passed())
  }

  /** Feeds the count watch with this frame; true once LEDs on a counter have taken turns. */
  function feedCount(o: Observation): boolean {
    if (o.net !== countNet) {
      countNet = o.net
      counted = o.net.parts.some((p) => p.kind === 'counter4017')
      const key = counted ? netKey(o.net, countWatch.ignoresPresses) : ''
      if (key !== countKey) { countWatch.reset(); countKey = key }
    }
    if (o.jumped) { countWatch.reset(); return false }
    if (!counted || o.t === undefined) return false
    const good = o.result?.ok ? o.result : null
    countWatch.feed(outputLevels(o.net, 'led', good), o.t, good !== null, o.flicker === true, counterTick(o.net, good))
    return countWatch.passed()
  }

  return {
    open(doc: CircuitDoc): void {
      startKey = rewireKey(doc)
      edited = baselined = false
      stale = new Set(); earned = new Set(); prev = null; spins = new Map(); metered = new Set()
      memo.key = ''; memo.verdict = new Set()
      for (const w of clockWatches) w.reset()
      clockNet = null; clockKey = ''
      countWatch.reset()
      countNet = null; countKey = ''
    },

    see(o: Observation, found: ReadonlySet<DiscoveryId>): DiscoveryId[] {
      const wanted = (id: DiscoveryId) => !found.has(id) && !earned.has(id)
      const out: DiscoveryId[] = []
      const earn = (id: DiscoveryId) => { if (wanted(id)) { earned.add(id); out.push(id) } }
      const before = prev
      prev = o
      const ticked = wanted('clock') && feedClock(o)
      const chased = wanted('count') && feedCount(o)

      const skip = (id: DiscoveryId) => found.has(id) || earned.has(id)
      const now = INSTANT.every(skip) ? new Set<DiscoveryId>() : holding(o, skip, memo)
      if (!baselined) {
        baselined = true
        startKey ??= rewireKey(o.doc)
        stale = now
        return []
      }
      if (!edited && rewireKey(o.doc) !== startKey) edited = true
      for (const id of stale) if (!now.has(id)) stale.delete(id)
      // Before the first rewiring, whatever becomes true was made by presses and slides: it counts only once seen false and true again.
      if (!edited) for (const id of now) stale.add(id)

      if (!edited) return []
      if (ticked) earn('clock')
      if (chased) earn('count')

      if (o.reading) {
        const { quantity, value } = o.reading
        if (Math.abs(value) >= (quantity === 'volts' ? 0.05 : 0.0005)) metered.add(quantity)
      }
      if (wanted('backwards') && o.result?.ok) {
        for (const p of o.net.parts) {
          if (spins.get(p.id)?.size === 2) continue
          const r = p.kind === 'motor' ? o.result.parts[p.id] : undefined
          if (r) { const spin = derive(p, r).spin; if (spin) { const seen = spins.get(p.id) ?? new Set<number>(); spins.set(p.id, seen.add(spin)) } }
        }
      }

      for (const id of now) if (!stale.has(id)) earn(id)
      if ([...spins.values()].some((seen) => seen.size === 2)) earn('backwards')
      if (metered.size === 2) earn('meter')

      if (before && (wanted('lightSound') || wanted('touch') || wanted('magnet'))) {
        const change = onlyParamChange(before.net, o.net)
        if (change?.kind === 'ldr' && change.key === 'light' && wanted('lightSound')) {
          if (!sameSet(activeIds(before, 'buzzer'), activeIds(o, 'buzzer'))) earn('lightSound')
        } else if (change?.kind === 'touch' && change.key === 'closed' && wanted('touch')) {
          const [closed, open] = change.closedIn === 'a' ? [before, o] : [o, before]
          const off = activeIds(open)
          if ([...activeIds(closed)].some((id) => !off.has(id))) earn('touch')
        } else if (change?.kind === 'reed' && change.key === 'closed' && wanted('magnet')) {
          if (!sameSet(activeIds(before), activeIds(o))) earn('magnet')
        }
      }
      return out
    },
  }
}
