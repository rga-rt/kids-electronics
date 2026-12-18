import { COUNTER_OUTPUTS, TIMER_BIAS_OHMS, TIMER_DRAIN_OHMS, TIMER_MIN_SUPPLY_V, TIMER_OUT_OHMS } from '../models'
import { pinNode, type PartModel, type ReactiveHook, type Stamper } from './types'
import type { NetPart } from '../types'

/**
 * The state is the number `count * 2 + (clockHigh ? 1 : 0)`, so `!==` can compare it. `UNARMED` (-1) is the state before the
 * chip has seen a clock level (power-up, or no supply): count 0, and the first level it sees is remembered without counting
 * as an edge, so a clock already high at power-up does not count.
 */
type State = number
const UNARMED: State = -1

/** Decodes a stored state; anything that is not UNARMED or an integer in range (a corrupt save, say) is count 0 and unarmed, like power-up, so it cannot count a phantom edge. */
function decode(s: unknown): { count: number; clock: boolean; armed: boolean } {
  if (s === UNARMED) return { count: 0, clock: false, armed: false }
  if (typeof s !== 'number' || !Number.isInteger(s) || s < 0 || s >= COUNTER_OUTPUTS * 2) return { count: 0, clock: false, armed: false }
  return { count: Math.floor(s / 2), clock: s % 2 === 1, armed: true }
}

const pack = (count: number, clock: boolean): State => count * 2 + (clock ? 1 : 0)
/** The output pins' names, Q0 to Q5, made once. */
const Q_PINS = Array.from({ length: COUNTER_OUTPUTS }, (_, n) => `q${n}`)

/**
 * Stamps the chip for a given count: a 10 Ω from output qN to VCC when count = N, else to GND. CLK and RST carry a 1 GΩ bias to
 * GND, so a pin nobody wired reads low. A fixed drain sits across VCC and GND.
 */
function stampChip(p: NetPart, s: Stamper, count: number): void {
  const gnd = pinNode(p, 'gnd')
  const vcc = pinNode(p, 'vcc')
  s.g(vcc, gnd, 1 / TIMER_DRAIN_OHMS)
  s.g(pinNode(p, 'clk'), gnd, 1 / TIMER_BIAS_OHMS)
  s.g(pinNode(p, 'rst'), gnd, 1 / TIMER_BIAS_OHMS)
  for (let n = 0; n < COUNTER_OUTPUTS; n++) s.g(pinNode(p, Q_PINS[n]!), n === count ? vcc : gnd, 1 / TIMER_OUT_OHMS)
}

const reactive: ReactiveHook<State> = {
  // Only a change of the count to something other than 0 is a flip. The clock memory changes on every edge and must not look like
  // flicker. A return to 0 is no flip either: with a Qn wired to RST that output is high for one step, which nobody sees, and
  // counting it would make every lap of a slow chaser (n-1 -> n -> 0 beside the 555's own flip) read as flicker. A clock too fast
  // to see still flickers: the counts up to n are flips.
  discrete: (a, b) => {
    if (a === b) return false
    const from = decode(a).count, to = decode(b).count
    return from !== to && to !== 0
  },
  init: () => UNARMED,
  stamp(p, s, _h, state) {
    stampChip(p, s, decode(state).count)
  },
  next(p, v, _h, state) {
    const gnd = v(pinNode(p, 'gnd'))
    const span = v(pinNode(p, 'vcc')) - gnd
    if (!(span >= TIMER_MIN_SUPPLY_V)) return UNARMED // too little supply (or reversed): nothing happens
    const prev = decode(state)
    const clk = v(pinNode(p, 'clk'))
    const clock = clk > gnd + (2 * span) / 3 ? true : clk < gnd + span / 3 ? false : prev.clock
    if (v(pinNode(p, 'rst')) > gnd + span / 2) return pack(0, clock) // reset wins over the clock
    if (prev.armed && !prev.clock && clock) return pack((prev.count + 1) % COUNTER_OUTPUTS, clock)
    return pack(prev.count, clock)
  },
  /**
   * current: what the chip draws through VCC on its own, (v(vcc) − v(gnd)) / 1 kΩ, plus the current the lit output sources.
   * voltage: the supply, v(vcc) − v(gnd). out: the count.
   */
  result(p, v, _h, state) {
    const { count } = decode(state)
    const vcc = v(pinNode(p, 'vcc'))
    const voltage = vcc - v(pinNode(p, 'gnd'))
    const outCurrent = (vcc - v(pinNode(p, Q_PINS[count]!))) / TIMER_OUT_OHMS
    const current = voltage / TIMER_DRAIN_OHMS + outCurrent
    return { current, voltage, power: Math.abs(voltage * current), out: count }
  },
}

/** The 4017 counter chip: pins gnd, vcc, clk, rst, q0 to q5. A behavioural model: the count and the last clock level are its state. */
export const counter4017: PartModel = {
  pins: ['gnd', 'vcc', 'clk', 'rst', 'q0', 'q1', 'q2', 'q3', 'q4', 'q5'],
  linear(p, s) {
    stampChip(p, s, 0)
  },
  result(p, v) {
    // The DC solve is the idle chip: count 0.
    return reactive.result(p, v, Infinity, 0)
  },
  reactive,
}
