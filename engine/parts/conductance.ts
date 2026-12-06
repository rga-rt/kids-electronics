import type { NetPart } from '../types'
import { LAMP_R, TOUCH_R, WIRE_R, validOhms } from '../models'
import { pinNode, type PartModel } from './types'

/** A two-pin part that is just a conductance between `a` and `b`; 0 siemens means open. */
export function conductance(siemens: (p: NetPart) => number): PartModel {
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
  const o = validOhms(p)
  return o === null ? 0 : 1 / o
})
export const lamp = conductance(() => 1 / LAMP_R)
export const wire = conductance(() => 1 / WIRE_R)
/** Switches and buttons: a wire when closed, open otherwise. */
export const contact = conductance((p) => (p.params.closed === true ? 1 / WIRE_R : 0))
/** A touch pad: a finger across two pins, 100 kΩ while held, open otherwise. */
export const touch = conductance((p) => (p.params.closed === true ? 1 / TOUCH_R : 0))
