import type { Netlist, NetPart, PartKind, PartParams } from '../../engine/types'
import type { PartHealth } from '../../engine/health'
import { PART_DEFS } from './parts'
import { caughtReeds } from './magnet'

// TODO(Task 5): drop 'capacitor' from the exclusion when it gets its UI (tray, art, part def, card).
export type PlaceableKind = Exclude<PartKind, 'wire' | 'capacitor'>
/** "<part id>:<pin name>"; the pins each kind has are in PART_DEFS. */
export type TerminalId = `${string}:${string}`
export interface PlacedPart { id: string; kind: PlaceableKind; x: number; y: number; rotation: 0 | 90 | 180 | 270; params: PartParams }
export interface Wire { id: string; from: TerminalId; to: TerminalId }
export interface CircuitDoc { parts: PlacedPart[]; wires: Wire[] }
export interface TrayItem { kind: PlaceableKind; params?: PartParams }

/** Momentary parts (button, touch pad) work only while pressed: a press is never saved, undone or redone. */
// TODO(Task 5): remove the 'capacitor' guard below together with the PlaceableKind exclusion.
export const isMomentary = (kind: PartKind): boolean => kind !== 'wire' && kind !== 'capacitor' && PART_DEFS[kind].momentary === true

export function partIdOf(t: string): string {
  return t.slice(0, t.lastIndexOf(':'))
}

/**
 * A copy of the doc made of plain objects (parts, their params and wires hold only primitives), so it can be
 * stored in IndexedDB even when `d` is a Vue proxy. Buttons are momentary: a snapshot never carries a press.
 */
export const snapshotDoc = (d: CircuitDoc): CircuitDoc => ({
  parts: d.parts.map((p) => {
    const params = { ...p.params }
    if (isMomentary(p.kind) && params.closed) params.closed = false
    return { ...p, params }
  }),
  wires: d.wires.map((w) => ({ ...w })),
})

/** The ids of the popped parts, sorted and comma-joined: changes only when a part pops or is repaired. */
export const poppedKeyOf = (health: Record<string, PartHealth>): string =>
  Object.entries(health).filter(([, h]) => h.popped).map(([id]) => id).sort().join(',')

// Node id = terminal id. Popped parts (and wires touching them) are omitted; pass the health record or
// the set of popped ids. `caught` is the reeds a magnet holds closed, when the caller already knows them;
// only working them out reads where the parts are.
export function toNetlist(doc: CircuitDoc, health: Record<string, PartHealth> | ReadonlySet<string>, caught: ReadonlySet<string> = caughtReeds(doc)): Netlist {
  const popped = health instanceof Set ? (id: string) => health.has(id) : (id: string) => (health as Record<string, PartHealth>)[id]?.popped === true
  const parts: NetPart[] = []
  for (const p of doc.parts) {
    const pins = Object.keys(PART_DEFS[p.kind].pins)
    if (popped(p.id) || !pins.length) continue // a part with no pins (the magnet) is not in the circuit
    const nodes = Object.fromEntries(pins.map((pin) => [pin, `${p.id}:${pin}`]))
    const params = { ...p.params }
    if (p.kind === 'reed') params.closed = caught.has(p.id)
    parts.push({ id: p.id, kind: p.kind, nodes, params })
  }
  for (const w of doc.wires) {
    if (popped(partIdOf(w.from)) || popped(partIdOf(w.to))) continue
    parts.push({ id: w.id, kind: 'wire', nodes: { a: w.from, b: w.to }, params: {} })
  }
  return { parts }
}
