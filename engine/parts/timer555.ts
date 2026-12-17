import { TIMER_BIAS_OHMS, TIMER_DIS_OHMS, TIMER_DRAIN_OHMS, TIMER_MIN_SUPPLY_V, TIMER_OUT_OHMS } from '../models'
import { pinNode, type PartModel, type ReactiveHook, type Stamper } from './types'
import type { NetPart } from '../types'

/** The latch: 1 while OUT is high, 0 while low. */
type Latch = number

/** A stored state that is not exactly 0 or 1 (a corrupt save, say) counts as 0. */
const latch = (s: unknown): Latch => (s === 1 ? 1 : 0)

/**
 * Stamps the chip for a given latch value. The comparator inputs (trig, thr) are high impedance: they carry only a
 * 1 GΩ bias, TRIG up to VCC and THR down to GND, so a pin nobody wired reads "idle" instead of an arbitrary voltage.
 * A fixed drain sits across VCC and GND; OUT is a 10 Ω to VCC (q = 1) or to GND (q = 0); DIS is a 10 Ω to GND while q = 0
 * and open while q = 1.
 */
function stampChip(p: NetPart, s: Stamper, q: Latch): void {
  const gnd = pinNode(p, 'gnd')
  const vcc = pinNode(p, 'vcc')
  const out = pinNode(p, 'out')
  const dis = pinNode(p, 'dis')
  s.g(vcc, gnd, 1 / TIMER_DRAIN_OHMS)
  s.g(pinNode(p, 'trig'), vcc, 1 / TIMER_BIAS_OHMS)
  s.g(pinNode(p, 'thr'), gnd, 1 / TIMER_BIAS_OHMS)
  s.g(out, q === 1 ? vcc : gnd, 1 / TIMER_OUT_OHMS)
  if (q === 0) s.g(dis, gnd, 1 / TIMER_DIS_OHMS)
}

const reactive: ReactiveHook<Latch> = {
  discrete: true,
  init: () => 0,
  stamp(p, s, _h, state) {
    stampChip(p, s, latch(state))
  },
  next(p, v, _h, state) {
    const gnd = v(pinNode(p, 'gnd'))
    const span = v(pinNode(p, 'vcc')) - gnd
    if (!(span >= TIMER_MIN_SUPPLY_V)) return 0 // too little supply (or reversed): nothing happens
    if (v(pinNode(p, 'trig')) < gnd + span / 3) return 1 // set wins over reset
    if (v(pinNode(p, 'thr')) > gnd + (2 * span) / 3) return 0
    return latch(state)
  },
  /**
   * current: what the chip draws through VCC on its own, (v(vcc) − v(gnd)) / 1 kΩ, plus the current leaving the OUT
   * pin into its load (positive when OUT sources, negative when it sinks). voltage: the supply, v(vcc) − v(gnd).
   */
  result(p, v, _h, state) {
    const q = latch(state)
    const vcc = v(pinNode(p, 'vcc'))
    const gnd = v(pinNode(p, 'gnd'))
    const voltage = vcc - gnd
    const outCurrent = ((q === 1 ? vcc : gnd) - v(pinNode(p, 'out'))) / TIMER_OUT_OHMS
    const current = voltage / TIMER_DRAIN_OHMS + outCurrent
    return { current, voltage, power: Math.abs(voltage * current), out: q }
  },
}

/** The 555 timer: pins gnd, trig, out, thr, dis, vcc. A behavioural model, the latch is its state over time. */
export const timer555: PartModel = {
  pins: ['gnd', 'trig', 'out', 'thr', 'dis', 'vcc'],
  linear(p, s) {
    stampChip(p, s, 0)
  },
  result(p, v) {
    // The DC solve is the idle chip: latch 0. `h` (Infinity) is not read by `result`.
    return reactive.result(p, v, Infinity, 0)
  },
  reactive,
}
