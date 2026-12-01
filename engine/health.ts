import type { Netlist, SolveResult } from './types'
import { derive } from './derive'

export interface PartHealth { overloadedMs: number; popped: boolean }

export const POP_AFTER_MS = 600

// Pure: returns a new record and never mutates `prev`.
// Parts not in `net` are dropped, except popped ones, which stay popped.
export function stepHealth(
  prev: Record<string, PartHealth>,
  net: Netlist,
  res: Extract<SolveResult, { ok: true }>,
  dtMs: number,
): Record<string, PartHealth> {
  const next: Record<string, PartHealth> = {}

  for (const [id, h] of Object.entries(prev)) {
    if (h.popped && !net.parts.some((p) => p.id === id)) next[id] = { popped: true, overloadedMs: h.overloadedMs }
  }

  for (const part of net.parts) {
    const prevH = prev[part.id] ?? { overloadedMs: 0, popped: false }
    if (prevH.popped) {
      next[part.id] = { overloadedMs: prevH.overloadedMs, popped: true }
      continue
    }
    const r = res.parts[part.id]
    const overloaded = r !== undefined && derive(part, r).overloaded
    const overloadedMs = overloaded ? prevH.overloadedMs + dtMs : 0
    next[part.id] = { overloadedMs, popped: overloadedMs >= POP_AFTER_MS }
  }

  return next
}
