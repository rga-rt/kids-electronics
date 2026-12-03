import type { NetPart } from '../types'
import { POT_MIN_R, validOhms } from '../models'
import { pinNode, type PartModel } from './types'

/** Where a knob's slider sits, from a (0) to b (1): clamped, and the middle when missing, NaN or not a number. */
export function knobPosition(p: Pick<NetPart, 'params'>): number {
  const raw = p.params.position
  return typeof raw !== 'number' || Number.isNaN(raw) ? 0.5 : Math.min(1, Math.max(0, raw))
}

/** The ohms of the two sections, a–w and w–b, or null (open) when the total resistance is invalid. */
function sectionOhms(p: NetPart): [number, number] | null {
  const total = validOhms(p)
  if (total === null) return null
  const pos = knobPosition(p)
  return [Math.max(POT_MIN_R, total * pos), Math.max(POT_MIN_R, total * (1 - pos))]
}

/** A resistor with a sliding middle pin `w`: one conductance from `a` to `w`, another from `w` to `b`. */
export const potentiometer: PartModel = {
  pins: ['a', 'w', 'b'],
  linear(p, s) {
    const r = sectionOhms(p)
    if (!r) return
    s.g(pinNode(p, 'a'), pinNode(p, 'w'), 1 / r[0])
    s.g(pinNode(p, 'w'), pinNode(p, 'b'), 1 / r[1])
  },
  result(p, v) {
    const va = v(pinNode(p, 'a'))
    const vw = v(pinNode(p, 'w'))
    const vb = v(pinNode(p, 'b'))
    const r = sectionOhms(p)
    const current = r ? (va - vw) / r[0] : 0
    const sections: [number, number] = r ? [(va - vw) ** 2 / r[0], (vw - vb) ** 2 / r[1]] : [0, 0]
    return { current, voltage: va - vb, power: sections[0] + sections[1], sections }
  },
}
