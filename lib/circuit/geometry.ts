import { partIdOf } from './doc'
import type { CircuitDoc, PlaceableKind, PlacedPart } from './doc'

export const PART_SIZE: Record<PlaceableKind, { w: number; h: number }> = {
  battery: { w: 60, h: 100 },
  resistor: { w: 88, h: 44 },
  led: { w: 88, h: 44 },
  lamp: { w: 88, h: 44 },
  switch: { w: 88, h: 44 },
  button: { w: 88, h: 44 },
}

// (x, y) is the part centre. Rotation is clockwise in screen coords (y down).
// Terminals sit on the part's long axis: top/bottom ends of a battery, left/right ends of the rest.
export function terminalPosition(p: PlacedPart, t: 'a' | 'b'): { x: number; y: number } {
  const sign = t === 'a' ? -1 : 1
  const size = PART_SIZE[p.kind]
  let dx: number, dy: number
  if (p.kind === 'battery') { dx = 0; dy = sign * (size.h / 2) } else { dx = sign * (size.w / 2); dy = 0 }
  for (let i = 0; i < p.rotation / 90; i++) [dx, dy] = [-dy, dx]
  return { x: p.x + dx + 0, y: p.y + dy + 0 }
}

/** Which end of its part a terminal id ("<part>:a" / "<part>:b") names. */
export const terminalSide = (tid: string): 'a' | 'b' => (tid.endsWith(':a') ? 'a' : 'b')

/** A terminal's part and canvas position, or null when the part is gone. Takes the doc or an id → part map. */
export function terminalOf(
  parts: CircuitDoc | ReadonlyMap<string, PlacedPart>,
  tid: string,
): { part: PlacedPart; pos: { x: number; y: number } } | null {
  const id = partIdOf(tid)
  const part = 'parts' in parts ? parts.parts.find((p) => p.id === id) : parts.get(id)
  return part ? { part, pos: terminalPosition(part, terminalSide(tid)) } : null
}
