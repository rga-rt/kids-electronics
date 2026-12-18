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
import LdrPart from './parts/LdrPart.vue'
import TouchPart from './parts/TouchPart.vue'
import ReedPart from './parts/ReedPart.vue'
import MagnetPart from './parts/MagnetPart.vue'
import CapacitorPart from './parts/CapacitorPart.vue'
import Timer555Part from './parts/Timer555Part.vue'
import Counter4017Part from './parts/Counter4017Part.vue'
import { knobPosition } from '~/engine/parts/potentiometer'
import { ldrLight } from '~/engine/parts/ldr'
import type { PartKind, PartParams } from '~/engine/types'

export const partArt = { battery: BatteryPart, switch: SwitchPart, button: ButtonPart, resistor: ResistorPart, led: LedPart, lamp: LampPart, knob: KnobPart, buzzer: BuzzerPart, motor: MotorPart, transistor: TransistorPart, ldr: LdrPart, touch: TouchPart, reed: ReedPart, magnet: MagnetPart, capacitor: CapacitorPart, timer555: Timer555Part, counter4017: Counter4017Part }

/** Extra art props by kind: the LED takes a colour, the knob its position and the light sensor its light (the other parts render fragments, so no stray attrs). */
export function artExtras(kind: PartKind, params: PartParams = {}) {
  if (kind === 'led') return { color: params.color }
  if (kind === 'knob') return { position: knobPosition({ params }) }
  if (kind === 'ldr') return { light: ldrLight({ params }) }
  return {}
}
