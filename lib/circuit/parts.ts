// What each kind of part is on the workbench: its size, where its pins sit and the values a kid can switch
// it between. How it behaves electrically is in engine/parts (same pin names); its art is in
// components/workbench/partArt.
import { CAP_FARADS, KNOB_OHMS } from '../../engine/models'
import { BATTERY_VOLTAGES } from '../../engine/types'
import type { PlaceableKind } from './doc'
import type { PartParams } from '../../engine/types'
import { SLIDE_READ, type SlideKey } from './slide'

export type PartGroup = 'power' | 'control' | 'output' | 'parts'
/** Tray tab order. */
export const PART_GROUPS: readonly PartGroup[] = ['power', 'control', 'output', 'parts']

export interface PartDef {
  /** Which tab of a big tray the part sits under. */
  group: PartGroup
  size: { w: number; h: number }
  /** Pin name -> offset from the part centre at rotation 0. Key order is the order terminals render and tab in. */
  pins: Record<string, { dx: number; dy: number }>
  /** Pins that screen readers call "+" or "−"; the others are called by their name (i18n `terminal.*`). */
  poles?: Record<string, 'plus' | 'minus'>
  /** Pins with a name of their own (i18n `terminal.*`), for pin letters that already mean something else. */
  names?: Record<string, string>
  /** The one param the value button steps through, and its choices, lowest first. */
  value?: { key: 'voltage' | 'ohms' | 'farads'; options: readonly number[]; /** i18n key of the value button's accessible name (takes {value}). */ aria: string }
  /** Stores charge a kid can empty: its selection buttons include "empty". */
  discharge?: true
  /** The param a slider on the part moves, from 0 to 1 (arrow keys, the selected part's big slider and its own control). */
  slide?: SlideKey
  /** Works only while pressed: its `closed` is never saved, undone or redone. */
  momentary?: boolean
  /** The i18n key of the repair help shown when it pops, when the general one would not do. */
  popHintKey?: string
}

const POLAR = { a: 'plus', b: 'minus' } as const
/** The common shape: a pin at the left and right ends. */
const INLINE: Omit<PartDef, 'group'> = { size: { w: 88, h: 44 }, pins: { a: { dx: -44, dy: 0 }, b: { dx: 44, dy: 0 } } }

export const PART_DEFS: Record<PlaceableKind, PartDef> = {
  // Pins at the top ('+') and bottom ('−') ends.
  battery: { group: 'power', size: { w: 60, h: 100 }, pins: { a: { dx: 0, dy: -50 }, b: { dx: 0, dy: 50 } }, poles: POLAR, value: { key: 'voltage', options: BATTERY_VOLTAGES, aria: 'actions.voltage' } },
  resistor: { ...INLINE, group: 'parts', value: { key: 'ohms', options: [330, 1000, 10000], aria: 'actions.resistance' } },
  // An electrolytic capacitor: a = '+', b = '−'. It fills from a battery and its charge is never saved.
  capacitor: { ...INLINE, group: 'parts', poles: POLAR, value: { key: 'farads', options: CAP_FARADS, aria: 'actions.capacitance' }, discharge: true },
  led: { ...INLINE, group: 'output', poles: POLAR }, // a = anode, b = cathode
  lamp: { ...INLINE, group: 'output' },
  switch: { ...INLINE, group: 'control' },
  button: { ...INLINE, group: 'control', momentary: true },
  // Square, with the ends low on the sides and the slider ('w') at the bottom.
  knob: { group: 'control', size: { w: 88, h: 88 }, pins: { a: { dx: -44, dy: 22 }, w: { dx: 0, dy: 44 }, b: { dx: 44, dy: 22 } }, value: { key: 'ohms', options: KNOB_OHMS, aria: 'actions.resistance' }, slide: 'position' },
  buzzer: { ...INLINE, group: 'output' },
  motor: { ...INLINE, group: 'output', poles: POLAR }, // a = '+', the red dot
  // Square: the base on the left, the collector top right, the emitter bottom right (the symbol's layout).
  transistor: {
    group: 'parts',
    size: { w: 88, h: 88 },
    pins: { c: { dx: 22, dy: -44 }, b: { dx: -44, dy: 0 }, e: { dx: 22, dy: 44 } },
    names: { c: 'collector', b: 'base', e: 'emitter' },
    popHintKey: 'play.oopsBase',
  },
  // The pad: a round touch plate between two pins.
  touch: { ...INLINE, group: 'control', momentary: true },
  // The reed switch: a glass capsule between two pins, closed by a magnet nearby.
  reed: { ...INLINE, group: 'control' },
  // The magnet has no pins: it closes any reed within reach (lib/circuit/magnet).
  magnet: { group: 'control', size: { w: 56, h: 56 }, pins: {} },
  // The 555 chip: pins 2, 6, 1 down the left and 8, 7, 3 down the right, 68 units apart (44 px on screen at the smallest bench scale, 0.65). Pins are listed in the engine's
  // order, so terminals render and tab 1, 2, 3, 6, 7, 8.
  timer555: {
    group: 'parts',
    size: { w: 120, h: 178 },
    pins: { gnd: { dx: -60, dy: 68 }, trig: { dx: -60, dy: -68 }, out: { dx: 60, dy: 68 }, thr: { dx: -60, dy: 0 }, dis: { dx: 60, dy: 0 }, vcc: { dx: 60, dy: -68 } },
    names: { gnd: 'timer555Gnd', trig: 'timer555Trig', out: 'timer555Out', thr: 'timer555Thr', dis: 'timer555Dis', vcc: 'timer555Vcc' },
  },
  // The counter chip: gnd vcc clk rst along the top row, q0 to q5 along the bottom, every pin 68 units from the next (44 px at the smallest bench scale, 0.65).
  // Pins are listed in the engine's order.
  counter4017: {
    group: 'parts',
    size: { w: 372, h: 160 },
    pins: {
      gnd: { dx: -102, dy: -60 }, vcc: { dx: -34, dy: -60 }, clk: { dx: 34, dy: -60 }, rst: { dx: 102, dy: -60 },
      q0: { dx: -170, dy: 60 }, q1: { dx: -102, dy: 60 }, q2: { dx: -34, dy: 60 }, q3: { dx: 34, dy: 60 }, q4: { dx: 102, dy: 60 }, q5: { dx: 170, dy: 60 },
    },
    names: {
      gnd: 'counter4017Gnd', vcc: 'counter4017Vcc', clk: 'counter4017Clk', rst: 'counter4017Rst',
      q0: 'counter4017Q0', q1: 'counter4017Q1', q2: 'counter4017Q2', q3: 'counter4017Q3', q4: 'counter4017Q4', q5: 'counter4017Q5',
    },
  },
  // Square: the sensor on top with a pin each side, a track for the light under it.
  ldr: { group: 'parts', size: { w: 88, h: 88 }, pins: { a: { dx: -44, dy: -12 }, b: { dx: 44, dy: -12 } }, slide: 'light' },
}

/** The value of a part's slider (0..1), or null when the part has none. */
export function slideValue(p: { kind: PlaceableKind; params: PartParams }): number | null {
  const key = PART_DEFS[p.kind].slide
  return key ? SLIDE_READ[key](p) : null
}

/** The i18n `terminal.*` key that names a part's pin for screen readers: its pole, its own name, or the pin itself. */
export const terminalKey = (kind: PlaceableKind, pin: string): string => {
  const def = PART_DEFS[kind]
  return def.poles?.[pin] ?? def.names?.[pin] ?? pin
}
