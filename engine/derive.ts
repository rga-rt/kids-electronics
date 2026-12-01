import type { NetPart, PartResult } from './types'

export interface PartVisual { lit: number; overloaded: boolean; hot: boolean } // lit 0..1

export const RATINGS = { ledMaxA: 0.030, lampMaxW: 1.8, resistorMaxW: 0.25, batteryHotA: 2 }

const UNLIT: PartVisual = { lit: 0, overloaded: false, hot: false }

export function derive(part: NetPart, r: PartResult): PartVisual {
  const absI = Math.abs(r.current)
  switch (part.kind) {
    case 'led': {
      // A reverse-biased LED (negative current) is never lit or overloaded.
      if (r.current < 0) return { ...UNLIT }
      return {
        lit: r.current >= 0.0005 ? Math.min(1, r.current / 0.020) : 0,
        overloaded: r.current > RATINGS.ledMaxA,
        hot: false,
      }
    }
    case 'lamp':
      return {
        lit: r.power >= 0.02 ? Math.min(1, r.power / 0.9) : 0,
        overloaded: r.power > RATINGS.lampMaxW,
        hot: false,
      }
    case 'resistor':
      return { lit: 0, overloaded: r.power > RATINGS.resistorMaxW, hot: false }
    case 'battery':
      return { lit: 0, overloaded: false, hot: absI > RATINGS.batteryHotA }
    default:
      return { ...UNLIT }
  }
}

export function dotSpeed(currentA: number): number {
  const absI = Math.abs(currentA)
  return absI < 1e-4 ? 0 : 40 + 400 * Math.min(1, absI / 0.05)
}
