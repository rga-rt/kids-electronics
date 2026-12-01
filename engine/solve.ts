import type { Netlist, PartResult, SolveResult } from './types'
import { luSolve } from './lu'
import { buildTopology } from './topology'
import { GMIN, batteryNorton, linearConductance } from './models'

export function solve(net: Netlist, opts: { maxIter?: number } = {}): SolveResult {
  const maxIter = opts.maxIter ?? 100
  const { index, size } = buildTopology(net)
  const row = (node: string): number => index.get(node) ?? -1 // -1 = reference node

  // Nonlinear companion models (Task 5 LED) register here; they are re-stamped each iteration.
  const nonlinearCount = 0

  let x = new Float64Array(size)
  let iterations = 0
  let converged = false

  while (iterations < maxIter) {
    iterations++
    const A = new Float64Array(size * size)
    const z = new Float64Array(size)

    const stampG = (a: number, b: number, g: number) => {
      if (a >= 0) A[a * size + a] += g
      if (b >= 0) A[b * size + b] += g
      if (a >= 0 && b >= 0) {
        A[a * size + b] -= g
        A[b * size + a] -= g
      }
    }
    for (let i = 0; i < size; i++) A[i * size + i] += GMIN

    for (const p of net.parts) {
      const a = row(p.a)
      const b = row(p.b)
      if (p.kind === 'battery') {
        const nb = batteryNorton(p)
        if (!nb) continue
        stampG(a, b, 1 / nb.r)
        const i0 = nb.v / nb.r // flows b -> a
        if (a >= 0) z[a] += i0
        if (b >= 0) z[b] -= i0
        continue
      }
      const g = linearConductance(p)
      if (g > 0) stampG(a, b, g)
    }

    if (size > 0) {
      const next = luSolve(A, z, size)
      if (!next) return { ok: false, reason: 'singular' }
      x = next
    }
    if (nonlinearCount === 0) {
      converged = true
      break
    }
  }
  if (!converged) return { ok: false, reason: 'no-converge' }

  const volt = (node: string): number => {
    const r = row(node)
    return r >= 0 ? x[r] : 0
  }

  const parts: Record<string, PartResult> = {}
  for (const p of net.parts) {
    const voltage = volt(p.a) - volt(p.b)
    if (p.kind === 'battery') {
      const nb = batteryNorton(p)
      const current = nb ? (voltage - nb.v) / nb.r : 0
      parts[p.id] = { current, voltage, power: nb ? current * current * nb.r : 0 }
      continue
    }
    const current = voltage * linearConductance(p)
    parts[p.id] = { current, voltage, power: Math.abs(voltage * current) }
  }
  return { ok: true, parts, iterations }
}
