// When a discovery (content/discoveries.ts) counts. Pure: nothing it is given is changed.
import { solve } from '../engine/solve'
import { isActive, isLightKind } from '../engine/derive'
import type { PartHealth } from '../engine/health'
import type { Netlist, NetPart, SolveResult } from '../engine/types'
import type { DiscoveryId } from '../content/discoveries'
import { evaluate } from './checks'
import type { CircuitDoc } from './circuit/doc'
import type { Reading } from './meter'

const STACKED_MARGIN_V = 0.1 // volts above the largest battery that only batteries working together can give

export interface Observation {
  doc: CircuitDoc; health: Record<string, PartHealth>
  net: Netlist; result: SolveResult | null   // `result` is the solve of `net`
  launched: boolean; reading: Reading | null
}

type Solved = Extract<SolveResult, { ok: true }>

/** The "true right now" discoveries: pop, reversed, liftoff, series, parallel, stacked, band. Ids in `skip` are not evaluated. */
export function holding(o: Observation, skip: ReadonlySet<DiscoveryId>): Set<DiscoveryId> {
  const found = new Set<DiscoveryId>()
  const check = (id: DiscoveryId, holds: () => boolean) => {
    if (!skip.has(id) && holds()) found.add(id)
  }
  check('pop', () => Object.values(o.health).some((h) => h.popped))

  const { net, result } = o
  if (!result?.ok) return found
  const active = net.parts.filter((p) => isActive(p, result))

  check('reversed', () => evaluate({ type: 'reversed', kind: 'led' }, o.doc, o.health, result))
  check('liftoff', () => o.launched)
  check('stacked', () => stacked(net, result, active))
  check('band', () => active.some((p) => isLightKind(p.kind)) && ['buzzer', 'motor'].every((k) => active.some((p) => p.kind === k)))

  const wanted = (['series', 'parallel'] as const).filter((id) => !skip.has(id))
  const lamps = active.filter((p) => p.kind === 'lamp')
  if (wanted.length && lamps.length >= 2) for (const id of lampPairs(net, lamps, wanted)) found.add(id)
  return found
}

/**
 * An output that is on gets more volts than any battery on the bench could give it alone. It must be on: an LED
 * hanging by one leg reads volts that aren't there.
 */
function stacked(net: Netlist, result: Solved, active: NetPart[]): boolean {
  const batteries = net.parts.filter((p) => p.kind === 'battery')
  if (batteries.length < 2) return false
  const top = Math.max(...batteries.map((p) => p.params.voltage ?? 0)) + STACKED_MARGIN_V
  return active.some((p) => Math.abs(result.parts[p.id]!.voltage) > top)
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
