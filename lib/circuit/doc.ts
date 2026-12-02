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

// Node id = terminal id. Popped parts (and wires touching them) are omitted.
export function toNetlist(doc: CircuitDoc, health: Record<string, PartHealth>): Netlist {
  const popped = (id: string) => health[id]?.popped === true
  const parts: NetPart[] = []
  for (const p of doc.parts) {
    if (popped(p.id)) continue
    parts.push({ id: p.id, kind: p.kind, a: `${p.id}:a`, b: `${p.id}:b`, params: { ...p.params } })
  }
  for (const w of doc.wires) {
    if (popped(partIdOf(w.from)) || popped(partIdOf(w.to))) continue
    parts.push({ id: w.id, kind: 'wire', a: w.from, b: w.to, params: {} })
  }
  return { parts }
}
