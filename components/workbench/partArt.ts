import BatteryPart from './parts/BatteryPart.vue'
import SwitchPart from './parts/SwitchPart.vue'
import ButtonPart from './parts/ButtonPart.vue'
import ResistorPart from './parts/ResistorPart.vue'
import LedPart from './parts/LedPart.vue'
import LampPart from './parts/LampPart.vue'
import KnobPart from './parts/KnobPart.vue'
import BuzzerPart from './parts/BuzzerPart.vue'
import MotorPart from './parts/MotorPart.vue'
import TransistorPart from './parts/TransistorPart.vue'
import { knobPosition } from '~/engine/parts/potentiometer'
import type { PartKind, PartParams } from '~/engine/types'

export const partArt = { battery: BatteryPart, switch: SwitchPart, button: ButtonPart, resistor: ResistorPart, led: LedPart, lamp: LampPart, knob: KnobPart, buzzer: BuzzerPart, motor: MotorPart, transistor: TransistorPart }

/** Extra art props by kind: the LED takes a colour, the knob its position (the other parts render fragments, so no stray attrs). */
export function artExtras(kind: PartKind, params: PartParams = {}) {
  if (kind === 'led') return { color: params.color }
  if (kind === 'knob') return { position: knobPosition({ params }) }
  return {}
}
