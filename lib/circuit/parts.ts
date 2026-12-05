// What each kind of part is on the workbench: its size, where its pins sit and the values a kid can switch
// it between. How it behaves electrically is in engine/parts (same pin names); its art is in
// components/workbench/partArt.
import { KNOB_OHMS } from '../../engine/models'
import { BATTERY_VOLTAGES } from '../../engine/types'
import type { PlaceableKind } from './doc'

export interface PartDef {
  size: { w: number; h: number }
  /** Pin name -> offset from the part centre at rotation 0. Key order is the order terminals render and tab in. */
  pins: Record<string, { dx: number; dy: number }>
  /** Pins that screen readers call "+" or "−"; the others are called by their name (i18n `terminal.*`). */
  poles?: Record<string, 'plus' | 'minus'>
  /** Pins with a name of their own (i18n `terminal.*`), for pin letters that already mean something else. */
  names?: Record<string, string>
  /** The one param the value button steps through, and its choices, lowest first. */
  value?: { key: 'voltage' | 'ohms'; options: readonly number[] }
}

const POLAR = { a: 'plus', b: 'minus' } as const
/** The common shape: a pin at the left and right ends. */
const INLINE: PartDef = { size: { w: 88, h: 44 }, pins: { a: { dx: -44, dy: 0 }, b: { dx: 44, dy: 0 } } }

export const PART_DEFS: Record<PlaceableKind, PartDef> = {
  // Pins at the top ('+') and bottom ('−') ends.
  battery: { size: { w: 60, h: 100 }, pins: { a: { dx: 0, dy: -50 }, b: { dx: 0, dy: 50 } }, poles: POLAR, value: { key: 'voltage', options: BATTERY_VOLTAGES } },
  resistor: { ...INLINE, value: { key: 'ohms', options: [330, 1000] } },
  led: { ...INLINE, poles: POLAR }, // a = anode, b = cathode
  lamp: INLINE,
  switch: INLINE,
  button: INLINE,
  // Square, with the ends low on the sides and the slider ('w') at the bottom.
  knob: { size: { w: 88, h: 88 }, pins: { a: { dx: -44, dy: 22 }, w: { dx: 0, dy: 44 }, b: { dx: 44, dy: 22 } }, value: { key: 'ohms', options: KNOB_OHMS } },
  buzzer: INLINE,
  motor: { ...INLINE, poles: POLAR }, // a = '+', the red dot
  // Square: the base on the left, the collector top right, the emitter bottom right (the symbol's layout).
  transistor: {
    size: { w: 88, h: 88 },
    pins: { c: { dx: 22, dy: -44 }, b: { dx: -44, dy: 0 }, e: { dx: 22, dy: 44 } },
    names: { c: 'collector', b: 'base', e: 'emitter' },
  },
}

/** The i18n `terminal.*` key that names a part's pin for screen readers: its pole, its own name, or the pin itself. */
export const terminalKey = (kind: PlaceableKind, pin: string): string => {
  const def = PART_DEFS[kind]
  return def.poles?.[pin] ?? def.names?.[pin] ?? pin
}
