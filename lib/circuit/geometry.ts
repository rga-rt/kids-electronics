import { partIdOf } from './doc'
import type { CircuitDoc, PlacedPart, TerminalId } from './doc'
import { PART_DEFS } from './parts'

const hasPin = (p: PlacedPart, pin: string): boolean => Object.hasOwn(PART_DEFS[p.kind].pins, pin)

// (x, y) is the part centre; PART_DEFS gives each pin's offset from it. Rotation is clockwise in screen coords (y down).
export function terminalPosition(p: PlacedPart, pin: string): { x: number; y: number } {
  if (!hasPin(p, pin)) throw new Error(`part ${p.id} (${p.kind}) has no pin "${pin}"`)
  let { dx, dy } = PART_DEFS[p.kind].pins[pin]!
  for (let i = 0; i < p.rotation / 90; i++) [dx, dy] = [-dy, dx]
  return { x: p.x + dx + 0, y: p.y + dy + 0 }
}

/** Which pin of its part a terminal id ("<part>:<pin>") names. */
export const pinOf = (tid: TerminalId): string => tid.slice(tid.lastIndexOf(':') + 1)

/** A part's terminal ids, in the order PART_DEFS declares its pins. */
export function terminalsOf(p: PlacedPart): TerminalId[] {
  return Object.keys(PART_DEFS[p.kind].pins).map((pin): TerminalId => `${p.id}:${pin}`)
}

/** A terminal's part and canvas position, or null when the part is gone or has no such pin. Takes the doc or an id → part map. */
export function terminalOf(
  parts: CircuitDoc | ReadonlyMap<string, PlacedPart>,
  tid: TerminalId,
): { part: PlacedPart; pos: { x: number; y: number } } | null {
  const id = partIdOf(tid)
  const part = 'parts' in parts ? parts.parts.find((p) => p.id === id) : parts.get(id)
  const pin = pinOf(tid)
  return part && hasPin(part, pin) ? { part, pos: terminalPosition(part, pin) } : null
}
