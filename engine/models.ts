import type { BatteryVoltage, LedColor, NetPart } from './types'

export const BATTERY_R_INT: Record<BatteryVoltage, number> = { 1.5: 0.5, 3: 1, 9: 2 } // ohms
export const WIRE_R = 1e-3 // wires and closed switches/buttons
export const LAMP_R = 10 // ohms
export const LAMP_NOMINAL_W = 0.9 // the lamp's rated power: full brightness
export const LED_NOMINAL_A = 0.02 // the LED's rated current: full brightness, and where Vf is specified
export const GMIN = 1e-12 // siemens from every node to its island reference

/** Norton source of a battery, or null when its voltage is invalid. */
export function batteryNorton(p: NetPart): { v: number; r: number } | null {
  const v = p.params.voltage
  if (v === undefined || !(v in BATTERY_R_INT)) return null
  return { v, r: BATTERY_R_INT[v] }
}

/** Linear conductance of a part in siemens; 0 means it contributes nothing. Batteries are handled separately. */
export function linearConductance(p: NetPart): number {
  switch (p.kind) {
    case 'resistor': {
      const o = p.params.ohms
      return typeof o === 'number' && Number.isFinite(o) && o > 0 ? 1 / o : 0
    }
    case 'lamp':
      return 1 / LAMP_R
    case 'wire':
      return 1 / WIRE_R
    case 'switch':
    case 'button':
      return p.params.closed === true ? 1 / WIRE_R : 0
    default:
      return 0
  }
}

export const LED_N_VT = 2 * 0.025852 // emission coefficient x thermal voltage
export const LED_VF_AT_20MA: Record<LedColor, number> = { red: 1.8, yellow: 2.0, green: 2.1, blue: 3.0 }

/** Saturation current so the diode carries exactly 20 mA at the color's Vf. */
export function ledIs(color: LedColor): number {
  return LED_NOMINAL_A / (Math.exp(LED_VF_AT_20MA[color] / LED_N_VT) - 1)
}

/** Color of an LED part; missing or unknown colors are treated as red. */
export function ledColor(p: NetPart): LedColor {
  const c = p.params.color
  return c !== undefined && Object.prototype.hasOwnProperty.call(LED_VF_AT_20MA, c) ? c : 'red'
}

/** SPICE pnjlim: limit the change of a junction voltage between Newton iterations. */
export function pnjlim(vnew: number, vold: number, vt: number, vcrit: number): number {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = (vnew - vold) / vt
      return arg > 0 ? vold + vt * (2 + Math.log(arg - 2)) : vold - vt * (2 + Math.log(2 - arg))
    }
    return vt * Math.log(vnew / vt)
  }
  return vnew
}

/** Critical voltage above which pnjlim starts limiting. */
export function ledVcrit(is: number): number {
  return LED_N_VT * Math.log(LED_N_VT / (Math.SQRT2 * is))
}

/** Diode current and small-signal conductance at junction voltage v, with GMIN across the junction. */
export function diodeEval(v: number, is: number): { i: number; g: number } {
  const e = Math.exp(Math.min(v / LED_N_VT, 700))
  return { i: is * (e - 1) + GMIN * v, g: (is * e) / LED_N_VT + GMIN }
}
