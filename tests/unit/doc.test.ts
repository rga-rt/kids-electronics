import { describe, it, expect } from 'vitest'
import { terminalOf, terminalPosition, terminalSide, PART_SIZE } from '../../lib/circuit/geometry'
import { toNetlist } from '../../lib/circuit/doc'
import type { CircuitDoc, PlacedPart } from '../../lib/circuit/doc'

const res = (rotation: PlacedPart['rotation']): PlacedPart => ({ id: 'r1', kind: 'resistor', x: 100, y: 100, rotation, params: { ohms: 100 } })

describe('geometry', () => {
  it('rotates terminals clockwise', () => {
    expect(terminalPosition(res(0), 'a')).toEqual({ x: 56, y: 100 })
    expect(terminalPosition(res(90), 'a')).toEqual({ x: 100, y: 56 })
    expect(terminalPosition(res(90), 'b')).toEqual({ x: 100, y: 144 })
  })
  it('battery terminals are top and bottom', () => {
    const b: PlacedPart = { id: 'b1', kind: 'battery', x: 10, y: 10, rotation: 0, params: { voltage: 3 } }
    expect(terminalPosition(b, 'a')).toEqual({ x: 10, y: -40 })
    expect(terminalPosition(b, 'b')).toEqual({ x: 10, y: 60 })
    expect(PART_SIZE.battery).toEqual({ w: 60, h: 100 })
    expect(PART_SIZE.led).toEqual({ w: 88, h: 44 })
  })
})

describe('toNetlist', () => {
  const doc: CircuitDoc = {
    parts: [
      res(0),
      { id: 'l1', kind: 'led', x: 0, y: 0, rotation: 0, params: { color: 'red' } },
    ],
    wires: [{ id: 'w1', from: 'r1:b', to: 'l1:a' }],
  }
  it('maps parts and wires with terminal ids as nodes', () => {
    const n = toNetlist(doc, {})
    expect(n.parts).toContainEqual({ id: 'r1', kind: 'resistor', nodes: { a: 'r1:a', b: 'r1:b' }, params: { ohms: 100 } })
    expect(n.parts).toContainEqual({ id: 'w1', kind: 'wire', nodes: { a: 'r1:b', b: 'l1:a' }, params: {} })
  })
  it('omits popped parts and their wires', () => {
    const n = toNetlist(doc, { l1: { overloadedMs: 999, popped: true } })
    expect(n.parts.map((p) => p.id)).toEqual(['r1'])
  })
  it('keeps unpopped parts with stale health', () => {
    expect(toNetlist(doc, { l1: { overloadedMs: 500, popped: false } }).parts).toHaveLength(3)
  })
})

describe('terminalOf / terminalSide', () => {
  const doc: CircuitDoc = { parts: [res(0)], wires: [] }
  it('names the side of a terminal id', () => {
    expect(terminalSide('r1:a')).toBe('a')
    expect(terminalSide('r1:b')).toBe('b')
  })
  it('finds the part and the terminal position, from the doc or a map', () => {
    expect(terminalOf(doc, 'r1:b')).toEqual({ part: doc.parts[0], pos: { x: 144, y: 100 } })
    expect(terminalOf(new Map([['r1', doc.parts[0]!]]), 'r1:a')?.pos).toEqual({ x: 56, y: 100 })
  })
  it('is null when the part is gone', () => {
    expect(terminalOf(doc, 'zz:a')).toBeNull()
    expect(terminalOf(new Map(), 'r1:a')).toBeNull()
  })
})
