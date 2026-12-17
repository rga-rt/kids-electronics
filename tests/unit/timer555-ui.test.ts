import { describe, it, expect } from 'vitest'
import { derive, UNLIT } from '../../engine/derive'
import { TIMER_DRAIN_OHMS, TIMER_MAX_OUT_A, TIMER_RATED_V, TIMER_REVERSE_V } from '../../engine/models'
import { MODELS } from '../../engine/parts'
import { PART_DEFS, terminalKey } from '../../lib/circuit/parts'
import { terminalPosition, terminalsOf } from '../../lib/circuit/geometry'
import { isMomentary, snapshotDoc, toNetlist, type PlacedPart } from '../../lib/circuit/doc'
import { FREE_PLAY_TRAY } from '../../content/parts'
import { COMPONENT_CARDS } from '../../content/components'
import type { NetPart } from '../../engine/types'
import es from '../../locales/es.json'
import en from '../../locales/en.json'

const chip: NetPart = { id: 'u', kind: 'timer555', nodes: { gnd: 'u:gnd', trig: 'u:trig', out: 'u:out', thr: 'u:thr', dis: 'u:dis', vcc: 'u:vcc' }, params: {} }
/** A result the way the model reports it: current = supply / drain + the OUT current (positive when OUT sources). */
const res = (voltage: number, outA = 0, out = 1) => ({ current: voltage / TIMER_DRAIN_OHMS + outA, voltage, power: 0, out })

describe('555 derive', () => {
  it('gives out as a boolean and leaves UNLIT alone', () => {
    expect(derive(chip, res(9, 0, 1)).out).toBe(true)
    expect(derive(chip, res(9, 0, 0)).out).toBe(false)
    expect(derive(chip, { current: 0, voltage: 9, power: 0 }).out).toBe(false)
    expect(UNLIT.out).toBeUndefined()
    expect(derive({ ...chip, kind: 'resistor' }, res(9)).out).toBeUndefined()
  })
  it('overloads above the rating and when reversed more than the tolerance, at the exact boundaries', () => {
    expect(derive(chip, res(TIMER_RATED_V)).overloaded).toBe(false)
    expect(derive(chip, res(TIMER_RATED_V + 0.01)).overloaded).toBe(true)
    expect(derive(chip, res(-TIMER_REVERSE_V)).overloaded).toBe(false)
    expect(derive(chip, res(-TIMER_REVERSE_V - 0.01)).overloaded).toBe(true)
    expect([TIMER_RATED_V, TIMER_REVERSE_V, TIMER_MAX_OUT_A]).toEqual([16, 0.5, 0.2])
  })
  it('overloads when OUT carries more than 0.2 A, sourcing or sinking, and not at exactly 0.2 A', () => {
    expect(derive(chip, res(0, TIMER_MAX_OUT_A)).overloaded).toBe(false)
    expect(derive(chip, res(0, -TIMER_MAX_OUT_A)).overloaded).toBe(false)
    expect(derive(chip, res(0, TIMER_MAX_OUT_A + 0.01)).overloaded).toBe(true)
    expect(derive(chip, res(0, -TIMER_MAX_OUT_A - 0.01)).overloaded).toBe(true)
    // The chip's own drain (9 mA at 9 V) does not count against OUT.
    expect(derive(chip, res(9, 0.19)).overloaded).toBe(false)
    expect(derive(chip, res(9, 0.195)).overloaded).toBe(false) // 0.204 A through VCC, 0.195 A through OUT
    expect(derive(chip, res(9, 0.21)).overloaded).toBe(true)
    expect(derive(chip, res(9, 0)).overloaded).toBe(false)
  })
})

