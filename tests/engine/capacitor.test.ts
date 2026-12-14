import { describe, expect, it } from 'vitest'
import { solve, stepNet } from '../../engine/solve'
import { CAP_ESR, TRANSIENT_STEP_S } from '../../engine/models'
import type { NetPart, Netlist, PartParams } from '../../engine/types'
import { MODELS } from '../../engine/parts'
import { FIXTURES } from './fixtures'

const H = TRANSIENT_STEP_S
const bat = (): NetPart => ({ id: 'B', kind: 'battery', nodes: { a: 'p', b: 'n' }, params: { voltage: 9 } })
const res = (id: string, a: string, b: string, ohms: number): NetPart => ({ id, kind: 'resistor', nodes: { a, b }, params: { ohms } })
const wire = (id: string, a: string, b: string): NetPart => ({ id, kind: 'wire', nodes: { a, b }, params: {} })
const cap = (id: string, a: string, b: string, params: PartParams = { farads: 100e-6 }): NetPart => ({ id, kind: 'capacitor', nodes: { a, b }, params })

/** Steps a netlist `n` times from empty. */
function run(net: Netlist, n: number) {
  let state: Record<string, unknown> = {}
  let last
  for (let k = 0; k < n; k++) {
    last = stepNet(net, H, state)
    if (!last.result.ok) throw new Error(last.result.reason)
    state = last.state
  }
  return last!
}

