import { describe, expect, it, vi } from 'vitest'
import { MAX_ADVANCE_S, Transient, hasReactive } from '../../engine/transient'
import { solve, stepNet } from '../../engine/solve'
import type { NetPart, Netlist, SolveResult } from '../../engine/types'

vi.mock('../../engine/solve', async (orig) => {
  const real = await orig<typeof import('../../engine/solve')>()
  return { ...real, stepNet: vi.fn(real.stepNet) }
})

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
  it('uneven chunks below the cap match one big advance', () => {
    const a = new Transient(rc)
    const c = new Transient(rc)
    let seed = 7
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    let ra!: SolveResult
    let rb!: SolveResult
    for (let round = 0; round < 5; round++) {
      let left = 0.048
      while (left > 1e-12) {
        const d = Math.min(left, 0.0005 + rnd() * 0.02)
        ra = a.advance(d).result
        left -= d
      }
      rb = c.advance(0.048).result
    }
    expect(a.t).toBeCloseTo(c.t, 12)
    expect(Math.abs(vc(ra) - vc(rb))).toBeLessThan(1e-12)
  })

  it('caps a 500 ms stall at 50 ms', () => {
    const tr = new Transient(rc)
    expect(tr.advance(0.5).t).toBeCloseTo(0.048, 12) // 12 whole steps of 4 ms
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
    for (let k = 0; k < 4; k++) r = tr.advance(0.05).result
    expect(Math.abs(vc(r) - 9 * (1 - Math.exp(-tr.t / 0.1)))).toBeLessThan(0.2)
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

  it('a failing step keeps t and state, shows the failure until something changes, then recovers', () => {
    const tr = new Transient(rc)
    tr.advance(0.02)
    const t = tr.t
    const v0 = vc(tr.advance(0.0001).result)
    vi.mocked(stepNet).mockImplementationOnce((_n, _h, state) => ({ result: { ok: false, reason: 'no-converge' }, state }))
    const bad = tr.advance(0.004)
    expect(bad.result).toEqual({ ok: false, reason: 'no-converge' })
    expect(bad.t).toBe(t)
    const again = tr.advance(0.001) // no whole step: the same failure, not a fresh probe
    expect(again.result).toEqual({ ok: false, reason: 'no-converge' })
    expect(again.t).toBe(t)
    tr.setNetlist(rc) // can change the outcome: retry from the kept state
    const ok = tr.advance(0.0001).result
    expect(ok.ok).toBe(true)
    expect(Math.abs(vc(ok) - v0)).toBeLessThan(0.5) // charge kept, not reset
    expect(vc(ok)).toBeGreaterThan(1)
    const next = tr.advance(0.004)
    expect(next.t).toBeGreaterThan(t)
    expect(vc(next.result)).toBeGreaterThan(v0)
  })

  it('a failure mid-advance keeps the good steps and stops', () => {
    const tr = new Transient(rc)
    vi.mocked(stepNet).mockImplementationOnce((_n, _h, st) => ({ result: { ok: false, reason: 'singular' }, state: st }))
    const out = tr.advance(0.02)
    expect(out.result.ok).toBe(false)
    expect(out.t).toBe(0)
  })

  it('an unknown kind fails soft', () => {
    const tr = new Transient({ parts: [bat(), { id: 'X', kind: 'nope', nodes: { a: 'p', b: 'n' }, params: {} } as unknown as NetPart] })
    expect(tr.advance(0.02).result.ok).toBe(false)
    expect(tr.t).toBe(0)
  })

  it('three capped calls are 12 steps each', () => {
    const tr = new Transient(rc)
    expect([tr.advance(0.5).t, tr.advance(0.5).t, tr.advance(0.5).t].map((x) => Math.round(x * 1000))).toEqual([48, 96, 144])
  })

  it('t keeps running after the last capacitor is deleted', () => {
    const tr = new Transient(rc)
    tr.advance(0.02)
    const t = tr.t
    tr.setNetlist({ parts: [bat(), res('R', 'p', 'n', 1000)] })
    expect(tr.advance(0.02).t).toBeCloseTo(t + 0.02, 12)
  })

  it('a changed capacitance keeps the voltage', () => {
    const tr = new Transient(rc)
    const before = vc(tr.advance(0.05).result)
    tr.setNetlist({ parts: [bat(), res('R', 'p', 'x', 1000), cap('C', 'x', 'n', 470e-6)] })
    expect(Math.abs(vc(tr.advance(0.0001).result) - before)).toBeLessThan(0.3)
  })

  it('discharge of an unknown id then advance changes nothing', () => {
    const a = new Transient(rc)
    const b = new Transient(rc)
    a.advance(0.03)
    b.advance(0.03)
    a.discharge('nope')
    expect(a.advance(0.02)).toEqual(b.advance(0.02))
  })

  it('setNetlist invalidates the cached result', () => {
    const tr = new Transient(rc)
    const first = tr.advance(0.001).result
    expect(first.ok && first.parts.R).toBeTruthy()
    tr.setNetlist({ parts: [bat(), res('R2', 'p', 'n', 1000)] })
    const r = tr.advance(0.001).result
    expect(r.ok && Object.keys(r.parts).sort()).toEqual(['B', 'R2'])
  })

  it('is deterministic', () => {
    const run = () => {
      const tr = new Transient(rc)
      return [tr.advance(0.013), tr.advance(0.05), tr.advance(0.002)]
    }
    expect(run()).toEqual(run())
  })
})

describe('Transient.settled', () => {
  it('is false while charging and before a first whole step, true once nothing moves, false again after discharge or an edit', () => {
    const tr = new Transient(rc)
    expect(tr.settled).toBe(false)
    tr.advance(0.001) // no whole step yet
    expect(tr.settled).toBe(false)
    tr.advance(0.033)
    expect(tr.settled).toBe(false)
    for (let i = 0; i < 400 && !tr.settled; i++) tr.advance(0.033)
    expect(tr.settled).toBe(true)
    tr.advance(0.001) // a sub-step call keeps the verdict
    expect(tr.settled).toBe(true)
    tr.discharge('C')
    expect(tr.settled).toBe(false)
    tr.advance(0.033)
    expect(tr.settled).toBe(false)
    for (let i = 0; i < 400 && !tr.settled; i++) tr.advance(0.033)
    tr.setNetlist(rc)
    expect(tr.settled).toBe(false)
  })

  it('is never true for a failing step', () => {
    const tr = new Transient({ parts: [{ id: 'X', kind: 'nope' as never, nodes: { a: 'p', b: 'n' }, params: {} }, cap('C', 'p', 'n')] })
    tr.advance(0.033)
    expect(tr.settled).toBe(false)
  })
})
