// World map geometry: node positions in a viewBox and the wire path between them.
export type Pt = { x: number; y: number }
export interface MapLayout { w: number; h: number; nodes: Pt[]; vertical: boolean }

const WIDE: MapLayout = {
  w: 1000,
  h: 500,
  vertical: false,
  nodes: [{ x: 100, y: 340 }, { x: 300, y: 150 }, { x: 500, y: 330 }, { x: 700, y: 140 }, { x: 900, y: 320 }],
}
const TALL: MapLayout = {
  w: 400,
  h: 1100,
  vertical: true,
  nodes: [{ x: 100, y: 110 }, { x: 300, y: 330 }, { x: 100, y: 550 }, { x: 300, y: 770 }, { x: 200, y: 990 }],
}

export const mapLayout = (narrow: boolean): MapLayout => (narrow ? TALL : WIDE)

function controls(l: MapLayout, i: number): [Pt, Pt, Pt, Pt] {
  const a = l.nodes[i]!, b = l.nodes[i + 1]!
  // Wires leave each node sideways so they never run through the labels underneath.
  const dx = l.vertical ? Math.sign(b.x - a.x) * 170 : (b.x - a.x) / 2
  return [a, { x: a.x + dx, y: a.y }, { x: b.x - dx, y: b.y }, b]
}

/** Smooth cubic from node i to node i+1. */
export function segmentPath(l: MapLayout, i: number): string {
  const [a, c1, c2, b] = controls(l, i)
  return `M${a.x} ${a.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`
}

/** n+1 evenly spaced (in t) points along segment i, for transform keyframes. */
export function segmentPoints(l: MapLayout, i: number, n: number): Pt[] {
  const [p0, p1, p2, p3] = controls(l, i)
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = k / n, u = 1 - t
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    return { x: w[0]! * p0.x + w[1]! * p1.x + w[2]! * p2.x + w[3]! * p3.x, y: w[0]! * p0.y + w[1]! * p1.y + w[2]! * p2.y + w[3]! * p3.y }
  })
}