describe('capacitor', () => {
  const rc: Netlist = { parts: [bat(), res('R', 'p', 'x', 1000), cap('C', 'x', 'n')] }

  it('charges along 9·(1 − e^(−t/RC))', () => {
    let state: Record<string, unknown> = {}
    const at: Record<number, number> = {}
    for (let k = 1; k <= 125; k++) {
      const step = stepNet(rc, H, state)
      if (!step.result.ok) throw new Error('step failed')
      state = step.state
      if (k === 25 || k === 125) at[k] = step.result.parts.C.voltage
    }
    expect(Math.abs(at[25] - 9 * (1 - Math.exp(-1)))).toBeLessThan(0.03 * 9 * (1 - Math.exp(-1)))
    expect(Math.abs(at[125] - 9 * (1 - Math.exp(-5)))).toBeLessThan(0.01 * 9)
  })

  it('keys its state by part id and reports a charge between 0 and 1', () => {
    const { result, state } = run(rc, 10)
    expect(Object.keys(state)).toEqual(['C'])
    expect(result.ok && result.parts.C.charge).toBeGreaterThan(0)
    expect(result.ok && result.parts.C.charge).toBeLessThanOrEqual(1)
  })

  it('straight across a battery: a finite first step, at most 9 / 2.05 A', () => {
    const net: Netlist = { parts: [bat(), cap('C', 'p', 'n')] }
    const { result } = run(net, 1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const i = result.parts.C.current
    expect(Number.isFinite(i)).toBe(true)
    expect(i).toBeGreaterThan(0)
    expect(i).toBeLessThanOrEqual(9 / 2.05 + 1e-9)
  })

  it.each([0, -1, NaN, Infinity, 'x'])('farads %s acts as an open', (farads) => {
    const net: Netlist = { parts: [bat(), res('R', 'p', 'x', 1000), cap('C', 'x', 'n', { farads: farads as number })] }
    const { result } = run(net, 3)
    expect(result.ok && result.parts.C.current).toBe(0)
  })

  it('a capacitor with no farads is an open', () => {
    const { result } = run({ parts: [bat(), res('R', 'p', 'x', 1000), cap('C', 'x', 'n', {})] }, 2)
    expect(result.ok && result.parts.C.current).toBe(0)
  })

  it('two capacitors in series, a capacitor behind a capacitor, and a capacitor in a wire loop stay finite', () => {
    const nets: Netlist[] = [
      { parts: [bat(), cap('C1', 'p', 'm'), cap('C2', 'm', 'n')] },
      { parts: [bat(), cap('C1', 'p', 'm'), cap('C2', 'm', 'q')] },
      { parts: [cap('C', 'a', 'b'), wire('W', 'a', 'b')] },
      { parts: [cap('C', 'a', 'b')] },
    ]
    for (const net of nets) {
      const { result } = run(net, 50)
      expect(result.ok).toBe(true)
      if (!result.ok) continue
      for (const r of Object.values(result.parts)) {
        expect(Number.isFinite(r.current) && Number.isFinite(r.voltage) && Number.isFinite(r.power)).toBe(true)
      }
      for (const v of Object.values(result.nodes)) expect(Number.isFinite(v)).toBe(true)
    }
  })

  it('solve() ignores time: a capacitor is an open and DC circuits are unchanged', () => {
    const r = solve(rc)
    expect(r.ok && r.parts.C.current).toBe(0)
    for (const f of FIXTURES.slice(0, 3)) {
      expect(stepNet(f.net, H, {}).result).toEqual(solve(f.net))
    }
  })

  it.each([0, -1, -0.004, NaN, Infinity])('a step of h = %s fails without touching the state', (h) => {
    const state = { C: 3 }
    const out = stepNet(rc, h, state)
    expect(out.result).toEqual({ ok: false, reason: 'no-converge' })
    expect(out.state).toBe(state)
  })

  it('straight across a battery the first step is exactly 9 / (2 + ESR + h/C), and v − vc = i·ESR', () => {
    const net: Netlist = { parts: [bat(), cap('C', 'p', 'n')] }
    const { result, state } = run(net, 1)
    if (!result.ok) throw new Error('failed')
    const geq = 1 / (CAP_ESR + H / 100e-6)
    const expected = (geq * 4.5) / (0.5 + geq) // Norton 9 V / 2 Ω, then i = geq·v
    const i = result.parts.C.current
    expect(Math.abs(i - expected)).toBeLessThan(1e-6 * expected)
    expect(Math.abs(result.parts.C.voltage - (state.C as number) - i * CAP_ESR)).toBeLessThan(1e-9)
  })

  // Backward Euler's global error on an RC charge at t = RC is about (h / 2RC)·e^−1·V; the bound below is
  // twice that rounded up, plus 0.01 V for the battery's 2 Ω and the ESR (0.2% longer time constant).
  it.each([0.001, 0.0125])('charges to the analytic value at t = RC with h = %s', (h) => {
    let state: Record<string, unknown> = {}
    let v = 0
    const n = Math.round(0.1 / h)
    for (let k = 0; k < n; k++) {
      const step = stepNet(rc, h, state)
      if (!step.result.ok) throw new Error('failed')
      state = step.state
      v = step.result.parts.C.voltage
    }
    expect(Math.abs(v - 9 * (1 - Math.exp(-1)))).toBeLessThan(9 * (h / 0.1) * 0.5 + 0.01)
  })

  it('uses the step it is given: different h, different first-step current', () => {
    const first = (h: number) => {
      const r = stepNet(rc, h, {}).result
      return r.ok ? r.parts.C.current : NaN
    }
    expect(first(0.001)).not.toBeCloseTo(first(0.008), 4)
  })

  it('discharges through 1 kΩ from 9 V: e^−1 at t = RC, negative current, never below 0 V', () => {
    const net: Netlist = { parts: [cap('C', 'a', 'n'), res('R', 'a', 'n', 1000)] }
    let state: Record<string, unknown> = { C: 9 }
    let v = 9
    for (let k = 0; k < 25; k++) {
      const step = stepNet(net, H, state)
      if (!step.result.ok) throw new Error('failed')
      state = step.state
      v = step.result.parts.C.voltage
      expect(step.result.parts.C.current).toBeLessThan(0)
      expect(v).toBeGreaterThanOrEqual(0)
    }
    expect(Math.abs(v - 9 * Math.exp(-1))).toBeLessThan(9 * (H / 0.1) * 0.5 + 0.01)
  })

  it('charge is 0 when reversed, 1 above the 16 V rating and linear between', () => {
    const p = cap('C', 'a', 'n')
    const charge = (vc: number) => MODELS.capacitor.reactive!.result(p, (n: string) => (n === 'a' ? vc : 0), H, vc).charge
    expect(charge(-3)).toBe(0)
    expect(charge(20)).toBe(1)
    expect(charge(8)).toBeCloseTo(0.5, 9)
    expect(charge(4)).toBeCloseTo(0.25, 9)
  })

  it('never overshoots the source over 150 steps', () => {
    let state: Record<string, unknown> = {}
    for (let k = 0; k < 150; k++) {
      const step = stepNet(rc, H, state)
      if (!step.result.ok) throw new Error('failed')
      state = step.state
      expect(state.C as number).toBeLessThanOrEqual(9)
      expect(state.C as number).toBeGreaterThanOrEqual(0)
    }
  })

  it.each([NaN, Infinity, 'x', undefined, null])('a bad stored state (%s) counts as an empty capacitor', (bad) => {
    const a = stepNet(rc, H, { C: bad })
    const b = stepNet(rc, H, {})
    expect(a.result).toEqual(b.result)
    expect(a.state).toEqual(b.state)
  })
})
