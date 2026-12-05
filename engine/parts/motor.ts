import { MOTOR_R } from '../models'
import { conductance } from './conductance'

/** The motor is electrically a plain resistor; its speed and direction (a = '+') are worked out in derive. */
export const motor = conductance(() => 1 / MOTOR_R)
