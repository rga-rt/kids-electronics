import { describe, it, expect } from 'vitest'
import { reactive } from 'vue'
import { pinOf, terminalOf, terminalPosition } from '../../lib/circuit/geometry'
import { snapshotDoc, toNetlist } from '../../lib/circuit/doc'
import type { CircuitDoc, PlacedPart } from '../../lib/circuit/doc'
import { solve } from '../../engine/solve'
import { R0_CASES } from './fixtures/r0-docs'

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
  })
  it('throws for a pin the part does not have', () => {
    expect(() => terminalPosition(res(0), 'z')).toThrow('no pin "z"')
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

describe('snapshotDoc', () => {
  const doc = (): CircuitDoc => ({
    parts: [res(90), { id: 'k1', kind: 'button', x: 0, y: 0, rotation: 0, params: { closed: true } }],
    wires: [{ id: 'w1', from: 'r1:b', to: 'k1:a' }],
  })
  it('copies a Vue proxy into plain objects that IndexedDB can store (structured clone)', () => {
    const live = reactive(doc())
    expect(() => structuredClone(live)).toThrow() // what storing the proxy itself would do
    const copy = snapshotDoc(live)
    expect(structuredClone(copy)).toEqual(copy)
    expect(copy.parts[0]).toEqual(doc().parts[0])
    expect(copy.wires).toEqual(doc().wires)
  })
  it('shares nothing with the original, releases pressed buttons and leaves the original pressed', () => {
    const d = doc()
    const copy = snapshotDoc(d)
    expect(copy.parts[1]!.params.closed).toBe(false)
    expect(d.parts[1]!.params.closed).toBe(true)
    copy.parts[0]!.params.ohms = 1
    copy.parts[0]!.x = 1
    copy.wires[0]!.to = 'k1:b'
    expect(d).toEqual(doc())
  })
})

describe('terminalOf / pinOf', () => {
  const doc: CircuitDoc = { parts: [res(0)], wires: [] }
  it('names the pin of a terminal id', () => {
    expect(pinOf('r1:a')).toBe('a')
    expect(pinOf('r1:b')).toBe('b')
  })
  it('finds the part and the terminal position, from the doc or a map', () => {
    expect(terminalOf(doc, 'r1:b')).toEqual({ part: doc.parts[0], pos: { x: 144, y: 100 } })
    expect(terminalOf(new Map([['r1', doc.parts[0]!]]), 'r1:a')?.pos).toEqual({ x: 56, y: 100 })
  })
  it('is null when the part is gone or has no such pin', () => {
    expect(terminalOf(doc, 'zz:a')).toBeNull()
    expect(terminalOf(new Map(), 'r1:a')).toBeNull()
    expect(terminalOf(doc, 'r1:z')).toBeNull()
  })
})

// A device upgraded from Release 0 keeps its circuits: they must wire up and carry the same currents.
describe('Release 0 documents', () => {
  for (const c of R0_CASES) {
    it(`${c.name}: solves to the same currents`, () => {
      const res = solve(toNetlist(c.doc, c.health))
      if (!res.ok) throw new Error(res.reason)
      expect(Object.keys(res.parts)).toEqual(Object.keys(c.currents))
      for (const [id, amps] of Object.entries(c.currents)) expect(res.parts[id]!.current, id).toBeCloseTo(amps, 12)
    })
  }
  it('finds both ends of every saved wire', () => {
    for (const w of R0_CASES.flatMap((c) => c.doc.wires.map((w) => ({ doc: c.doc, ...w })))) {
      expect(terminalOf(w.doc, w.from), w.from).not.toBeNull()
      expect(terminalOf(w.doc, w.to), w.to).not.toBeNull()
    }
  })
})
