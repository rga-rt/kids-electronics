import { GMIN, NPN_BF, NPN_BR, NPN_IS, NPN_VT, pnjlim } from '../models'
import { pinNode, type PartModel } from './types'

const VCRIT = NPN_VT * Math.log(NPN_VT / (Math.SQRT2 * NPN_IS))

/** One junction's diode current IS(e^(v/VT) − 1) and its slope, with GMIN across it as in ngspice. */
function junction(v: number): { i: number; g: number } {
  const e = Math.exp(Math.min(v / NPN_VT, 700))
  return { i: NPN_IS * (e - 1) + GMIN * v, g: (NPN_IS * e) / NPN_VT + GMIN }
}

/**
 * An NPN transistor, Ebers-Moll in transport form (ngspice's, with qb = 1): If − Ir flows from the collector to
 * the emitter, plus two diodes from the base, If/BF to the emitter and Ir/BR to the collector. Each junction is
 * limited with pnjlim, like the LED.
 */
export const transistor: PartModel = {
  pins: ['c', 'b', 'e'],
  nonlinear(p) {
    const c = pinNode(p, 'c')
    const b = pinNode(p, 'b')
    const e = pinNode(p, 'e')
    let vbeOld = 0
    let vbcOld = 0
    return {
      stamp(v, s) {
        const vbeRaw = v(b) - v(e)
        const vbcRaw = v(b) - v(c)
        const vbe = pnjlim(vbeRaw, vbeOld, NPN_VT, VCRIT)
        const vbc = pnjlim(vbcRaw, vbcOld, NPN_VT, VCRIT)
        vbeOld = vbe
        vbcOld = vbc
        const f = junction(vbe)
        const r = junction(vbc)
        // Each current is linearised as g·V + (i − g·v_limited).
        s.g(b, e, f.g / NPN_BF)
        s.i(b, e, (f.i - f.g * vbe) / NPN_BF)
        s.g(b, c, r.g / NPN_BR)
        s.i(b, c, (r.i - r.g * vbc) / NPN_BR)
        s.vccs(c, e, b, e, f.g)
        s.i(c, e, f.i - f.g * vbe)
        s.vccs(e, c, b, c, r.g)
        s.i(e, c, r.i - r.g * vbc)
        return vbe !== vbeRaw || vbc !== vbcRaw
      },
    }
  },
  result(p, v) {
    const vc = v(pinNode(p, 'c'))
    const vb = v(pinNode(p, 'b'))
    const ve = v(pinNode(p, 'e'))
    const f = junction(vb - ve).i
    const r = junction(vb - vc).i
    const ic = f - r - r / NPN_BR
    const ib = f / NPN_BF + r / NPN_BR
    return { current: ic, base: ib, voltage: vc - ve, power: (vc - ve) * ic + (vb - ve) * ib }
  },
}
