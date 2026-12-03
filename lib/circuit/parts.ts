// What each kind of part is on the workbench: its size, where its pins sit and the values a kid can switch
// it between. How it behaves electrically is in engine/parts (same pin names); its art is in
// components/workbench/partArt.
import { KNOB_OHMS } from '../../engine/models'
import { BATTERY_VOLTAGES, type PartParams } from '../../engine/types'
import type { PlaceableKind } from './doc'

export interface PartDef {
  size: { w: number; h: number }
  /** Pin name -> offset from the part centre at rotation 0. Key order is the order terminals render and tab in. */
  pins: Record<string, { dx: number; dy: number }>
  /** Pins that screen readers call "+" or "−"; the others are called by their name (i18n `terminal.*`). */
  poles?: Record<string, 'plus' | 'minus'>
  /** What the value button steps through: every entry sets the same one param, lowest first. */
  values?: readonly PartParams[]
}

const POLAR = { a: 'plus', b: 'minus' } as const
/** The common shape: a pin at the left and right ends. */
const INLINE: PartDef = { size: { w: 88, h: 44 }, pins: { a: { dx: -44, dy: 0 }, b: { dx: 44, dy: 0 } } }

export const PART_DEFS: Record<PlaceableKind, PartDef> = {
  // Pins at the top ('+') and bottom ('−') ends.
  battery: { size: { w: 60, h: 100 }, pins: { a: { dx: 0, dy: -50 }, b: { dx: 0, dy: 50 } }, poles: POLAR, values: BATTERY_VOLTAGES.map((voltage) => ({ voltage })) },
  resistor: { ...INLINE, values: [{ ohms: 330 }, { ohms: 1000 }] },
  led: { ...INLINE, poles: POLAR }, // a = anode, b = cathode
  lamp: INLINE,
  switch: INLINE,
  button: INLINE,
  // Square, with the ends low on the sides and the slider ('w') at the bottom.
  knob: { size: { w: 88, h: 88 }, pins: { a: { dx: -44, dy: 22 }, w: { dx: 0, dy: 44 }, b: { dx: 44, dy: 22 } }, values: [...KNOB_OHMS].sort((a, b) => a - b).map((ohms) => ({ ohms })) },
  buzzer: INLINE,
  motor: { ...INLINE, poles: POLAR }, // a = '+', the red dot
}
