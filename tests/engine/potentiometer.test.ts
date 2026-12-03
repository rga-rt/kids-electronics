import { describe, it, expect } from 'vitest'
import { solve } from '../../engine/solve'
import { derive, RATINGS } from '../../engine/derive'
import { stepHealth, POP_AFTER_MS } from '../../engine/health'
import { KNOB_OHMS, POT_MIN_R } from '../../engine/models'
import { MODELS } from '../../engine/parts'
import type { NetPart, Netlist, PartResult, SolveResult } from '../../engine/types'

// Everything runs from a 9 V battery (r_int 2 Ω) between nodes p (+) and n (−).
const bat: NetPart = { id: 'B', kind: 'battery', nodes: { a: 'p', b: 'n' }, params: { voltage: 9 } }
const knob = (a: string, w: string, b: string, ohms: number, position?: number): NetPart => ({
  id: 'K',
  kind: 'knob',
  nodes: { a, w, b },
  params: position === undefined ? { ohms } : { ohms, position },
})
const res = (id: string, a: string, b: string, ohms: number): NetPart => ({ id, kind: 'resistor', nodes: { a, b }, params: { ohms } })
const redLed: NetPart = { id: 'D', kind: 'led', nodes: { a: 'y', b: 'n' }, params: { color: 'red' } }

type Solved = Extract<SolveResult, { ok: true }>
function ok(net: Netlist): Solved {
  const r = solve(net)
  if (!r.ok) throw new Error('solve failed: ' + r.reason)
  for (const [id, p] of Object.entries(r.parts)) {
    for (const x of [p.current, p.voltage, p.power, ...(p.sections ?? [])]) expect(Number.isFinite(x), id).toBe(true)
  }
  return r
}
const knobOf = (net: Netlist): PartResult => ok(net).parts.K!

// The knob wired as a variable resistor (slider and one end; b stays free).
const knobLed = (ohms: number, p: number): Netlist => ({ parts: [bat, knob('p', 'x', 'free', ohms, p), res('R', 'x', 'y', 330), redLed] })
const knobLoad = (p: number): Netlist => ({ parts: [bat, knob('p', 'x', 'free', 50, p), res('L', 'x', 'n', 10)] })
const ledLit = (net: Netlist): number => derive(redLed, ok(net).parts.D!).lit
/** The knob's a–w (or w–b) section straight across the battery. */
const across = (pins: 'aw' | 'wb', p: number, ohms = 50): Netlist => ({
  parts: [bat, pins === 'aw' ? knob('p', 'n', 'free', ohms, p) : knob('free', 'p', 'n', ohms, p)],
})
const overloaded = (net: Netlist): boolean => derive(net.parts.find((p) => p.id === 'K')!, knobOf(net)).overloaded

