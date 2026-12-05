import { describe, it, expect } from 'vitest'
import { buildTopology } from '../../engine/topology'
import type { Netlist, NetPart } from '../../engine/types'

const part = (id: string, a: string, b: string, kind: NetPart['kind'] = 'resistor'): NetPart => ({
  id,
  kind,
  nodes: { a, b },
  params: {},
})

describe('buildTopology', () => {
  it('gives two disconnected loops two reference nodes', () => {
    const net: Netlist = {
      parts: [
        part('r1', 'a', 'b'),
        part('r2', 'b', 'a'),
        part('r3', 'x', 'y'),
        part('r4', 'y', 'x'),
      ],
    }
    const topo = buildTopology(net)
    expect(topo.refs.size).toBe(2)
    expect(topo.refs.has('a')).toBe(true)
    expect(topo.refs.has('x')).toBe(true)
    expect(topo.size).toBe(2)
  })

  it('makes a single part reference its smallest node and index the other', () => {
    const topo = buildTopology({ parts: [part('r1', 'x', 'y')] })
    expect(topo.size).toBe(1)
    expect(topo.refs.has('x')).toBe(true)
    expect(topo.index.has('x')).toBe(false)
    expect(topo.index.get('y')).toBe(0)
  })

  it('gives identical refs and indices regardless of part order', () => {
    const parts = [
      part('r1', 'n3', 'n1'),
      part('r2', 'n2', 'n4'),
      part('r3', 'n4', 'n5'),
      part('r4', 'n9', 'n8'),
    ]
    const forward = buildTopology({ parts })
    const reversed = buildTopology({ parts: [...parts].reverse() })
    expect([...reversed.refs].sort()).toEqual([...forward.refs].sort())
    expect(reversed.size).toBe(forward.size)
    expect([...reversed.index.entries()].sort()).toEqual([...forward.index.entries()].sort())
  })

  it('treats an open switch as joining its nodes', () => {
    const open = { ...part('s1', 'p', 'q', 'switch'), params: { closed: false } }
    const topo = buildTopology({ parts: [open, part('r1', 'q', 'r')] })
    expect(topo.refs.size).toBe(1)
    expect(topo.refs.has('p')).toBe(true)
    expect(topo.size).toBe(2)
  })

  it('joins every pin node of a part into one island', () => {
    const threePins: NetPart = { ...part('t1', 'p', 'q'), nodes: { a: 'p', w: 'q', b: 'r' } }
    const topo = buildTopology({ parts: [threePins, part('r1', 'r', 's')] })
    expect([...topo.refs]).toEqual(['p'])
    expect([...topo.index.keys()]).toEqual(['q', 'r', 's'])
  })

  it('returns an empty topology for an empty netlist', () => {
    const topo = buildTopology({ parts: [] })
    expect(topo.size).toBe(0)
    expect(topo.refs.size).toBe(0)
    expect(topo.index.size).toBe(0)
  })
})
