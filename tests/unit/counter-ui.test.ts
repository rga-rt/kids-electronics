import { describe, it, expect } from 'vitest'
import { derive } from '../../engine/derive'
import { MODELS } from '../../engine/parts'
import { PART_DEFS, terminalKey } from '../../lib/circuit/parts'
import { terminalPosition, terminalsOf } from '../../lib/circuit/geometry'
import { isMomentary, snapshotDoc, toNetlist, type PlacedPart } from '../../lib/circuit/doc'
import { FREE_PLAY_TRAY } from '../../content/parts'
import { COMPONENT_CARDS } from '../../content/components'
import { counter } from '../engine/fixtures'
import { counter as counterPart } from './fixtures/world4-docs'
import es from '../../locales/es.json'
import en from '../../locales/en.json'

const d = PART_DEFS.counter4017
const PINS = ['gnd', 'vcc', 'clk', 'rst', 'q0', 'q1', 'q2', 'q3', 'q4', 'q5']

describe('counter derive', () => {
  it('passes the count on as active and leaves other parts alone', () => {
    const chip = counter('c', {})
    const r = { current: 0, voltage: 9, power: 0 }
    expect(derive(chip, { ...r, out: 3 }).active).toBe(3)
    expect(derive(chip, r).active).toBe(0)
    expect(derive({ ...chip, kind: 'resistor' }, { ...r, out: 3 }).active).toBeUndefined()
  })
})

describe('counter part def', () => {
  it('is in the parts group with the engine pins in order, not momentary', () => {
    expect(d.group).toBe('parts')
    expect(Object.keys(d.pins)).toEqual([...MODELS.counter4017.pins])
    expect(Object.keys(d.pins)).toEqual(PINS)
    expect(d.value).toBeUndefined()
    expect(isMomentary('counter4017')).toBe(false)
  })
  it('keeps every pair of pins at least 68 units apart, inside the drawing, also turned', () => {
    const pins = Object.values(d.pins)
    for (const rot of [0, 90]) {
      const at = pins.map((p) => ({ x: rot ? -p.dy : p.dx, y: rot ? p.dx : p.dy }))
      for (let i = 0; i < at.length; i++) {
        for (let j = i + 1; j < at.length; j++) expect(Math.hypot(at[i]!.x - at[j]!.x, at[i]!.y - at[j]!.y), `${rot} ${i}-${j}`).toBeGreaterThanOrEqual(68)
      }
    }
    for (const p of pins) {
      expect(Math.abs(p.dx)).toBeLessThanOrEqual(d.size.w / 2)
      expect(Math.abs(p.dy)).toBeLessThanOrEqual(d.size.h / 2)
    }
  })
  it('puts gnd vcc clk rst on one row and q0 to q5 on the other, left to right', () => {
    const row = (names: string[]) => names.map((n) => d.pins[n]!)
    const top = row(PINS.slice(0, 4))
    const bottom = row(PINS.slice(4))
    expect(new Set(top.map((p) => p.dy)).size).toBe(1)
    expect(new Set(bottom.map((p) => p.dy)).size).toBe(1)
    expect(top[0]!.dy).toBeLessThan(bottom[0]!.dy)
    for (const r of [top, bottom]) expect(r.every((p, i) => i === 0 || p.dx > r[i - 1]!.dx)).toBe(true)
  })
  it('turns with its part', () => {
    const part: PlacedPart = { id: 'c', kind: 'counter4017', x: 100, y: 100, rotation: 90, params: {} }
    expect(terminalsOf(part)).toEqual(PINS.map((p) => `c:${p}`))
    expect(terminalPosition(part, 'q5')).toEqual({ x: 100 - d.pins.q5!.dy, y: 100 + d.pins.q5!.dx })
  })
  it('names each pin in both languages', () => {
    for (const pin of PINS) {
      const k = terminalKey('counter4017', pin)
      expect((es.terminal as Record<string, string>)[k], pin).toContain(pin.toUpperCase())
      expect((es.terminal as Record<string, string>)[k], pin).toMatch(/^pata /)
      expect((en.terminal as Record<string, string>)[k], pin).toMatch(/^pin .*/)
    }
  })
  it('has a name in both languages and no es/en key missing', () => {
    expect([es.parts.counter4017, en.parts.counter4017]).toEqual(['Contador', 'Counter chip'])
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k]))
    expect(keys(es).sort()).toEqual(keys(en).sort())
  })
})

describe('counter in free play', () => {
  it('is offered once, with no params', () => {
    expect(FREE_PLAY_TRAY.filter((i) => i.kind === 'counter4017')).toEqual([{ kind: 'counter4017', params: {} }])
  })
  it('has a card with the pins, the 9 V need and a 16 V limit', () => {
    const c = COMPONENT_CARDS.counter4017
    for (const l of ['es', 'en'] as const) {
      expect(c.does[l]).toMatch(/CLK/)
      expect(c.does[l]).toMatch(/RST/)
      expect(c.does[l]).toMatch(/9 V/)
      expect(c.unitsNote![l]).toMatch(/16 V/)
      if (l === 'es') for (const t of Object.values(c).flatMap((x) => Object.values(x))) expect(t).not.toContain(';')
    }
  })
  it('saves and loads with all ten pins in the netlist', () => {
    const doc = { parts: [counterPart('c')], wires: [] }
    expect(snapshotDoc(doc)).toEqual(doc)
    expect(Object.keys(toNetlist(doc, new Set()).parts[0]!.nodes)).toEqual(PINS)
  })
})