describe('555 part def', () => {
  const d = PART_DEFS.timer555
  it('is in the parts group with six pins, in the engine order, no value, not momentary', () => {
    expect(d.group).toBe('parts')
    expect(Object.keys(d.pins)).toEqual([...MODELS.timer555.pins])
    expect(Object.keys(d.pins)).toHaveLength(6)
    expect(d.value).toBeUndefined()
    expect(d.poles).toBeUndefined()
    expect(isMomentary('timer555')).toBe(false)
  })
  it('keeps every pair of pins at least 44 px apart, on the two long sides', () => {
    const pins = Object.values(d.pins)
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        expect(Math.hypot(pins[i]!.dx - pins[j]!.dx, pins[i]!.dy - pins[j]!.dy), `${i}-${j}`).toBeGreaterThanOrEqual(44)
      }
    }
    expect(new Set(pins.map((p) => p.dx)).size).toBe(2)
    for (const p of pins) {
      expect(Math.abs(p.dx)).toBeLessThanOrEqual(d.size.w / 2)
      expect(Math.abs(p.dy)).toBeLessThanOrEqual(d.size.h / 2)
    }
  })
  it('puts the pins where the card says: 2, 6, 1 down the left, 8, 7, 3 down the right', () => {
    const p = d.pins
    expect([p.trig!.dy, p.thr!.dy, p.gnd!.dy].every((y, i, a) => i === 0 || y > a[i - 1]!)).toBe(true)
    expect([p.vcc!.dy, p.dis!.dy, p.out!.dy].every((y, i, a) => i === 0 || y > a[i - 1]!)).toBe(true)
    expect(p.trig!.dx).toBe(p.gnd!.dx)
    expect(p.vcc!.dx).toBe(p.out!.dx)
    expect(p.trig!.dx).toBeLessThan(0)
    expect(p.vcc!.dx).toBeGreaterThan(0)
  })
  it('turns with its part', () => {
    const part: PlacedPart = { id: 'u', kind: 'timer555', x: 100, y: 100, rotation: 90, params: {} }
    expect(terminalsOf(part)).toEqual(['u:gnd', 'u:trig', 'u:out', 'u:thr', 'u:dis', 'u:vcc'])
    expect(terminalPosition(part, 'vcc')).toEqual({ x: 100 - d.pins.vcc!.dy, y: 100 + d.pins.vcc!.dx })
  })
  it('names each pin in both languages, with its number and its name', () => {
    const want = { gnd: '1, GND', trig: '2, TRIG', out: '3, OUT', thr: '6, THR', dis: '7, DIS', vcc: '8, VCC' }
    for (const [pin, text] of Object.entries(want)) {
      expect((es.terminal as Record<string, string>)[terminalKey('timer555', pin)], pin).toContain(`pata ${text}`)
      expect((en.terminal as Record<string, string>)[terminalKey('timer555', pin)], pin).toContain(`pin ${text}`)
    }
  })
  it('has a name in both languages and no es/en key missing', () => {
    expect([es.parts.timer555, en.parts.timer555]).toEqual(['Temporizador 555', '555 timer'])
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k]))
    expect(keys(es).sort()).toEqual(keys(en).sort())
  })
})

describe('555 in free play', () => {
  it('is offered once, with no params', () => {
    expect(FREE_PLAY_TRAY.filter((i) => i.kind === 'timer555')).toEqual([{ kind: 'timer555', params: {} }])
  })
  it('has a card that says what it does, lists every pin, needs 9 V and has a 16 V limit', () => {
    const c = COMPONENT_CARDS.timer555
    expect(c.what.es).toMatch(/relojito/)
    expect(c.what.en).toMatch(/tiny clock/)
    for (const pin of ['1 GND', '2 TRIG', '3 OUT', '6 THR', '7 DIS', '8 VCC']) {
      expect(c.does.es).toContain(pin)
      expect(c.does.en).toContain(pin)
    }
    // The working voltage is always visible (does and try, no units switch needed); the units note keeps the limit.
    for (const l of ['es', 'en'] as const) {
      expect(c.does[l]).toMatch(/9 V/)
      expect(c.try[l]).toMatch(/9 V/)
      expect(c.try[l]).toMatch(l === 'es' ? /4,5 V.*se duerme/ : /4\.5 V.*sleep/)
      expect(c.unitsNote![l]).toMatch(/16 V/)
      expect(c.unitsNote![l]).not.toMatch(/4[,.]5/)
    }
    expect(c.unitsNote!.es).toMatch(/al revés/)
    expect(c.unitsNote!.en).toMatch(/backwards/)
  })
  it('saves a circuit with a 555 without a latch in it, and the netlist has all six pins', () => {
    const doc = { parts: [{ id: 'u', kind: 'timer555' as const, x: 0, y: 0, rotation: 0 as const, params: {} }], wires: [] }
    const saved = snapshotDoc(doc)
    expect(saved).toEqual(doc)
    expect(JSON.stringify(saved)).not.toMatch(/state|latch/)
    expect(Object.keys(toNetlist(saved, new Set()).parts[0]!.nodes)).toEqual(['gnd', 'trig', 'out', 'thr', 'dis', 'vcc'])
    expect(toNetlist(saved, new Set(['u'])).parts).toEqual([])
  })
})
