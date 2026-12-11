import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { solve } from '../../engine/solve'
import { FIXTURES } from './fixtures'

const refPath = (name: string) => fileURLToPath(new URL(`./reference/${name}.json`, import.meta.url))

describe('ngspice reference', () => {
  for (const { name, net } of FIXTURES) {
    it(name, () => {
      const ref = JSON.parse(readFileSync(refPath(name), 'utf8')) as { parts: Record<string, { current: number }> }
      const r = solve(net)
      if (!r.ok) throw new Error('solve failed: ' + r.reason)
      for (const part of net.parts) {
        const want = ref.parts[part.id].current
        const got = r.parts[part.id].current
        if (Math.abs(want) < 1e-3) {
          expect(Math.abs(got - want), `${name}/${part.id}`).toBeLessThanOrEqual(1e-6)
        } else {
          const tol = part.kind === 'led' || part.kind === 'transistor' ? 0.1 : 0.05
          expect(Math.abs(got - want) / Math.abs(want), `${name}/${part.id}`).toBeLessThanOrEqual(tol)
        }
      }
    })
  }
})
