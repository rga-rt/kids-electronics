import type { Netlist } from './types'

export interface Topology {
  index: Map<string, number>
  size: number
  refs: Set<string>
  /** Every node -> its island's reference node. */
  islands: Map<string, string>
}

// Groups nodes into islands (connected components, every part joining all of its pin
// nodes, open switches included) and picks each island's reference: the smallest battery
// pin in it, or its smallest node when it has no battery. A battery pin is always driven, so a
// floating pin (say an LED wired by one leg only) never becomes the
// reference, whatever the part ids are. Every other node gets a matrix row 0..size-1, assigned
// in sorted node-id order so the result does not depend on part order.
export function buildTopology(net: Netlist): Topology {
  const parent = new Map<string, string>()

  const find = (x: string): string => {
    let root = x
    while (parent.get(root) !== root) root = parent.get(root)!
    // Path compression.
    let cur = x
    while (cur !== root) {
      const next = parent.get(cur)!
      parent.set(cur, root)
      cur = next
    }
    return root
  }

  for (const p of net.parts) {
    let first: string | undefined
    for (const n of Object.values(p.nodes)) {
      if (!parent.has(n)) parent.set(n, n)
      if (first === undefined) {
        first = n
        continue
      }
      const ra = find(first)
      const rb = find(n)
      if (ra !== rb) parent.set(ra, rb)
    }
  }

  const batteryPins = new Set(net.parts.filter((p) => p.kind === 'battery').flatMap((p) => Object.values(p.nodes)))
  // Reference per island root: the smallest battery pin, else the smallest node.
  const before = (n: string, cur: string): boolean => {
    const nb = batteryPins.has(n)
    const cb = batteryPins.has(cur)
    return nb !== cb ? nb : n < cur
  }
  const minByRoot = new Map<string, string>()
  for (const n of parent.keys()) {
    const r = find(n)
    const cur = minByRoot.get(r)
    if (cur === undefined || before(n, cur)) minByRoot.set(r, n)
  }
  const refs = new Set(minByRoot.values())
  const islands = new Map<string, string>()
  for (const n of parent.keys()) islands.set(n, minByRoot.get(find(n))!)

  const rows = [...parent.keys()].filter((n) => !refs.has(n)).sort()
  const index = new Map<string, number>()
  rows.forEach((n, i) => index.set(n, i))

  return { index, size: rows.length, refs, islands }
}
