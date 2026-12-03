import type { Netlist, NetPart, PartKind, PartParams } from '../../engine/types'
import type { PartHealth } from '../../engine/health'

export type PlaceableKind = Exclude<PartKind, 'wire'>
export type TerminalId = `${string}:a` | `${string}:b`
export interface PlacedPart { id: string; kind: PlaceableKind; x: number; y: number; rotation: 0 | 90 | 180 | 270; params: PartParams }
export interface Wire { id: string; from: TerminalId; to: TerminalId }
export interface CircuitDoc { parts: PlacedPart[]; wires: Wire[] }
export interface TrayItem { kind: PlaceableKind; params?: PartParams }

export function partIdOf(t: string): string {
  return t.slice(0, t.lastIndexOf(':'))
}

/** The ids of the popped parts, sorted and comma-joined: changes only when a part pops or is repaired. */
export const poppedKeyOf = (health: Record<string, PartHealth>): string =>
  Object.entries(health).filter(([, h]) => h.popped).map(([id]) => id).sort().join(',')

// Node id = terminal id. Popped parts (and wires touching them) are omitted; pass the health record or
// the set of popped ids.
export function toNetlist(doc: CircuitDoc, health: Record<string, PartHealth> | ReadonlySet<string>): Netlist {
  const popped = health instanceof Set ? (id: string) => health.has(id) : (id: string) => (health as Record<string, PartHealth>)[id]?.popped === true
  const parts: NetPart[] = []
  for (const p of doc.parts) {
    if (popped(p.id)) continue
    parts.push({ id: p.id, kind: p.kind, nodes: { a: `${p.id}:a`, b: `${p.id}:b` }, params: { ...p.params } })
  }
  for (const w of doc.wires) {
    if (popped(partIdOf(w.from)) || popped(partIdOf(w.to))) continue
    parts.push({ id: w.id, kind: 'wire', nodes: { a: w.from, b: w.to }, params: {} })
  }
  return { parts }
}
