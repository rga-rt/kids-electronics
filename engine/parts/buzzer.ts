import { BUZZER_R } from '../models'
import { conductance } from './conductance'

/** The buzzer is electrically a plain resistor, not polarized; how loud it sounds is worked out in derive. */
export const buzzer = conductance(() => 1 / BUZZER_R)
