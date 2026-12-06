import { describe, it, expect } from 'vitest'
import { solve } from '../../engine/solve'
import { derive, RATINGS } from '../../engine/derive'
import { NPN_BF, NPN_BR, NPN_IS, NPN_VT } from '../../engine/models'
import { MODELS } from '../../engine/parts'
import type { NetPart, Netlist, SolveResult } from '../../engine/types'
import { npn, npnSwitch } from './fixtures'

const bat = (id = 'B', a = 'p', b = 'n'): NetPart => ({ id, kind: 'battery', nodes: { a, b }, params: { voltage: 9 } })
const res = (id: string, a: string, b: string, ohms: number): NetPart => ({ id, kind: 'resistor', nodes: { a, b }, params: { ohms } })
const motor = (id: string, a: string, b: string): NetPart => ({ id, kind: 'motor', nodes: { a, b }, params: {} })
const lamp = (id: string, a: string, b: string): NetPart => ({ id, kind: 'lamp', nodes: { a, b }, params: {} })
const wire = (id: string, a: string, b: string): NetPart => ({ id, kind: 'wire', nodes: { a, b }, params: {} })

type Solved = Extract<SolveResult, { ok: true }>
function ok(net: Netlist): Solved {
  const r = solve(net)
  if (!r.ok) throw new Error('solve failed: ' + r.reason)
  return r
}
const partOf = (net: Netlist, id: string) => net.parts.find((p) => p.id === id)!

/** Two transistors chained (Darlington): T1's emitter drives T2's base; the motor is on T2's collector. */
const chained: Netlist = {
  parts: [
    bat(),
    res('RB', 'p', 'rb', 10000),
    wire('WB', 'rb', 'b1'),
    npn('T1', 'p', 'b1', 'e1'),
    wire('WB2', 'e1', 'b2'),
    motor('M', 'p', 'mc'),
    wire('WC', 'mc', 'c2'),
    npn('T2', 'c2', 'b2', 'n'),
  ],
}

