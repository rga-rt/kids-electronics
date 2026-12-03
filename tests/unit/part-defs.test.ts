import { describe, it, expect } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { MODELS } from '../../engine/parts'
import { PART_DEFS } from '../../lib/circuit/parts'
import { pinOf, terminalPosition, terminalsOf } from '../../lib/circuit/geometry'
import type { PlaceableKind, PlacedPart } from '../../lib/circuit/doc'
import { useWorkbenchStore } from '../../stores/workbench'

const kinds = Object.keys(PART_DEFS) as PlaceableKind[]
const resistor = (rotation: PlacedPart['rotation'] = 0): PlacedPart => ({ id: 'r1', kind: 'resistor', x: 100, y: 100, rotation, params: { ohms: 330 } })

describe('PART_DEFS', () => {
  it('defines every placeable kind', () => {
    expect([...kinds].sort()).toEqual(Object.keys(MODELS).filter((k) => k !== 'wire').sort())
  })
  it('declares the same pins as the engine model of each kind', () => {
    for (const k of kinds) expect(Object.keys(PART_DEFS[k].pins), k).toEqual([...MODELS[k].pins])
  })
  it('keeps the Release 0 sizes and pin offsets', () => {
    expect(PART_DEFS.battery.size).toEqual({ w: 60, h: 100 })
    expect(PART_DEFS.battery.pins).toEqual({ a: { dx: 0, dy: -50 }, b: { dx: 0, dy: 50 } })
    for (const k of kinds.filter((k) => k !== 'battery')) {
      expect(PART_DEFS[k].size, k).toEqual({ w: 88, h: 44 })
      expect(PART_DEFS[k].pins, k).toEqual({ a: { dx: -44, dy: 0 }, b: { dx: 44, dy: 0 } })
    }
  })
})

describe('terminals', () => {
  it('places a named pin, rotated with its part', () => {
    expect(terminalPosition(resistor(90), 'a')).toEqual({ x: 100, y: 56 })
  })
  it('lists them in the order PART_DEFS declares the pins', () => {
    expect(terminalsOf(resistor())).toEqual(['r1:a', 'r1:b'])
  })
  it('reads the pin name back from a terminal id', () => {
    expect(pinOf('r1:a')).toBe('a')
    expect(pinOf('r1:w')).toBe('w')
  })
})

describe('connect', () => {
  it('rejects a pin the part does not declare, without history', () => {
    setActivePinia(createPinia())
    const s = useWorkbenchStore()
    s.loadDoc({ parts: [resistor(), { id: 'b1', kind: 'battery', x: 300, y: 100, rotation: 0, params: { voltage: 3 } }], wires: [] })
    expect(s.connect('r1:z', 'b1:a')).toBeNull()
    expect(s.connect('b1:a', 'r1:z')).toBeNull()
    expect(s.connect('r1:toString', 'b1:a')).toBeNull()
    expect(s.doc.wires).toEqual([])
    expect(s.canUndo).toBe(false)
    expect(s.connect('r1:a', 'b1:a')).toBeTruthy()
  })
})
