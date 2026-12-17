import { describe, it, expect } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { MODELS } from '../../engine/parts'
import { PART_DEFS, terminalKey } from '../../lib/circuit/parts'
import { pinOf, terminalPosition, terminalsOf } from '../../lib/circuit/geometry'
import type { PlaceableKind, PlacedPart } from '../../lib/circuit/doc'
import { useWorkbenchStore } from '../../stores/workbench'
import es from '../../locales/es.json'
import en from '../../locales/en.json'

const kinds = Object.keys(PART_DEFS) as PlaceableKind[]
const resistor = (rotation: PlacedPart['rotation'] = 0): PlacedPart => ({ id: 'r1', kind: 'resistor', x: 100, y: 100, rotation, params: { ohms: 330 } })

describe('PART_DEFS', () => {
  it('defines every placeable kind', () => {
    expect([...kinds].sort()).toEqual(// TODO(Task 2): revert the timer555 filter, it gets a PART_DEF
    Object.keys(MODELS).filter((k) => k !== 'wire' && k !== 'timer555').sort())
  })
  it('declares the same pins as the engine model of each kind', () => {
    for (const k of kinds) expect(Object.keys(PART_DEFS[k].pins), k).toEqual([...MODELS[k].pins])
  })
  it('defines the knob: square, the slider below, 50 Ω and 1 kΩ', () => {
    expect(PART_DEFS.knob.size).toEqual({ w: 88, h: 88 })
    expect(Object.entries(PART_DEFS.knob.pins)).toEqual([['a', { dx: -44, dy: 22 }], ['w', { dx: 0, dy: 44 }], ['b', { dx: 44, dy: 22 }]])
    expect(PART_DEFS.knob.poles).toBeUndefined()
    expect(PART_DEFS.knob.value).toEqual({ key: 'ohms', options: [50, 1000], aria: 'actions.resistance' })
  })
  it('defines the buzzer and the motor: inline, no values, only the motor polarized (a = +)', () => {
    for (const k of ['buzzer', 'motor'] as const) {
      expect(PART_DEFS[k].size, k).toEqual({ w: 88, h: 44 })
      expect(PART_DEFS[k].pins, k).toEqual({ a: { dx: -44, dy: 0 }, b: { dx: 44, dy: 0 } })
      expect(PART_DEFS[k].value, k).toBeUndefined()
    }
    expect(PART_DEFS.buzzer.poles).toBeUndefined()
    expect(PART_DEFS.motor.poles).toEqual({ a: 'plus', b: 'minus' })
    expect([es.parts.buzzer, en.parts.buzzer, es.parts.motor, en.parts.motor]).toEqual(['Zumbador', 'Buzzer', 'Motor', 'Motor'])
  })
  it('defines the transistor: square, base left, collector top right, emitter bottom right, each pin by name', () => {
    expect(PART_DEFS.transistor.size).toEqual({ w: 88, h: 88 })
    expect(PART_DEFS.transistor.pins).toEqual({ c: { dx: 22, dy: -44 }, b: { dx: -44, dy: 0 }, e: { dx: 22, dy: 44 } })
    expect(PART_DEFS.transistor.poles).toBeUndefined()
    expect(PART_DEFS.transistor.value).toBeUndefined()
    expect(['c', 'b', 'e'].map((pin) => es.terminal[terminalKey('transistor', pin) as keyof typeof es.terminal])).toEqual(['colector', 'base', 'emisor'])
    expect(['c', 'b', 'e'].map((pin) => en.terminal[terminalKey('transistor', pin) as keyof typeof en.terminal])).toEqual(['collector', 'base', 'emitter'])
    // A resistor's b pin keeps its letter: the transistor's base has a name of its own.
    expect(terminalKey('resistor', 'b')).toBe('b')
    expect([es.parts.transistor, en.parts.transistor]).toEqual(['Transistor', 'Transistor'])
  })
  it('lists every part\'s value options in ascending order, without repeats', () => {
    for (const k of kinds) {
      const options = PART_DEFS[k].value?.options
      if (!options) continue
      expect(options, k).toEqual([...new Set(options)].sort((a, b) => a - b))
    }
  })
  it('has a name in both languages for every kind and every pin', () => {
    for (const messages of [es, en]) {
      for (const k of kinds) {
        expect((messages.parts as Record<string, string>)[k], k).toBeTruthy()
        for (const pin of Object.keys(PART_DEFS[k].pins)) {
          expect((messages.terminal as Record<string, string>)[terminalKey(k, pin)], `${k}:${pin}`).toBeTruthy()
        }
      }
    }
  })
  it('keeps the Release 0 sizes and pin offsets', () => {
    expect(PART_DEFS.battery.size).toEqual({ w: 60, h: 100 })
    expect(PART_DEFS.battery.pins).toEqual({ a: { dx: 0, dy: -50 }, b: { dx: 0, dy: 50 } })
    for (const k of ['resistor', 'led', 'lamp', 'switch', 'button'] as const) {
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
