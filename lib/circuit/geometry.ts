import type { PlaceableKind, PlacedPart } from './doc'

export const PART_SIZE: Record<PlaceableKind, { w: number; h: number }> = {
  battery: { w: 60, h: 100 },
  resistor: { w: 88, h: 44 },
  led: { w: 88, h: 44 },
  lamp: { w: 88, h: 44 },
  switch: { w: 88, h: 44 },
  button: { w: 88, h: 44 },
}

// (x, y) is the part centre. Rotation is clockwise in screen coords (y down).
export function terminalPosition(p: PlacedPart, t: 'a' | 'b'): { x: number; y: number } {
  const sign = t === 'a' ? -1 : 1
  let dx: number, dy: number
  if (p.kind === 'battery') { dx = 0; dy = sign * 50 } else { dx = sign * 44; dy = 0 }
  for (let i = 0; i < p.rotation / 90; i++) [dx, dy] = [-dy, dx]
  return { x: p.x + dx + 0, y: p.y + dy + 0 }
}
