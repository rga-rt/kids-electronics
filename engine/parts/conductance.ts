import type { NetPart } from '../types'
import { LAMP_R, WIRE_R } from '../models'
import { pinNode, type PartModel } from './types'

/** A two-pin part that is just a conductance between `a` and `b`; 0 siemens means open. */
function conductance(siemens: (p: NetPart) => number): PartModel {
  return {
    pins: ['a', 'b'],
    linear(p, s) {
      const g = siemens(p)
      if (g > 0) s.g(pinNode(p, 'a'), pinNode(p, 'b'), g)
    },
    result(p, v) {
      const voltage = v(pinNode(p, 'a')) - v(pinNode(p, 'b'))
      const current = voltage * siemens(p)
      return { current, voltage, power: Math.abs(voltage * current) }
    },
  }
}

export const resistor = conductance((p) => {
  const o = p.params.ohms
  return typeof o === 'number' && Number.isFinite(o) && o > 0 ? 1 / o : 0
})
export const lamp = conductance(() => 1 / LAMP_R)
export const wire = conductance(() => 1 / WIRE_R)
/** Switches and buttons: a wire when closed, open otherwise. */
export const contact = conductance((p) => (p.params.closed === true ? 1 / WIRE_R : 0))
