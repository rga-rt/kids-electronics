import type { Netlist, PartResult, SolveResult } from './types'
import { luSolve } from './lu'
import { GMIN } from './models'
import { MODELS } from './parts'
import type { NonlinearElement, Stamper } from './parts/types'
import { buildTopology } from './topology'

const V_TOL = 1e-9 // volts: max node-voltage change at convergence

export function solve(net: Netlist, opts: { maxIter?: number } = {}): SolveResult {
  try {
    return solveInner(net, opts.maxIter ?? 100)
  } catch {
    return { ok: false, reason: 'no-converge' }
  }
}

function solveInner(net: Netlist, maxIter: number): SolveResult {
  const { index, size } = buildTopology(net)
  const row = (node: string): number => index.get(node) ?? -1 // -1 = reference node

  const x = new Float64Array(size)
  /** Node voltage in the latest solution. */
  const volt = (node: string): number => {
    const r = row(node)
    return r >= 0 ? x[r] : 0
  }

  /** Stamps into the matrix M and right-hand side rhs. */
  const stamper = (M: Float64Array, rhs: Float64Array): Stamper => ({
    g(na, nb, siemens) {
      const a = row(na)
      const b = row(nb)
      if (a >= 0) M[a * size + a] += siemens
      if (b >= 0) M[b * size + b] += siemens
      if (a >= 0 && b >= 0) {
        M[a * size + b] -= siemens
        M[b * size + a] -= siemens
      }
    },
    i(from, to, amps) {
      const a = row(from)
      const b = row(to)
      if (b >= 0) rhs[b] += amps
      if (a >= 0) rhs[a] -= amps
    },
  })

  // The linear part of the system (GMIN, batteries, resistors, lamps, wires, closed switches) is the
  // same every iteration: stamp it once into A0/z0, then start each iteration from a copy of it.
  const A0 = new Float64Array(size * size)
  const z0 = new Float64Array(size)
  for (let i = 0; i < size; i++) A0[i * size + i] += GMIN
  const linear = stamper(A0, z0)
  const nonlinear: NonlinearElement[] = [] // re-stamped each iteration
  for (const p of net.parts) {
    const model = MODELS[p.kind]
    model.linear?.(p, linear)
    if (model.nonlinear) nonlinear.push(model.nonlinear(p))
  }

  let iterations = 0
  let converged = false
  const A = new Float64Array(size * size)
  const z = new Float64Array(size)
  const iteration = stamper(A, z)
  const scratch = { a: new Float64Array(size * size), x: new Float64Array(size) }

  while (iterations < maxIter) {
    iterations++
    A.set(A0)
    z.set(z0)

    let limited = false
    for (const e of nonlinear) if (e.stamp(volt, iteration)) limited = true

    if (size > 0) {
      const next = luSolve(A, z, size, scratch)
      if (!next) return { ok: false, reason: 'singular' }
      let maxDv = 0
      for (let i = 0; i < size; i++) {
        if (!Number.isFinite(next[i])) return { ok: false, reason: 'no-converge' }
        maxDv = Math.max(maxDv, Math.abs(next[i] - x[i]))
      }
      x.set(next)
      if (nonlinear.length === 0 || (!limited && maxDv < V_TOL)) {
        converged = true
        break
      }
    } else {
      converged = true
      break
    }
  }
  if (!converged) return { ok: false, reason: 'no-converge' }

  const parts: Record<string, PartResult> = {}
  for (const p of net.parts) {
    const result = MODELS[p.kind].result(p, volt)
    if (!Number.isFinite(result.current) || !Number.isFinite(result.voltage) || !Number.isFinite(result.power)) {
      return { ok: false, reason: 'no-converge' }
    }
    parts[p.id] = result
  }
  return { ok: true, parts, iterations }
}
