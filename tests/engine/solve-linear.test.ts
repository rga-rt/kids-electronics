import { describe, it, expect } from 'vitest'
import { solve } from '../../engine/solve'
import type { NetPart, SolveResult } from '../../engine/types'

const bat = (id: string, a: string, b: string, voltage: 1.5 | 3 | 9 = 3): NetPart => ({ id, kind: 'battery', nodes: { a, b }, params: { voltage } })
const wire = (id: string, a: string, b: string): NetPart => ({ id, kind: 'wire', nodes: { a, b }, params: {} })
const lamp = (id: string, a: string, b: string): NetPart => ({ id, kind: 'lamp', nodes: { a, b }, params: {} })
const sw = (id: string, a: string, b: string, closed: boolean): NetPart => ({ id, kind: 'switch', nodes: { a, b }, params: { closed } })

function ok(r: SolveResult) {
  if (!r.ok) throw new Error('solve failed: ' + r.reason)
  return r.parts
}

describe('linear solve', () => {
  it('3V battery lights a 10 ohm lamp', () => {
    const p = ok(solve({ parts: [bat('B', 'p', 'n'), lamp('L', 'x', 'y'), wire('w1', 'p', 'x'), wire('w2', 'y', 'n')] }))
    expect(p.L.current).toBeCloseTo(3 / 11.002, 4)
    expect(p.B.current).toBeCloseTo(-3 / 11.002, 4)
    expect(p.B.power).toBeCloseTo((3 / 11.002) ** 2 * 1, 5)
    expect(p.L.power).toBeCloseTo(p.L.current ** 2 * 10, 4)
  })

  it('two lamps in series share the current', () => {
    const p = ok(solve({ parts: [bat('B', 'p', 'n'), lamp('L1', 'p', 'm'), lamp('L2', 'm', 'n')] }))
    expect(p.L1.current).toBeCloseTo(3 / 21, 3)
    expect(p.L2.current).toBeCloseTo(p.L1.current, 6)
  })

  it('open switch stops current', () => {
    const p = ok(solve({ parts: [bat('B', 'p', 'n'), sw('S', 'p', 'x', false), lamp('L', 'x', 'n')] }))
    expect(Math.abs(p.L.current)).toBeLessThan(1e-9)
    expect(Math.abs(p.S.current)).toBeLessThan(1e-9)
    expect(p.S).toBeDefined()
  })

  it('closed switch passes current', () => {
    const p = ok(solve({ parts: [bat('B', 'p', 'n'), sw('S', 'p', 'x', true), lamp('L', 'x', 'n')] }))
    expect(p.L.current).toBeCloseTo(0.2726, 3)
  })

  it('button conducts only when pressed', () => {
    const btn = (closed?: boolean): NetPart => ({ id: 'K', kind: 'button', nodes: { a: 'p', b: 'x' }, params: closed === undefined ? {} : { closed } })
    const on = ok(solve({ parts: [bat('B', 'p', 'n'), btn(true), lamp('L', 'x', 'n')] }))
    const off = ok(solve({ parts: [bat('B', 'p', 'n'), btn(), lamp('L', 'x', 'n')] }))
    expect(on.L.current).toBeCloseTo(0.2726, 3)
    expect(Math.abs(off.L.current)).toBeLessThan(1e-9)
  })

  it('missing wire: no current, no error', () => {
    const p = ok(solve({ parts: [bat('B', 'p', 'n'), lamp('L', 'x', 'y'), wire('w1', 'p', 'x')] }))
    expect(Math.abs(p.L.current)).toBeLessThan(1e-9)
  })

  it('battery shorted by a wire gives finite current', () => {
    const p = ok(solve({ parts: [bat('B', 'p', 'n', 9), wire('w', 'p', 'n')] }))
    expect(p.w.current).toBeCloseTo(9 / 2.001, 3)
    expect(Number.isFinite(p.B.current)).toBe(true)
    expect(p.B.current).toBeLessThan(0)
    expect(Math.abs(p.B.current)).toBeCloseTo(4.4978, 3)
    expect(p.B.power).toBeCloseTo(p.B.current ** 2 * 2, 3)
    expect(p.B.power).toBeGreaterThan(9)
  })

  it('invalid resistor is treated as open', () => {
    const r = (ohms?: number): NetPart => ({ id: 'R', kind: 'resistor', nodes: { a: 'p', b: 'n' }, params: { ohms } })
    for (const o of [undefined, 0, -5]) {
      const p = ok(solve({ parts: [bat('B', 'p', 'n'), r(o)] }))
      expect(p.R.current).toBe(0)
    }
    const p = ok(solve({ parts: [bat('B', 'p', 'n'), r(100)] }))
    expect(p.R.current).toBeCloseTo(3 / 101, 4)
  })

  it('empty netlist is ok with no parts', () => {
    const r = solve({ parts: [] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(Object.keys(r.parts)).toHaveLength(0)
  })

  it('solves 50 parts under 4 ms', () => {
    const parts: NetPart[] = [bat('B', 'n0', 'g', 9)]
    for (let i = 0; i < 24; i++) {
      parts.push({ id: `s${i}`, kind: 'resistor', nodes: { a: `n${i}`, b: `n${i + 1}` }, params: { ohms: 100 } })
      parts.push({ id: `h${i}`, kind: 'resistor', nodes: { a: `n${i + 1}`, b: 'g' }, params: { ohms: 220 } })
    }
    parts.push({ id: 'last', kind: 'resistor', nodes: { a: 'n24', b: 'g' }, params: { ohms: 330 } })
    expect(parts).toHaveLength(50)
    for (let i = 0; i < 10; i++) solve({ parts })
    const times: number[] = []
    for (let i = 0; i < 20; i++) {
      const t = performance.now()
      solve({ parts })
      times.push(performance.now() - t)
    }
    times.sort((a, b) => a - b)
    const median = (times[9] + times[10]) / 2
    expect(median).toBeLessThan(4)
  })
})