describe('NPN transistor', () => {
  it('has pins c, b, e and the ngspice model constants', () => {
    expect(MODELS.transistor.pins).toEqual(['c', 'b', 'e'])
    expect([NPN_IS, NPN_BF, NPN_BR, NPN_VT]).toEqual([1e-14, 100, 1, 0.025852])
    expect([RATINGS.transistorMaxW, RATINGS.transistorMaxBaseA]).toEqual([2, 0.05])
  })

  it('1 kΩ base runs the motor', () => {
    const net = npnSwitch(1000)
    const r = ok(net)
    expect(Math.abs(r.parts.M!.voltage)).toBeGreaterThanOrEqual(6.4)
    expect(Math.abs(r.parts.M!.voltage)).toBeLessThanOrEqual(7.0)
    expect(r.parts.T!.power).toBeLessThan(1)
    expect(derive(partOf(net, 'T'), r.parts.T!).overloaded).toBe(false)
  })

  it('10 kΩ base barely moves it', () => {
    const net = npnSwitch(10000)
    const r = ok(net)
    expect(r.parts.M!.voltage).toBeGreaterThanOrEqual(0.7)
    expect(r.parts.M!.voltage).toBeLessThanOrEqual(0.95)
    expect(derive(partOf(net, 'T'), r.parts.T!).overloaded).toBe(false)
  })

  it('LED on the collector', () => {
    const r = ok(npnSwitch(10000, 'led'))
    expect(r.parts.D!.current).toBeGreaterThanOrEqual(0.020)
    expect(r.parts.D!.current).toBeLessThanOrEqual(0.023)
  })

  it('base straight to + overloads', () => {
    const net: Netlist = { parts: [bat(), motor('M', 'p', 'c'), npn('T', 'c', 'p', 'n')] }
    const r = ok(net)
    expect(r.parts.T!.base).toBeGreaterThan(1)
    expect(derive(partOf(net, 'T'), r.parts.T!).overloaded).toBe(true)
  })

  it('open base: collector current < 1e-6', () => {
    const r = ok({ parts: [bat(), motor('M', 'p', 'c'), npn('T', 'c', 'open', 'n')] })
    expect(Math.abs(r.parts.T!.current)).toBeLessThan(1e-6)
  })

  it('reports V(c) − V(e), the base current and Vce·Ic + Vbe·Ib', () => {
    const r = ok(npnSwitch(1000))
    const t = r.parts.T!
    expect(t.voltage).toBeCloseTo(r.nodes.c! - r.nodes.n!, 12)
    const vbe = r.nodes.b! - r.nodes.n!
    expect(t.power).toBeCloseTo(t.voltage * t.current + vbe * t.base!, 9)
  })

  it('odd wiring solves', () => {
    const nets: Netlist[] = [
      // c and e swapped
      { parts: [bat(), res('RB', 'p', 'b', 1000), motor('M', 'p', 'mc'), npn('T', 'n', 'b', 'mc')] },
      // base only wired
      { parts: [bat(), res('RB', 'p', 'b', 1000), npn('T', 'tc', 'b', 'te')] },
      chained,
      // no battery
      { parts: [npn('T', 'c', 'b', 'e'), res('R', 'c', 'b', 1000)] },
      { parts: [npn('T', 'c', 'b', 'e')] },
    ]
    for (const net of nets) expect(solve(net).ok).toBe(true)
  })

  it('wire currents are accurate', () => {
    const cases: [Netlist, [string, string, 'current' | 'base'][]][] = [
      ...[330, 1000, 10000].map((o): [Netlist, [string, string, 'current' | 'base'][]] => [npnSwitch(o), [['WB', 'T', 'base'], ['WC', 'T', 'current']]]),
      [npnSwitch(10000, 'led'), [['WB', 'T', 'base'], ['WC', 'T', 'current']]],
      [chained, [['WB', 'T1', 'base'], ['WB2', 'T2', 'base'], ['WC', 'T2', 'current']]],
    ]
    for (const [net, pairs] of cases) {
      const r = ok(net)
      for (const [w, t, field] of pairs) {
        expect(Math.abs(r.parts[w]!.current - r.parts[t]![field]!), `${w} vs ${t}.${field}`).toBeLessThan(1e-4)
      }
    }
  })

  it('nodes and islands', () => {
    const r = ok(npnSwitch(1000))
    expect(r.nodes.c! - r.nodes.n!).toBeCloseTo(r.parts.T!.voltage, 12)
    const two = ok({ parts: [bat('B1', 'p1', 'n1'), lamp('L1', 'p1', 'n1'), bat('B2', 'p2', 'n2'), lamp('L2', 'p2', 'n2')] })
    expect(two.islands.p1).toBe(two.islands.n1)
    expect(two.islands.p2).toBe(two.islands.n2)
    expect(two.islands.p1).not.toBe(two.islands.p2)
    expect(two.nodes.p1! - two.nodes.n1!).toBeCloseTo(two.parts.L1!.voltage, 12)
  })
  it('solves a 50-part net with 5 transistors under 16 ms (median)', () => {
    const led = (id: string, a: string, b: string): NetPart => ({ id, kind: 'led', nodes: { a, b }, params: { color: 'red' } })
    const parts: NetPart[] = [bat()]
    // Five switch stages: 10 kΩ into the base, 330 Ω and an LED on the collector, emitter to the −.
    for (let i = 0; i < 5; i++) {
      parts.push(res(`rb${i}`, 'p', `b${i}`, 10000), npn(`t${i}`, `c${i}`, `b${i}`, 'n'), res(`rc${i}`, 'p', `m${i}`, 330), led(`l${i}`, `m${i}`, `c${i}`))
    }
    // Fill to 50 with resistor + LED branches (14 of them) and one last resistor.
    for (let i = 0; i < 14; i++) parts.push(res(`s${i}`, 'p', `x${i}`, 680), led(`d${i}`, `x${i}`, 'n'))
    parts.push(res('last', 'p', 'n', 1000))
    expect(parts).toHaveLength(50)
    expect(parts.filter((p) => p.kind === 'transistor')).toHaveLength(5)
    expect(ok({ parts }).parts.t0!.current).toBeGreaterThan(0.01)
    for (let i = 0; i < 10; i++) solve({ parts })
    const times: number[] = []
    for (let i = 0; i < 20; i++) {
      const t = performance.now()
      solve({ parts })
      times.push(performance.now() - t)
    }
    times.sort((a, b) => a - b)
    expect((times[9]! + times[10]!) / 2).toBeLessThan(16)
  })
})
