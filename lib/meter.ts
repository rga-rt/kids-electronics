// The virtual multimeter's pure side: what a pair of probes or a tapped wire reads in a solved circuit.
import type { SolveResult } from '../engine/types'
import type { TerminalId } from './circuit/doc'

export type Reading = { quantity: 'volts' | 'amps'; value: number }

const DASH = '—'

/** V(red) − V(black), or null when the circuit is unsolved, a terminal is unknown, or they sit in separate circuits. */
export function voltsBetween(res: SolveResult | null | undefined, red: TerminalId, black: TerminalId): number | null {
  if (!res?.ok) return null
  const a = res.nodes[red], b = res.nodes[black]
  if (a === undefined || b === undefined || res.islands[red] !== res.islands[black]) return null
  return a - b
}

/** The current through a wire, from its `from` end to its `to` end, or null when unsolved or the wire is not in the circuit. */
export function wireAmps(res: SolveResult | null | undefined, wireId: string): number | null {
  if (!res?.ok) return null
  return res.parts[wireId]?.current ?? null
}

// Building a formatter is slow and a reading is formatted on every change, so each one is kept.
const formats = new Map<string, Intl.NumberFormat>()
function fixed(locale: string, digits: number): Intl.NumberFormat {
  const key = `${locale} ${digits}`
  let f = formats.get(key)
  if (!f) {
    f = new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    formats.set(key, f)
  }
  return f
}

/** "4.5 V" (one decimal) or "273 mA" (whole, one decimal under 10 mA), in the locale's number format; "—" for null. */
export function formatReading(r: Reading | null, locale: string): string {
  if (!r) return DASH
  if (r.quantity === 'volts') return `${fixed(locale, 1).format(Math.round(r.value * 10) / 10 + 0)} V`
  const ma = r.value * 1000
  const digits = Math.abs(ma) < 10 ? 1 : 0
  const f = 10 ** digits
  return `${fixed(locale, digits).format(Math.round(ma * f) / f + 0)} mA`
}
