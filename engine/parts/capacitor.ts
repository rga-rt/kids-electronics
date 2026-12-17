import { CAP_ESR, CAP_RATED_V, validFarads } from '../models'
import { pinNode, type PartModel, type ReactiveHook } from './types'

/** Voltage across the capacitor's plates (not counting its series resistance). Starts empty. */
type CapState = number

/** A stored state that is not a finite number (a corrupt save, say) counts as an empty capacitor. */
const volts = (s: unknown): number => (typeof s === 'number' && Number.isFinite(s) ? s : 0)

/** Equivalent conductance of the series resistance and C/h, or null when the capacitance is invalid. */
function geqOf(farads: number | null, h: number): number | null {
  return farads === null ? null : 1 / (CAP_ESR + h / farads)
}

const reactive: ReactiveHook<CapState> = {
  init: () => 0,
  stamp(p, s, h, state) {
    const vc = volts(state)
    const geq = geqOf(validFarads(p), h)
    if (geq === null) return
    const a = pinNode(p, 'a')
    const b = pinNode(p, 'b')
    s.g(a, b, geq)
    s.i(b, a, geq * vc) // the history source pushes into a ('+')
  },
  next(p, v, h, state) {
    const vc = volts(state)
    const geq = geqOf(validFarads(p), h)
    if (geq === null) return vc
    const vab = v(pinNode(p, 'a')) - v(pinNode(p, 'b'))
    return vab - geq * (vab - vc) * CAP_ESR
  },
  result(p, v, h, state) {
    const vc = volts(state)
    const geq = geqOf(validFarads(p), h)
    const voltage = v(pinNode(p, 'a')) - v(pinNode(p, 'b'))
    const current = geq === null ? 0 : geq * (voltage - vc)
    const now = geq === null ? vc : voltage - current * CAP_ESR
    return { current, voltage, power: Math.abs(voltage * current), charge: Math.min(1, Math.max(0, now / CAP_RATED_V)) }
  },
}

/** An electrolytic capacitor: pins a ('+') and b ('−'). In plain DC it is an open; over time, see `reactive`. */
export const capacitor: PartModel = {
  pins: ['a', 'b'],
  result(p, v) {
    return reactive.result(p, v, Infinity, 0)
  },
  reactive,
}