describe('potentiometer model', () => {
  it('declares the pins a, w (slider) and b, and its constants', () => {
    expect(MODELS.knob.pins).toEqual(['a', 'w', 'b'])
    expect(KNOB_OHMS).toEqual([1000, 50])
    expect(POT_MIN_R).toBe(1)
    expect(RATINGS.knobMaxW).toBe(2)
  })

  it('1 kΩ knob + 330 Ω + LED dims from 0.94 to 0.28', () => {
    expect(ledLit(knobLed(1000, 0.05))).toBeCloseTo(0.943, 2)
    expect(ledLit(knobLed(1000, 0.95))).toBeCloseTo(0.283, 2)
  })

  it('50 Ω knob drives the motor-sized 10 Ω load', () => {
    expect(Math.abs(ok(knobLoad(0.05)).parts.L!.voltage - 6.21)).toBeLessThanOrEqual(0.02)
    expect(Math.abs(ok(knobLoad(0.95)).parts.L!.voltage - 1.51)).toBeLessThanOrEqual(0.02)
  })

  it('splits the total resistance at the slider: current is a→w, voltage a−b, power the sum of both sections', () => {
    // 1 kΩ at 0.25: 250 Ω from a to w, 750 Ω from w to b, with a 1 kΩ load from w to −.
    const r = ok({ parts: [bat, knob('p', 'm', 'n', 1000, 0.25), res('L', 'm', 'n', 1000)] })
    const k = r.parts.K!
    const vm = r.parts.L!.voltage
    const va = -r.parts.B!.current // delivered amps
    expect(k.current).toBeCloseTo(va, 9)
    expect(k.voltage).toBeCloseTo(9 - 2 * va, 9)
    expect(k.current).toBeCloseTo((k.voltage - vm) / 250, 9)
    expect(k.sections![0]).toBeCloseTo((k.voltage - vm) ** 2 / 250, 9)
    expect(k.sections![1]).toBeCloseTo(vm ** 2 / 750, 9)
    expect(k.power).toBeCloseTo(k.sections![0] + k.sections![1], 12)
  })

  it('section never drops below 1 Ω at the ends', () => {
    for (const [p, pins] of [[0, 'aw'], [1, 'wb']] as const) {
      const k = knobOf(across(pins, p))
      // 9 V over r_int 2 Ω plus the 1 Ω section.
      expect(k.sections![pins === 'aw' ? 0 : 1]).toBeCloseTo(9, 6)
    }
    for (const p of [0, 1]) {
      ok(knobLed(1000, p))
      ok({ parts: [bat, knob('p', 'm', 'n', 1000, p)] })
    }
  })

  // Review Focus 5
  it('knob straight across 9 V near one end overloads', () => {
    for (const [pins, p] of [['aw', 0.02], ['wb', 0.98]] as const) {
      const net = across(pins, p)
      expect(knobOf(net).sections![pins === 'aw' ? 0 : 1]).toBeCloseTo(9, 6)
      expect(overloaded(net)).toBe(true)
      expect(stepHealth({}, net, ok(net), POP_AFTER_MS).health.K!.popped).toBe(true)
    }
  })

  it('is overloaded only when a section is above knobMaxW, whatever the sum', () => {
    const part = knob('a', 'w', 'b', 50)
    const r = (sections: [number, number]): PartResult => ({ current: 0, voltage: 0, power: sections[0] + sections[1], sections })
    expect(derive(part, r([2, 2]))).toEqual({ lit: 0, overloaded: false, hot: false, spin: 0, launchReady: false })
    expect(derive(part, r([2.01, 0])).overloaded).toBe(true)
    expect(derive(part, r([0, 2.01])).overloaded).toBe(true)
  })

  it('50 Ω knob controlling a 10 Ω load never overloads, at any position', () => {
    for (let i = 0; i <= 100; i++) expect(overloaded(knobLoad(i / 100)), `p ${i / 100}`).toBe(false)
  })

  it('unconnected slider solves', () => {
    const k = knobOf({ parts: [bat, knob('p', 'free', 'n', 50, 0.3)] })
    expect(k.current).toBeCloseTo(9 / 52, 9)
    expect(k.voltage).toBeCloseTo((9 * 50) / 52, 9)
  })

  it('solves with an end unconnected, nothing connected, or the slider tied to an end', () => {
    expect(knobOf({ parts: [bat, knob('free', 'p', 'n', 50, 0.5)] }).current).toBeCloseTo(0, 9)
    expect(knobOf({ parts: [bat, knob('f1', 'f2', 'f3', 50, 0)] }).power).toBeCloseTo(0, 12)
    const tied = knobOf({ parts: [bat, knob('p', 'p', 'n', 50, 0.5)] })
    expect(tied.current).toBeCloseTo(0, 12)
    expect(tied.sections![1]).toBeCloseTo((9 * 25 / 27) ** 2 / 25, 9)
  })

  it('position NaN or 2 is treated as 0.5 / 1', () => {
    const at = (p?: number) => knobOf({ parts: [bat, knob('p', 'm', 'n', 1000, p), res('L', 'm', 'n', 1000)] })
    expect(at(Number.NaN)).toEqual(at(0.5))
    expect(at(undefined)).toEqual(at(0.5))
    expect(at(2)).toEqual(at(1))
    expect(at(Infinity)).toEqual(at(1))
    expect(at(-1)).toEqual(at(0))
    expect(at(0)).not.toEqual(at(1))
  })

  it('a position that is not a number at all (a damaged saved doc) is treated as the middle', () => {
    const at = (p: unknown) => knobOf({ parts: [bat, knob('p', 'm', 'n', 1000, p as number), res('L', 'm', 'n', 1000)] })
    // JSON turns NaN into null.
    for (const bad of [null, '0.9', 'x']) expect(at(bad), String(bad)).toEqual(at(0.5))
  })

  it('a knob without a valid total resistance is open', () => {
    for (const ohms of [0, -50, Number.NaN]) {
      const k = knobOf({ parts: [bat, knob('p', 'm', 'n', ohms, 0.5)] })
      expect(k).toEqual({ current: 0, voltage: k.voltage, power: 0, sections: [0, 0] })
    }
  })
})
