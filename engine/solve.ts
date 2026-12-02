import type { Netlist, PartResult, SolveResult } from './types'
import { luSolve } from './lu'
import { buildTopology } from './topology'
import {
  GMIN,
  LED_N_VT,
  batteryNorton,
  diodeEval,
  ledColor,
  ledIs,
  ledVcrit,
  linearConductance,
  pnjlim,
} from './models'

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

  // Nonlinear LED companion models, re-stamped each iteration.
  const leds = net.parts
    .filter((p) => p.kind === 'led')
    .map((p) => {
      const is = ledIs(ledColor(p))
      return { part: p, a: row(p.a), b: row(p.b), is, vcrit: ledVcrit(is), vOld: 0 }
    })

  let x: Float64Array = new Float64Array(size)
  let iterations = 0
  let converged = false
  const A = new Float64Array(size * size)
  const z = new Float64Array(size)

  while (iterations < maxIter) {
    iterations++
    A.fill(0)
    z.fill(0)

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
      if (p.kind === 'led') continue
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

    let limited = false
    for (const d of leds) {
      const vRaw = (d.a >= 0 ? x[d.a] : 0) - (d.b >= 0 ? x[d.b] : 0)
      const v = pnjlim(vRaw, d.vOld, LED_N_VT, d.vcrit)
      if (v !== vRaw) limited = true
      d.vOld = v
      const { i, g } = diodeEval(v, d.is)
      const ieq = i - g * v // diode current = g*V + ieq, a -> b
      stampG(d.a, d.b, g)
      if (d.a >= 0) z[d.a] -= ieq
      if (d.b >= 0) z[d.b] += ieq
    }

    if (size > 0) {
      const next = luSolve(A, z, size)
      if (!next) return { ok: false, reason: 'singular' }
      let maxDv = 0
      for (let i = 0; i < size; i++) {
        if (!Number.isFinite(next[i])) return { ok: false, reason: 'no-converge' }
        maxDv = Math.max(maxDv, Math.abs(next[i] - x[i]))
      }
      x = next
      if (leds.length === 0 || (!limited && maxDv < V_TOL)) {
        converged = true
        break
      }
    } else {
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
    let result: PartResult
    if (p.kind === 'battery') {
      const nb = batteryNorton(p)
      const current = nb ? (voltage - nb.v) / nb.r : 0
      result = { current, voltage, power: nb ? current * current * nb.r : 0 }
    } else if (p.kind === 'led') {
      const current = diodeEval(voltage, ledIs(ledColor(p))).i
      result = { current, voltage, power: Math.abs(voltage * current) }
    } else {
      const current = voltage * linearConductance(p)
      result = { current, voltage, power: Math.abs(voltage * current) }
    }
    if (!Number.isFinite(result.current) || !Number.isFinite(result.voltage) || !Number.isFinite(result.power)) {
      return { ok: false, reason: 'no-converge' }
    }
    parts[p.id] = result
  }
  return { ok: true, parts, iterations }
}
