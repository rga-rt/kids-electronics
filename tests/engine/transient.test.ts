import { describe, expect, it } from 'vitest'
import { MAX_ADVANCE_S, Transient, hasReactive } from '../../engine/transient'
import { solve } from '../../engine/solve'
import type { NetPart, Netlist, SolveResult } from '../../engine/types'

const bat = (v = 9): NetPart => ({ id: 'B', kind: 'battery', nodes: { a: 'p', b: 'n' }, params: { voltage: v as 9 } })
const res = (id: string, a: string, b: string, ohms: number): NetPart => ({ id, kind: 'resistor', nodes: { a, b }, params: { ohms } })
const cap = (id: string, a: string, b: string, farads = 100e-6): NetPart => ({ id, kind: 'capacitor', nodes: { a, b }, params: { farads } })
const knob = (position: number): NetPart => ({ id: 'K', kind: 'knob', nodes: { a: 'p', w: 'x', b: 'n' }, params: { ohms: 1000, position } })
const rc: Netlist = { parts: [bat(), res('R', 'p', 'x', 1000), cap('C', 'x', 'n')] }
const vc = (r: SolveResult): number => (r.ok ? r.parts.C.voltage : NaN)

describe('hasReactive', () => {
  it('is true only with a capacitor', () => {
    expect(hasReactive(rc)).toBe(true)
    expect(hasReactive({ parts: [bat(), res('R', 'p', 'n', 100)] })).toBe(false)
  })
  it('never throws on hostile input', () => {
    expect(hasReactive({ parts: 'x' } as unknown as Netlist)).toBe(false)
    expect(hasReactive(null as unknown as Netlist)).toBe(false)
    expect(hasReactive({ parts: [null, { id: 'a', kind: 'nope' }, { id: 'b', kind: 'toString' }, {}] } as unknown as Netlist)).toBe(false)
  })
})

describe('Transient', () => {
  it('uneven chunks match one big advance', () => {
    const a = new Transient(rc)
    let ra!: SolveResult
    for (let round = 0; round < 4; round++) for (const ms of [3, 11, 36]) ra = a.advance(ms / 1000).result
    let big!: SolveResult
    const c = new Transient(rc)
    for (let round = 0; round < 4; round++) big = c.advance(0.05).result
    expect(Math.abs(vc(ra) - vc(big))).toBeLessThan(1e-9)
    expect(a.t).toBeCloseTo(c.t, 12)
    expect(a.t).toBeCloseTo(0.2, 12) // 200 ms in, all used: remainders carry
  })

  it('caps a 500 ms stall at 50 ms', () => {
    const tr = new Transient(rc)
    expect(tr.advance(0.5).t).toBeLessThanOrEqual(MAX_ADVANCE_S)
    expect(tr.t).toBeCloseTo(0.048, 12) // 12 whole steps of 4 ms
  })

  it.each([-1, NaN, Infinity, -Infinity])('dt %s advances nothing', (dt) => {
    const tr = new Transient(rc)
    const out = tr.advance(dt)
    expect(out.t).toBe(0)
    expect(out.result.ok).toBe(true)
  })

  it('returns a valid result before any step fits, and reuses it', () => {
    const tr = new Transient(rc)
    const first = tr.advance(0.001)
    expect(first.result.ok).toBe(true)
    expect(first.t).toBe(0)
    expect(tr.advance(0.001).t).toBe(0) // carries 2 ms, still no step
    const third = tr.advance(0.001) // 3 ms
    const fourth = tr.advance(0.001) // 4 ms: one step
    expect(third.t).toBe(0)
    expect(fourth.t).toBeCloseTo(0.004, 12)
  })

  it('charges like the RC curve', () => {
    const tr = new Transient(rc)
    let r!: SolveResult
    for (let k = 0; k < 3; k++) r = tr.advance(0.05).result // 150 ms = 1.5 tau
    expect(Math.abs(vc(r) - 9 * (1 - Math.exp(-1.5)))).toBeLessThan(0.15)
  })

  it('a knob edit keeps the charge', () => {
    const tr = new Transient({ parts: [bat(), knob(0.5), res('R', 'x', 'y', 100), cap('C', 'y', 'n')] })
    const before = tr.advance(0.05).result
    tr.setNetlist({ parts: [bat(), knob(0.8), res('R', 'x', 'y', 100), cap('C', 'y', 'n')] })
    const after = tr.advance(0.004).result
    expect(vc(after)).toBeGreaterThan(vc(before) * 0.9)
    expect(vc(after)).toBeGreaterThan(0.5)
  })

  it('starts a new capacitor empty and drops the removed ones', () => {
    const tr = new Transient(rc)
    tr.advance(0.05)
    tr.setNetlist({ parts: [bat(), res('R', 'p', 'x', 1000), cap('C2', 'x', 'n')] })
    const r = tr.advance(0.004).result
    expect(r.ok && r.parts.C2.voltage).toBeLessThan(0.5)
    tr.setNetlist(rc)
    expect(vc(tr.advance(0.004).result)).toBeLessThan(0.5) // C was dropped, so it is empty again
  })

  it('deleting the last capacitor gives the DC result', () => {
    const tr = new Transient(rc)
    tr.advance(0.05)
    const dc: Netlist = { parts: [bat(), res('R', 'p', 'x', 1000), res('R2', 'x', 'n', 1000)] }
    tr.setNetlist(dc)
    expect(hasReactive(dc)).toBe(false)
    const r = tr.advance(0.02).result
    const ref = solve(dc)
    expect(r.ok && ref.ok && Math.abs(r.parts.R.current - ref.parts.R.current)).toBeLessThan(1e-9)
  })

  it('discharge zeroes only that part; unknown id is a no-op', () => {
    const net: Netlist = { parts: [bat(), res('R1', 'p', 'x', 1000), cap('C1', 'x', 'n'), res('R2', 'p', 'y', 1000), cap('C2', 'y', 'n')] }
    const tr = new Transient(net)
    tr.advance(0.05)
    tr.discharge('nope')
    tr.discharge('C1')
    const r = tr.advance(0.0001).result // no step: reports the current state
    expect(r.ok && r.parts.C1.voltage).toBeLessThan(0.5)
    expect(r.ok && r.parts.C2.voltage).toBeGreaterThan(1)
  })

  it('initial volts start a capacitor charged; bad entries are ignored', () => {
    const tr = new Transient(rc, { C: 5, R: 3, Z: 2, bad: NaN })
    const r = tr.advance(0.004).result
    expect(vc(r)).toBeGreaterThan(4.9)
    const ign = new Transient(rc, { C: NaN })
    expect(vc(ign.advance(0.004).result)).toBeLessThan(0.5)
  })

  it('a failing step leaves t and state unchanged and does not loop', () => {
    const tr = new Transient(rc)
    tr.advance(0.02)
    const t = tr.t
    tr.setNetlist({ parts: [{ id: 'B', kind: 'battery', nodes: { a: 'p', b: 'p' }, params: { voltage: 9 } }, cap('C', 'x', 'n')] })
    const bad = tr.advance(0.05)
    if (!bad.result.ok) expect(bad.t).toBe(t)
    tr.setNetlist(rc)
    expect(tr.advance(0.004).result.ok).toBe(true)
  })

  it('is deterministic', () => {
    const run = () => {
      const tr = new Transient(rc)
      return [tr.advance(0.013), tr.advance(0.05), tr.advance(0.002)]
    }
    expect(run()).toEqual(run())
  })
})
