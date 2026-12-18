import type { PartKind } from '../types'
import { battery } from './battery'
import { buzzer } from './buzzer'
import { capacitor } from './capacitor'
import { counter4017 } from './counter4017'
import { contact, lamp, resistor, touch, wire } from './conductance'
import { ldr } from './ldr'
import { led } from './led'
import { magnet } from './magnet'
import { motor } from './motor'
import { potentiometer } from './potentiometer'
import { timer555 } from './timer555'
import { transistor } from './transistor'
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
  buzzer,
  motor,
  transistor,
  ldr,
  touch,
  reed: contact,
  magnet,
  capacitor,
  timer555,
  counter4017,
}
