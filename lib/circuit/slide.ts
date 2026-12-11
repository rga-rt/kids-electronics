// What a part's slider moves: a knob's position or a light sensor's light, both from 0 to 1 (PartDef.slide).
import { knobPosition } from '../../engine/parts/potentiometer'
import { ldrLight } from '../../engine/parts/ldr'
import type { PartParams } from '../../engine/types'

export type SlideKey = 'position' | 'light'
/** What one arrow press moves a slider, and what each tick sound marks. */
export const SLIDE_STEP = 0.05
/** The slider's value on a part that has one, with the default of a missing value. */
export const SLIDE_READ: Record<SlideKey, (p: { params: PartParams }) => number> = { position: knobPosition, light: ldrLight }
/** Which 0.05 step a value is in (the nudge keeps 0.15 / 0.05 from landing just under 3). */
export const slideStep = (value: number): number => Math.floor(value / SLIDE_STEP + 1e-6)

// The light sensor's little track under the sensor, in the part's own (unrotated) frame.
export const TRACK_HALF = 22
export const TRACK_Y = 30
/** The light a pointer at canvas point `at` asks for on a sensor centred at `centre`, turned by `rotation`. */
export function trackLight(centre: { x: number; y: number }, rotation: number, at: { x: number; y: number }): number {
  const a = (rotation * Math.PI) / 180
  const dx = at.x - centre.x
  const dy = at.y - centre.y
  const local = dx * Math.cos(a) + dy * Math.sin(a)
  return (local + TRACK_HALF) / (2 * TRACK_HALF)
}
