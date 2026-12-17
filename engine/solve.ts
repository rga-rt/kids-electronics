import type { NetPart, Netlist, PartResult, SolveResult } from './types'
import { luSolve } from './lu'
import { GMIN } from './models'
import { MODELS } from './parts'
import type { NonlinearElement, Stamper } from './parts/types'
import { buildTopology, type Topology } from './topology'

// Convergence. Newton stops when no node moved more than V_TOL. A floating node between two
// blocking LEDs can never meet that absolute test: its ~1e-12 S sits next to 1000 S wires, so
// round-off moves it by millivolts, or more, every iteration. So after STRICT_ITERS iterations
// Newton also stops on SPICE's tolerances: every node within V_ABS + REL_TOL × max(|v_new|, |v_old|)
// (vntol + reltol), or every part current within I_ABS + REL_TOL × max(|i_new|, |i_old|) (abstol +
// reltol; a jittering floating node moves no current a kid could see). Healthy circuits reach V_TOL
// in about 12 iterations, so their answers stay exactly what they were.
const V_TOL = 1e-9 // volts
const V_ABS = 1e-6 // volts
const REL_TOL = 1e-3 // reltol, for voltages and currents alike
const I_ABS = 1e-9 // amps: below this a current is numerical noise (as in scripts/ngspice-ref.mjs)
const STRICT_ITERS = 20

/** SPICE's test: a and b agree within `abs` (vntol or abstol) plus reltol. False when either is NaN. */
const within = (a: number, b: number, abs: number): boolean => Math.abs(a - b) <= abs + REL_TOL * Math.max(Math.abs(a), Math.abs(b))

/** SPICE's current test (abstol + reltol) between two solutions' part currents. */
function currentsSettled(before: Float64Array, after: Float64Array): boolean {
  for (let k = 0; k < after.length; k++) {
    if (!within(after[k], before[k], I_ABS)) return false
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

/** What a time step adds to the Newton loop: the reactive parts' companion stamps, and how they report. */
interface StepHook {
  stamp(s: Stamper): void
  result(p: NetPart, v: (node: string) => number): PartResult
}

/**
 * One step of simulated time: every reactive part (the capacitor) stamps its companion model for `h` seconds from its
 * `state` (keyed by part id; a part without one starts from `init`). `warm` seeds the Newton loop with node voltages
 * from the previous step. Returns the new state, keyed the same way, for the reactive parts only.
 * `topology` is `buildTopology(net)` when the caller already has it (a clock stepping the same netlist again and again);
 * it must be that netlist's own.
 */
export function stepNet(
  net: Netlist,
  h: number,
  state: Record<string, unknown>,
  warm?: Record<string, number>,
  topology?: Topology,
): { result: SolveResult; state: Record<string, unknown> } {
  if (!Number.isFinite(h) || h <= 0) return { result: { ok: false, reason: 'no-converge' }, state }
  const now: Record<string, unknown> = {}
  for (const p of net.parts) {
    const r = MODELS[p.kind].reactive
    if (r) now[p.id] = Object.prototype.hasOwnProperty.call(state, p.id) ? state[p.id] : r.init(p)
  }
  const hook: StepHook = {
    stamp(s) {
      for (const p of net.parts) MODELS[p.kind].reactive?.stamp(p, s, h, now[p.id])
    },
    result(p, v) {
      const r = MODELS[p.kind].reactive
      return r ? r.result(p, v, h, now[p.id]) : MODELS[p.kind].result(p, v)
    },
  }
  let result: SolveResult
  try {
    result = solveInner(net, 100, hook, warm, topology)
  } catch {
    result = { ok: false, reason: 'no-converge' }
  }
  if (!result.ok) return { result, state }
  const nodes = result.nodes
  const v = (n: string): number => nodes[n] ?? 0
  const next: Record<string, unknown> = {}
  for (const p of net.parts) {
    const r = MODELS[p.kind].reactive
    if (r) next[p.id] = r.next(p, v, h, now[p.id])
  }
  return { result, state: next }
}

function solveInner(net: Netlist, maxIter: number, hook?: StepHook, warm?: Record<string, number>, topology?: Topology): SolveResult {
  const { index, size, islands } = topology ?? buildTopology(net)
  const row = (node: string): number => index.get(node) ?? -1 // -1 = reference node

  const x = new Float64Array(size)
  if (warm) {
    for (const [node, r] of index) {
      const w = warm[node]
      if (w !== undefined && Number.isFinite(w)) x[r] = w
    }
  }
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
    vccs(from, to, cp, cn, siemens) {
      const f = row(from)
      const t = row(to)
      const p = row(cp)
      const n = row(cn)
      // The current leaves `from` and enters `to`: KCL rows gain ±siemens in the control columns.
      if (f >= 0 && p >= 0) M[f * size + p] += siemens
      if (f >= 0 && n >= 0) M[f * size + n] -= siemens
      if (t >= 0 && p >= 0) M[t * size + p] -= siemens
      if (t >= 0 && n >= 0) M[t * size + n] += siemens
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
    if (!(hook && model.reactive)) model.linear?.(p, linear) // in a time step a reactive part stamps itself through the hook instead
    if (model.nonlinear) nonlinear.push(model.nonlinear(p))
  }
  hook?.stamp(linear)
  const resultOf = (p: NetPart): PartResult => (hook ? hook.result(p, volt) : MODELS[p.kind].result(p, volt))

  /** Every part's current at the latest solution, in net.parts order. */
  const partCurrents = (): Float64Array => Float64Array.from(net.parts, (p) => resultOf(p).current)

  let iterations = 0
  let converged = false
  const A = new Float64Array(size * size)
  const z = new Float64Array(size)
  const iteration = stamper(A, z)
  const scratch = { a: new Float64Array(size * size), x: new Float64Array(size), cols: new Int32Array(size) }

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
        if (!within(next[i], x[i], V_ABS)) settled = false
      }
      // The previous solution's currents, taken only late on, when SPICE's tolerances may end the loop.
      const before = iterations > STRICT_ITERS ? partCurrents() : null
      x.set(next)
      if (nonlinear.length === 0 || (!limited && (maxDv < V_TOL || (before !== null && (settled || currentsSettled(before, partCurrents())))))) {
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
    const result = resultOf(p)
    if (!Number.isFinite(result.current) || !Number.isFinite(result.voltage) || !Number.isFinite(result.power)) {
      return { ok: false, reason: 'no-converge' }
    }
    parts[p.id] = result
  }
  const nodes: Record<string, number> = {}
  for (const n of islands.keys()) nodes[n] = volt(n)
  return { ok: true, parts, iterations, nodes, islands: Object.fromEntries(islands) }
}
