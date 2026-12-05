import type { Netlist, PartResult, SolveResult } from './types'
import { luSolve } from './lu'
import { GMIN } from './models'
import { MODELS } from './parts'
import type { NonlinearElement, Stamper } from './parts/types'
import { buildTopology } from './topology'

// Convergence. Newton stops when no node moved more than V_TOL. A floating node between two
// blocking LEDs can never meet that absolute test: its ~1e-12 S sits next to 1000 S wires, so
// round-off moves it by millivolts, or more, every iteration. So after STRICT_ITERS iterations
// Newton also stops on SPICE's tolerances: every node within V_ABS + V_REL × max(|v_new|, |v_old|)
// (vntol + reltol), or every part current within I_ABS + V_REL × max(|i_new|, |i_old|) (abstol +
// reltol; a jittering floating node moves no current a kid could see). Healthy circuits reach V_TOL
// in about 12 iterations, so their answers stay exactly what they were.
const V_TOL = 1e-9 // volts
const V_ABS = 1e-6 // volts
const V_REL = 1e-3
const I_ABS = 1e-9 // amps: below this a current is numerical noise (as in scripts/ngspice-ref.mjs)
const STRICT_ITERS = 20

/** SPICE's current test (abstol + reltol) between two solutions' part currents. */
function currentsSettled(before: Float64Array, after: Float64Array): boolean {
  for (let k = 0; k < after.length; k++) {
    if (!(Math.abs(after[k] - before[k]) <= I_ABS + V_REL * Math.max(Math.abs(after[k]), Math.abs(before[k])))) return false
  }
  return true
}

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

  /** Every part's current at the latest solution, in net.parts order. */
  const partCurrents = (): Float64Array => Float64Array.from(net.parts, (p) => MODELS[p.kind].result(p, volt).current)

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
      let settled = true
      let maxDv = 0
      for (let i = 0; i < size; i++) {
        if (!Number.isFinite(next[i])) return { ok: false, reason: 'no-converge' }
        maxDv = Math.max(maxDv, Math.abs(next[i] - x[i]))
        if (Math.abs(next[i] - x[i]) > V_ABS + V_REL * Math.max(Math.abs(next[i]), Math.abs(x[i]))) settled = false
      }
      const late = iterations > STRICT_ITERS
      // Late on, the currents that changed are measured from the previous solution to this one.
      const before = late ? partCurrents() : null
      x.set(next)
      if (nonlinear.length === 0 || (!limited && (maxDv < V_TOL || (late && (settled || currentsSettled(before!, partCurrents())))))) {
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
