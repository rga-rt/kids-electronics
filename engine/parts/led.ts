import { LED_N_VT, diodeEval, ledColor, ledIs, pnjlim, vcrit } from '../models'
import { pinNode, type PartModel } from './types'

/** A diode from `a` (anode) to `b` (cathode), solved by Newton-Raphson with SPICE junction limiting. */
export const led: PartModel = {
  pins: ['a', 'b'],
  nonlinear(p) {
    const a = pinNode(p, 'a')
    const b = pinNode(p, 'b')
    const is = ledIs(ledColor(p))
    const critical = vcrit(is, LED_N_VT)
    let vOld = 0
    return {
      stamp(v, s) {
        const vRaw = v(a) - v(b)
        const vj = pnjlim(vRaw, vOld, LED_N_VT, critical)
        vOld = vj
        const { i, g } = diodeEval(vj, is)
        s.g(a, b, g)
        s.i(a, b, i - g * vj) // diode current = g*V + (i - g*vj), a -> b
        return vj !== vRaw
      },
    }
  },
  result(p, v) {
    const voltage = v(pinNode(p, 'a')) - v(pinNode(p, 'b'))
    const current = diodeEval(voltage, ledIs(ledColor(p))).i
    return { current, voltage, power: Math.abs(voltage * current) }
  },
}
