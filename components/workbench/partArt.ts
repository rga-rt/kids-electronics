import BatteryPart from './parts/BatteryPart.vue'
import SwitchPart from './parts/SwitchPart.vue'
import ButtonPart from './parts/ButtonPart.vue'
import ResistorPart from './parts/ResistorPart.vue'
import LedPart from './parts/LedPart.vue'
import LampPart from './parts/LampPart.vue'
import type { PartKind, PartParams } from '~/engine/types'

// The knob, buzzer and motor borrow the resistor's art until their own is drawn.
export const partArt = { battery: BatteryPart, switch: SwitchPart, button: ButtonPart, resistor: ResistorPart, led: LedPart, lamp: LampPart, knob: ResistorPart, buzzer: ResistorPart, motor: ResistorPart }

/** Extra art props by kind: only the LED takes a colour (the other parts render fragments, so no stray attrs). */
export const artExtras = (kind: PartKind, params?: PartParams) => (kind === 'led' ? { color: params?.color } : {})
