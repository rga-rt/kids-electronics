import type { NetPart } from '../types'
import { LDR_BRIGHT_R, LDR_DARK_R } from '../models'
import { conductance } from './conductance'

/** How much light a light sensor gets, from dark (0) to bright (1): clamped, and bright when missing, NaN or not a number. */
export function ldrLight(p: Pick<NetPart, 'params'>): number {
  const raw = p.params.light
  return typeof raw !== 'number' || Number.isNaN(raw) ? 1 : Math.min(1, Math.max(0, raw))
}

/** The sensor's resistance: about 200 kΩ in the dark down to 300 Ω in full light, logarithmic in between. */
export const ldrOhms = (light: number): number => LDR_DARK_R * (LDR_BRIGHT_R / LDR_DARK_R) ** light

/** A resistor that gets smaller with light. */
export const ldr = conductance((p) => 1 / ldrOhms(ldrLight(p)))
