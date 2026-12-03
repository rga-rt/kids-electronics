import { describe, it, expect } from 'vitest'
import { solve } from '../../engine/solve'
import type { LedColor, NetPart, Netlist, SolveResult } from '../../engine/types'

const bat = (voltage: 1.5 | 3 | 9): NetPart => ({ id: 'B', kind: 'battery', nodes: { a: 'p', b: 'n' }, params: { voltage } })
const res = (a: string, b: string, ohms = 330): NetPart => ({ id: 'R', kind: 'resistor', nodes: { a, b }, params: { ohms } })
const led = (a: string, b: string, color?: LedColor): NetPart => ({ id: 'D', kind: 'led', nodes: { a, b }, params: color ? { color } : {} })
const wire = (id: string, a: string, b: string): NetPart => ({ id, kind: 'wire', nodes: { a, b }, params: {} })

// battery + -> R -> LED anode ... LED cathode -> battery -
const series = (v: 1.5 | 3 | 9, color: LedColor, reversed = false): Netlist => ({
  parts: [
    bat(v),
    wire('w1', 'p', 'r1'),
    res('r1', 'x'),
    reversed ? led('y', 'x', color) : led('x', 'y', color),
    wire('w2', 'y', 'n'),
  ].map((p) => (p.id === 'r1' ? { ...p, nodes: { a: 'r1', b: 'x' } } : p)),
})

function ok(r: SolveResult) {
  if (!r.ok) throw new Error('solve failed: ' + r.reason)
  return r
}

describe('LED Newton-Raphson', () => {
  it('9V + 330Ω + red LED ≈ 21.7 mA', () => {
    const r = ok(solve(series(9, 'red')))
    const d = r.parts.D
    expect(d.current).toBeGreaterThanOrEqual(0.0215)
    expect(d.current).toBeLessThanOrEqual(0.0218)
    expect(d.voltage).toBeGreaterThanOrEqual(1.78)
    expect(d.voltage).toBeLessThanOrEqual(1.83)
    expect(d.power).toBeCloseTo(d.voltage * d.current, 9)
  })

  it('3V + 330Ω + blue LED is very dim', () => {
    const d = ok(solve(series(3, 'blue'))).parts.D
    expect(d.current).toBeGreaterThanOrEqual(0.0004)
    expect(d.current).toBeLessThanOrEqual(0.0008)
  })

  it('reversed LED blocks current', () => {
    const d = ok(solve(series(3, 'red', true))).parts.D
    expect(Math.abs(d.current)).toBeLessThan(1e-9)
    expect(d.voltage).toBeLessThan(-2.9)
  })

  it('9V straight into red LED gives large current (will pop)', () => {
    const d = ok(solve({ parts: [bat(9), led('p', 'n', 'red')] })).parts.D
    expect(d.current).toBeGreaterThan(3.0)
    expect(d.current).toBeLessThan(3.6)
  })

  it('converges in ≤ 50 iterations for all four colors at 9V + 330Ω', () => {
    for (const c of ['red', 'yellow', 'green', 'blue'] as LedColor[]) {
      const r = ok(solve(series(9, c)))
      expect(r.iterations).toBeLessThanOrEqual(50)
      expect(r.parts.D.current).toBeGreaterThan(0.01)
    }
  })

  it('reports no-converge instead of throwing when maxIter: 1', () => {
    const r = solve(series(9, 'red'), { maxIter: 1 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('no-converge')
  })

  it('missing or unknown color behaves as red', () => {
    const red = ok(solve(series(9, 'red'))).parts.D
    const none = ok(solve({ parts: series(9, 'red').parts.map((p) => (p.kind === 'led' ? led(p.nodes.a!, p.nodes.b!) : p)) })).parts.D
    const bogus = ok(solve({ parts: series(9, 'red').parts.map((p) => (p.kind === 'led' ? { ...p, params: { color: 'pink' as LedColor } } : p)) })).parts.D
    expect(none.current).toBeCloseTo(red.current, 12)
    expect(bogus.current).toBeCloseTo(red.current, 12)
  })
})
