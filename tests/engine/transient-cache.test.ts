import { describe, expect, it } from 'vitest'
import { stepNet } from '../../engine/solve'
import { luSolve } from '../../engine/lu'
import { Transient } from '../../engine/transient'
import type { Netlist } from '../../engine/types'
import { bat, cap, rcNet, res, timer555 } from './fixtures'

const H = 0.002

const astable = (): Netlist => ({
  parts: [
    bat(9),
    res('R1', 'p', 'd', 1000),
    res('R2', 'd', 't', 10000),
    cap('C', 't', 'n', 100e-6),
    timer555('U', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
    res('Ro', 'o', 'l', 330),
    { id: 'D', kind: 'led', nodes: { a: 'l', b: 'n' }, params: { color: 'red' } },
  ],
})
const ledNet = (): Netlist => ({ parts: [bat(9), res('R', 'p', 'l', 330), { id: 'D', kind: 'led', nodes: { a: 'l', b: 'n' }, params: { color: 'red' } }, cap('C', 'p', 'n', 100e-6)] })

/** A Transient (which caches the topology) against the same steps through `stepNet` with none: every number the same, bit for bit. */
function sameAsUncached(net: Netlist, seconds: number): number {
  const tr = new Transient(net)
  let state: Record<string, unknown> = {}
  let warm: Record<string, number> | undefined
  let flips = 0
  let last = -1
  for (let k = 0; k < Math.round(seconds / H); k++) {
    const cached = tr.advance(H).result
    const step = stepNet(net, H, state, warm)
    expect(JSON.stringify(cached), `step ${k}`).toBe(JSON.stringify(step.result))
    state = step.state
    if (step.result.ok) {
      warm = step.result.nodes
      const out = step.result.parts.U?.out
      if (out !== undefined && last !== -1 && out !== last) flips++
      if (out !== undefined) last = out as number
    }
  }
  return flips
}

describe('the cached topology', () => {
  it('gives bit-identical steps on a capacitor circuit', () => { sameAsUncached(rcNet(1000), 1) })
  it('gives bit-identical steps on an LED (nonlinear) circuit', () => { sameAsUncached(ledNet(), 1) })
  it('gives bit-identical steps on a 555 astable, whose chip stamps change with its latch', () => {
    expect(sameAsUncached(astable(), 5)).toBeGreaterThanOrEqual(5) // the latch really flipped, several times
  })

  it('keeps the astable period (0.69 (R1 + 2 R2) C) with the cache', () => {
    const tr = new Transient(astable())
    const rises: number[] = []
    let prev = 0
    for (let k = 1; k <= 5000; k++) {
      const r = tr.advance(H).result
      const out = r.ok ? (r.parts.U.out as number) : NaN
      if (out === 1 && prev === 0) rises.push(k * H)
      prev = out
    }
    const period = rises[rises.length - 1] - rises[rises.length - 2]
    const want = Math.LN2 * (1000 + 2 * 10000) * 100e-6
    expect(Math.abs(period - want)).toBeLessThan(0.03 * want)
  })

  it('is dropped with setNetlist: a different circuit is solved on its own topology', () => {
    const tr = new Transient(rcNet(1000))
    tr.advance(0.05)
    const other: Netlist = { parts: [bat(9), res('R', 'p', 'a', 330), res('R2', 'a', 'n', 330), cap('C', 'a', 'n')] }
    tr.setNetlist(other)
    const got = tr.advance(0.05).result
    expect(got.ok && Object.keys(got.nodes).sort()).toEqual(['a', 'n', 'p'])
    expect(got.ok && Math.abs(got.nodes.a - 4.5)).toBeLessThan(1) // the divider's middle, not the old circuit's node
  })
})

describe('luSolve skipping zeros', () => {
  it('equals plain dense elimination bit for bit on a sparse system', () => {
    const n = 40
    const A = new Float64Array(n * n)
    for (let i = 0; i < n; i++) {
      A[i * n + i] = 3 + (i % 5)
      if (i) { A[i * n + i - 1] = -1.25; A[(i - 1) * n + i] = -0.75 }
      A[i * n + ((i * 7) % n)] += 0.5
    }
    const b = Float64Array.from({ length: n }, (_, i) => Math.sin(i + 1))
    const got = luSolve(A, b, n)!
    // The textbook version, every column visited.
    const a = A.slice()
    const x = b.slice()
    for (let k = 0; k < n; k++) {
      let p = k
      for (let r = k + 1; r < n; r++) if (Math.abs(a[r * n + k]) > Math.abs(a[p * n + k])) p = r
      if (p !== k) { for (let c = 0; c < n; c++) { const t = a[k * n + c]; a[k * n + c] = a[p * n + c]; a[p * n + c] = t } const t = x[k]; x[k] = x[p]; x[p] = t }
      for (let r = k + 1; r < n; r++) {
        const f = a[r * n + k] / a[k * n + k]
        if (f === 0) continue
        a[r * n + k] = 0
        for (let c = k + 1; c < n; c++) a[r * n + c] -= f * a[k * n + c]
        x[r] -= f * x[k]
      }
    }
    for (let r = n - 1; r >= 0; r--) { let s = x[r]; for (let c = r + 1; c < n; c++) s -= a[r * n + c] * x[c]; x[r] = s / a[r * n + r] }
    expect(Array.from(got)).toEqual(Array.from(x))
  })
})
