import type { Netlist, SolveResult } from './types'
import { derive } from './derive'

export interface PartHealth { overloadedMs: number; popped: boolean }

/** One step of health: the new record, whether anything still in the circuit is overloaded, and whether anything changed. */
export interface HealthStep { health: Record<string, PartHealth>; overloaded: boolean; changed: boolean }

export const POP_AFTER_MS = 600

// Pure: returns a new record and never mutates `prev` (entries that did not change are reused).
// Parts not in `net` are dropped, except popped ones, which stay popped.
// `overloaded` counts parts that are overloaded and did not just pop (a popped part leaves the circuit).
export function stepHealth(
  prev: Record<string, PartHealth>,
  net: Netlist,
  res: Extract<SolveResult, { ok: true }>,
  dtMs: number,
): HealthStep {
  const next: Record<string, PartHealth> = {}
  const ids = new Set(net.parts.map((p) => p.id))
  let overloaded = false

  for (const [id, h] of Object.entries(prev)) {
    if (h.popped && !ids.has(id)) next[id] = h
  }

  for (const part of net.parts) {
    const prevH = prev[part.id]
    if (prevH?.popped) {
      next[part.id] = prevH
      continue
    }
    const r = res.parts[part.id]
    const over = r !== undefined && derive(part, r).overloaded
    const overloadedMs = over ? (prevH?.overloadedMs ?? 0) + dtMs : 0
    const popped = overloadedMs >= POP_AFTER_MS
    if (over && !popped) overloaded = true
    next[part.id] = prevH && prevH.overloadedMs === overloadedMs && prevH.popped === popped ? prevH : { overloadedMs, popped }
  }

  const keys = Object.keys(next)
  const changed = keys.length !== Object.keys(prev).length || keys.some((id) => next[id] !== prev[id])
  return { health: next, overloaded, changed }
}
