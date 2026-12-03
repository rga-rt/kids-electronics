import type { PartKind } from '../types'
import { battery } from './battery'
import { contact, lamp, resistor, wire } from './conductance'
import { led } from './led'
import { potentiometer } from './potentiometer'
import type { PartModel } from './types'

export { pinNode } from './types'

export const MODELS: Record<PartKind, PartModel> = {
  battery,
  resistor,
  led,
  lamp,
  wire,
  switch: contact,
  button: contact,
  knob: potentiometer,
}
