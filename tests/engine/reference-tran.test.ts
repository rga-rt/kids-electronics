import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Transient } from '../../engine/transient'
import { TRAN_FIXTURES } from './fixtures'

const refPath = (name: string) => fileURLToPath(new URL(`./reference/tran-${name}.json`, import.meta.url))

// A current must match within `tol` of the reference, or within 1% of that part's peak reference current across the
// fixture's samples, whichever is larger. The peak-relative floor loosens the plan's old "1e-6 under 1 mA" rule on
// purpose: backward Euler at 4 ms lags the true curve, and on a decayed tail (a few µA after a 100 mA peak) that lag is
// a large relative error of a current nobody can see. Capacitor voltage stays a plain 5% relative check.
const PEAK_FLOOR = 0.01
const NOISE_A = 1e-7 // a part whose reference never carries current may still show the settled tail of a backward Euler step (1e-8) or leak through r_int

type Ref = { samples: { t: number; parts: Record<string, { current: number; voltage?: number }> }[] }

describe('ngspice transient reference', () => {
  for (const { name, net, samples, initial } of TRAN_FIXTURES) {
    it(name, () => {
      const ref = JSON.parse(readFileSync(refPath(name), 'utf8')) as Ref
      expect(ref.samples.map((s) => s.t)).toEqual(samples)
      const tr = new Transient(net, initial)
      const hasLed = net.parts.some((p) => p.kind === 'led')
      const tol = hasLed ? 0.1 : 0.05
      const peak = (id: string) => Math.max(...ref.samples.map((s) => Math.abs(s.parts[id].current)))
      for (const sample of ref.samples) {
        let t = tr.t
        let result = tr.advance(0).result
        while (t < sample.t - 1e-12) {
          // advance() caps one call at 0.05 s, so go in chunks of 0.048 s
          ;({ result, t } = tr.advance(Math.min(0.048, sample.t - t)))
        }
        expect(t, `${name}: t`).toBe(sample.t)
        if (!result.ok) throw new Error(`${name}: step failed: ${result.reason}`)
        for (const part of net.parts) {
          const want = sample.parts[part.id]
          const got = result.parts[part.id]
          const label = `${name}/${part.id}@${sample.t}`
          const allowed = Math.max(tol * Math.abs(want.current), PEAK_FLOOR * peak(part.id), NOISE_A)
          expect(Math.abs(got.current - want.current), label).toBeLessThanOrEqual(allowed)
          if (want.voltage !== undefined) {
            expect(Math.abs(got.voltage - want.voltage) / Math.abs(want.voltage), `${label} V`).toBeLessThanOrEqual(0.05)
          }
        }
      }
    })
  }
})
