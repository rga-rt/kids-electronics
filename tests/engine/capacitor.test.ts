import { describe, expect, it } from 'vitest'
import { solve, stepNet } from '../../engine/solve'
import { TRANSIENT_STEP_S } from '../../engine/models'
import type { NetPart, Netlist, PartParams } from '../../engine/types'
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
})
