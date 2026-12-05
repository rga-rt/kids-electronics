import { batteryNorton } from '../models'
import { pinNode, type PartModel } from './types'

/** A Norton source: its internal resistance across the pins and a current source pushing into `a` ('+'). */
export const battery: PartModel = {
  pins: ['a', 'b'],
  linear(p, s) {
    const nb = batteryNorton(p)
    if (!nb) return
    const a = pinNode(p, 'a')
    const b = pinNode(p, 'b')
    s.g(a, b, 1 / nb.r)
    s.i(b, a, nb.v / nb.r)
  },
  result(p, v) {
    const nb = batteryNorton(p)
    const voltage = v(pinNode(p, 'a')) - v(pinNode(p, 'b'))
    const current = nb ? (voltage - nb.v) / nb.r : 0
    return { current, voltage, power: nb ? current * current * nb.r : 0 }
  },
}
