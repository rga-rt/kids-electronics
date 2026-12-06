import type { CircuitDoc } from './doc'

/** How far from a reed's centre a magnet's centre still closes it (canvas units). */
export const MAGNET_REACH = 90

/** The ids of the reeds with a magnet within reach. Derived from positions, never stored in the doc. */
export function caughtReeds(doc: CircuitDoc): Set<string> {
  const magnets = doc.parts.filter((p) => p.kind === 'magnet')
  const caught = new Set<string>()
  if (!magnets.length) return caught
  for (const r of doc.parts) {
    if (r.kind === 'reed' && magnets.some((m) => Math.hypot(m.x - r.x, m.y - r.y) <= MAGNET_REACH)) caught.add(r.id)
  }
  return caught
}
