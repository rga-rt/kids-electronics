import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Transient } from '../../engine/transient'
import { TRAN_FIXTURES } from './fixtures'

const refPath = (name: string) => fileURLToPath(new URL(`./reference/tran-${name}.json`, import.meta.url))

// Below this a current is compared in absolute terms (1e-6). It is 10 µA here, not the DC tests' 1 mA: a capacitor
// draining through an LED never exceeds a few hundred µA, and those are the currents this test exists to check.
const SMALL_A = 1e-5

type Ref = { samples: { t: number; parts: Record<string, { current: number; voltage?: number }> }[] }

describe('ngspice transient reference', () => {
  for (const { name, net, samples, initial } of TRAN_FIXTURES) {
    it(name, () => {
      const ref = JSON.parse(readFileSync(refPath(name), 'utf8')) as Ref
      expect(ref.samples.map((s) => s.t)).toEqual(samples)
      const tr = new Transient(net, initial)
      const hasLed = net.parts.some((p) => p.kind === 'led')
      const tol = hasLed ? 0.1 : 0.05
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
          if (Math.abs(want.current) < SMALL_A) expect(Math.abs(got.current - want.current), label).toBeLessThanOrEqual(1e-6)
          else expect(Math.abs(got.current - want.current) / Math.abs(want.current), label).toBeLessThanOrEqual(tol)
          if (want.voltage !== undefined) {
            expect(Math.abs(got.voltage - want.voltage) / Math.abs(want.voltage), `${label} V`).toBeLessThanOrEqual(0.05)
          }
        }
      }
    })
  }
})
