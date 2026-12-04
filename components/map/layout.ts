// World map geometry: node positions in a viewBox and the wire paths between them. Every world's nodes share
// one list in path order; each world is a section with its own header, and one wire joins it to the next.
export type Pt = { x: number; y: number }
export interface MapSection {
  /** This world's nodes: indices `start` up to, not including, `end`. */
  start: number
  end: number
  /** i18n key of the world's header. */
  title: string
  /** Where the header sits: its centre in the tall layout, its left end (vertically centred) in the wide one. */
  header: Pt
  /** The panel behind the world, from `top` down to `bottom`. */
  top: number
  bottom: number
}
export interface MapLayout { w: number; h: number; nodes: Pt[]; sections: MapSection[]; vertical: boolean }

const TITLES = ['map.title', 'map.world2']
const PANEL_GAP = 8

// Wide: one row per world, winding like a snake (the second row runs right to left), so the joining wire is a
// short loop down the side.
const WIDE = { w: 1000, row: 290, left: 100, right: 870, header: { x: 20, y: 20 }, high: 122, low: 144 }
// Tall (phones): one zigzag column, 210 units a node so labels never meet, with extra room for each header.
const TALL = { w: 400, left: 100, right: 300, step: 210, header: 30, first: 150, headerAfter: 180, firstAfter: 320, tail: 150 }

function wide(sizes: number[]): MapLayout {
  const nodes: Pt[] = []
  const sections = sizes.map((n, k): MapSection => {
    const top = k * WIDE.row
    const start = nodes.length
    for (let j = 0; j < n; j++) {
      const along = (j / Math.max(1, n - 1)) * (WIDE.right - WIDE.left)
      nodes.push({ x: k % 2 ? WIDE.right - along : WIDE.left + along, y: top + (j % 2 ? WIDE.high : WIDE.low) })
    }
    return { start, end: nodes.length, title: TITLES[k]!, header: { x: WIDE.header.x, y: top + WIDE.header.y }, top, bottom: top + WIDE.row - PANEL_GAP }
  })
  return { w: WIDE.w, h: sizes.length * WIDE.row, nodes, sections, vertical: false }
}

function tall(sizes: number[]): MapLayout {
  const nodes: Pt[] = []
  const sections: MapSection[] = []
  let y = 0
  sizes.forEach((n, k) => {
    const header = k ? y + TALL.headerAfter : TALL.header
    y = k ? y + TALL.firstAfter : TALL.first
    const start = nodes.length
    for (let j = 0; j < n; j++) {
      if (j) y += TALL.step
      nodes.push({ x: nodes.length % 2 ? TALL.right : TALL.left, y })
    }
    const top = header - TALL.header
    if (k) sections[k - 1]!.bottom = top - PANEL_GAP
    sections.push({ start, end: nodes.length, title: TITLES[k]!, header: { x: TALL.w / 2, y: header }, top, bottom: 0 })
  })
  const h = y + TALL.tail
  sections.at(-1)!.bottom = h
  return { w: TALL.w, h, nodes, sections, vertical: true }
}

/** Narrow screens get the tall layout; `worldSizes` is the number of projects in each world, in path order. */
export const mapLayout = (narrow: boolean, worldSizes: number[]): MapLayout => (narrow ? tall(worldSizes) : wide(worldSizes))

/** The world that wire i (from node i to node i+1) belongs to, and whether it is the one joining it to the next. */
export function segmentWorld(l: MapLayout, i: number): { world: number; join: boolean } {
  const world = l.sections.findIndex((s) => i < s.end)
  return { world, join: i === l.sections[world]!.end - 1 }
}

function controls(l: MapLayout, i: number): [Pt, Pt, Pt, Pt] {
  const a = l.nodes[i]!, b = l.nodes[i + 1]!
  // Wires leave each node sideways so they never run through the labels underneath. The wide layout's
  // joining wire goes from one row straight down to the next, looping out past the end of the rows.
  let out: number, back: number
  if (l.vertical) out = back = Math.sign(b.x - a.x) * 170
  else if (segmentWorld(l, i).join) {
    out = (a.x > l.w / 2 ? 1 : -1) * 150
    back = -out
  } else out = back = (b.x - a.x) / 2
  return [a, { x: a.x + out, y: a.y }, { x: b.x - back, y: b.y }, b]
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
