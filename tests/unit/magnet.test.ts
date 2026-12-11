import { describe, it, expect } from 'vitest'
import { caughtReeds, MAGNET_REACH } from '../../lib/circuit/magnet'
import { toNetlist, type CircuitDoc } from '../../lib/circuit/doc'
import { PART_DEFS } from '../../lib/circuit/parts'
import { terminalsOf } from '../../lib/circuit/geometry'
import { MODELS } from '../../engine/parts'
import { solve } from '../../engine/solve'

const doc = (mx: number): CircuitDoc => ({
  parts: [
    { id: 'r1', kind: 'reed', x: 100, y: 100, rotation: 0, params: {} },
    { id: 'm1', kind: 'magnet', x: mx, y: 100, rotation: 0, params: {} },
  ],
  wires: [],
})

describe('magnet and reed', () => {
  it('reach is 90 units; the magnet has no pins and is 56 x 56', () => {
    expect(MAGNET_REACH).toBe(90)
    expect(PART_DEFS.magnet.size).toEqual({ w: 56, h: 56 })
    expect(PART_DEFS.magnet.pins).toEqual({})
    expect(MODELS.magnet.pins).toEqual([])
    expect(terminalsOf(doc(0).parts[1]!)).toEqual([])
  })
  it('a magnet at 80 units catches the reed, at 100 it does not', () => {
    expect([...caughtReeds(doc(180))]).toEqual(['r1'])
    expect(caughtReeds(doc(200)).size).toBe(0)
  })
  it('the netlist has no magnet and the reed is closed only when caught', () => {
    const near = toNetlist(doc(180), new Set())
    expect(near.parts.map((p) => p.id)).toEqual(['r1'])
    expect(near.parts[0]!.params.closed).toBe(true)
    expect(toNetlist(doc(200), new Set()).parts[0]!.params.closed).toBe(false)
  })
  it('the engine solves a netlist built around a reed', () => {
    expect(() => solve(toNetlist(doc(180), new Set()))).not.toThrow()
  })
})
