import type { BatteryVoltage, LedColor, NetPart } from './types'

export const BATTERY_R_INT: Record<BatteryVoltage, number> = { 1.5: 0.5, 3: 1, 9: 2 } // ohms
export const WIRE_R = 1e-3 // wires and closed switches/buttons
export const LAMP_R = 10 // ohms
export const BUZZER_R = 300 // ohms
export const BUZZER_ON_V = 1 // volts, either way round, below which the buzzer is silent
export const BUZZER_SPAN_V = 8 // volts above BUZZER_ON_V that take it to full level
export const MOTOR_R = 10 // ohms
export const MOTOR_FULL_V = 6 // volts, either way round, for full speed
export const MOTOR_MAX_V = 12 // volts above which the motor is overloaded
export const LAUNCH_V = 7 // volts from which the motor launches its propeller
export const SPIN_V = 1 // volts, with a sign, beyond which a motor counts as spinning that way
export const KNOB_OHMS = [50, 1000] as const // the total resistances a knob comes in, lowest first
export const POT_MIN_R = 1 // ohms: a knob section never drops below this, even with the slider at an end
export const LAMP_NOMINAL_W = 0.9 // the lamp's rated power: full brightness
export const LED_NOMINAL_A = 0.02 // the LED's rated current: full brightness, and where Vf is specified
export const LDR_DARK_R = 200000 // ohms of a light sensor in the dark
export const LDR_BRIGHT_R = 300 // ohms of a light sensor in full light
export const TOUCH_R = 100000 // ohms: a finger across a touch pad, while it is held
export const CAP_FARADS = [10e-6, 100e-6, 470e-6, 1000e-6] as const // the capacitances a kid can pick, in farads
export const CAP_ESR = 0.05 // ohms: a capacitor's series resistance
export const CAP_RATED_V = 16 // volts: above this (or CAP_REVERSE_V reversed) a capacitor is overloaded
export const CAP_REVERSE_V = 1 // volts of reverse voltage a capacitor tolerates
export const TIMER_MIN_SUPPLY_V = 4.5 // volts of supply below which a 555 does nothing
export const TIMER_OUT_OHMS = 10 // ohms: the OUT pin's output stage, to VCC (high) or GND (low)
export const TIMER_DIS_OHMS = 10 // ohms: DIS to GND while the latch is 0
export const TIMER_DRAIN_OHMS = 1000 // ohms: the chip's own supply current, fixed across VCC and GND
export const TIMER_RATED_V = 16 // volts: above this a 555 is overloaded
export const TIMER_REVERSE_V = 0.5 // volts of reverse supply a 555 tolerates
export const TIMER_MAX_OUT_A = 0.2 // amps the OUT pin may carry
export const TIMER_BIAS_OHMS = 1e9 // ohms: a weak pull that keeps an unwired TRIG high and an unwired THR low, so a loose chip idles
export const COUNTER_OUTPUTS = 6 // the counter chip's outputs q0 to q5: its count runs 0 to 5, then wraps to 0
/** Latch flips inside one frame (about 33 ms, 16 steps) from which a call is a flicker, not a blink: a visible 0.5 to 6.5 Hz blinker
 * flips at most twice in a frame, while a ghost too fast to see (aliasing into a slow blink at 30 frames a second) flips five or more times. */
export const FLICKER_FLIPS = 3
export const TRANSIENT_STEP_S = 0.002 // seconds of simulated time per step
export const FAST_FORWARD_S = 1e4 // seconds in one fast-forward step: a backward-Euler step this long lands a capacitor circuit near where it settles
export const GMIN = 1e-12 // siemens from every node to its island reference
// The NPN transistor: Ebers-Moll transport model, the same numbers as the ngspice reference (scripts/ngspice-ref.mjs).
export const NPN_IS = 1e-14 // amps: junction saturation current
export const NPN_BF = 100 // forward current gain
export const NPN_BR = 1 // reverse current gain
export const NPN_VT = 0.025852 // volts: thermal voltage at 27 °C

/** Norton source of a battery, or null when its voltage is invalid. */
export function batteryNorton(p: NetPart): { v: number; r: number } | null {
  const v = p.params.voltage
  if (v === undefined || !(v in BATTERY_R_INT)) return null
  return { v, r: BATTERY_R_INT[v] }
}

/** A part's `farads` param, or null when it is missing or not a positive finite number. */
export function validFarads(p: NetPart): number | null {
  const f = p.params.farads
  return typeof f === 'number' && Number.isFinite(f) && f > 0 ? f : null
}

/** A 0..1 param (a slider's): clamped, and `fallback` when missing, NaN or not a number. */
export function unitParam(raw: unknown, fallback: number): number {
  return typeof raw !== 'number' || Number.isNaN(raw) ? fallback : Math.min(1, Math.max(0, raw))
}

/** A part's `ohms` param, or null when it is missing or not a positive number. */
export function validOhms(p: NetPart): number | null {
  const o = p.params.ohms
  return typeof o === 'number' && Number.isFinite(o) && o > 0 ? o : null
}

export const LED_N_VT = 2 * 0.025852 // emission coefficient x thermal voltage
const LED_VF_AT_20MA: Record<LedColor, number> = { red: 1.8, yellow: 2.0, green: 2.1, blue: 3.0 }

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

/** Critical voltage above which pnjlim starts limiting, for saturation current `is` and thermal voltage `vt`. */
export function vcrit(is: number, vt: number): number {
  return vt * Math.log(vt / (Math.SQRT2 * is))
}

/**
 * Diode current IS(e^(v/VT) − 1) and small-signal conductance at junction voltage v, with GMIN across the junction
 * as in ngspice. `vt` defaults to the LED's.
 */
export function diodeEval(v: number, is: number, vt = LED_N_VT): { i: number; g: number } {
  const e = Math.exp(Math.min(v / vt, 700))
  return { i: is * (e - 1) + GMIN * v, g: (is * e) / vt + GMIN }
}
