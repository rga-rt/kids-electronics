import type { NetPart, PartResult, SolveResult } from './types'
import { LAMP_NOMINAL_W, LED_NOMINAL_A } from './models'

export interface PartVisual { lit: number; overloaded: boolean; hot: boolean } // lit 0..1

export const RATINGS = { ledMaxA: 0.030, lampMaxW: 1.8, resistorMaxW: 0.25, knobMaxW: 2, batteryHotA: 2 }

/** Below these a light shows nothing at all. */
const LIT_MIN_A = 0.0005 // LED current
const LIT_MIN_W = 0.02 // lamp power
/** The brightness (0..1) from which a light counts as "lit" for goals, cheers and flashes. */
export const LIT_MIN = 0.05
/** The part kinds that light up. */
export const LIGHT_KINDS = ['lamp', 'led'] as const
export type LightKind = (typeof LIGHT_KINDS)[number]
const isLightKind = (k: string): k is LightKind => (LIGHT_KINDS as readonly string[]).includes(k)

// Moving current dots: still below DOT_MIN_A; speed (canvas units/s) ramps up to DOT_FULL_A.
const DOT_MIN_A = 1e-4
const DOT_FULL_A = 0.05
const DOT_BASE_SPEED = 40
const DOT_EXTRA_SPEED = 400

export const UNLIT: Readonly<PartVisual> = Object.freeze({ lit: 0, overloaded: false, hot: false })

export function derive(part: NetPart, r: PartResult): PartVisual {
  const absI = Math.abs(r.current)
  switch (part.kind) {
    case 'led': {
      // A reverse-biased LED (negative current) is never lit or overloaded.
      if (r.current < 0) return { ...UNLIT }
      return {
        lit: r.current >= LIT_MIN_A ? Math.min(1, r.current / LED_NOMINAL_A) : 0,
        overloaded: r.current > RATINGS.ledMaxA,
        hot: false,
      }
    }
    case 'lamp':
      return {
        lit: r.power >= LIT_MIN_W ? Math.min(1, r.power / LAMP_NOMINAL_W) : 0,
        overloaded: r.power > RATINGS.lampMaxW,
        hot: false,
      }
    case 'resistor':
      return { lit: 0, overloaded: r.power > RATINGS.resistorMaxW, hot: false }
    case 'knob':
      // Each section heats up on its own: near an end, a short one can burn while the total looks fine.
      return { lit: 0, overloaded: r.sections?.some((w) => w > RATINGS.knobMaxW) ?? false, hot: false }
    case 'battery':
      return { lit: 0, overloaded: false, hot: absI > RATINGS.batteryHotA }
    default:
      return { ...UNLIT }
  }
}

/** Does this light glow (brightness LIT_MIN or more) in a solved circuit? False for non-lights and unsolved parts. */
export function isLit(part: NetPart, result: Extract<SolveResult, { ok: true }>): boolean {
  const r = result.parts[part.id]
  return isLightKind(part.kind) && r !== undefined && derive(part, r).lit >= LIT_MIN
}

export function dotSpeed(currentA: number): number {
  const absI = Math.abs(currentA)
  return absI < DOT_MIN_A ? 0 : DOT_BASE_SPEED + DOT_EXTRA_SPEED * Math.min(1, absI / DOT_FULL_A)
}
