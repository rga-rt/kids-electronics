import type { NetPart, PartResult, SolveResult } from './types'
import { BUZZER_ON_V, CAP_RATED_V, CAP_REVERSE_V, BUZZER_SPAN_V, LAMP_NOMINAL_W, LAUNCH_V, LED_NOMINAL_A, MOTOR_FULL_V, MOTOR_MAX_V, COUNTER_OUTPUTS, TIMER_DRAIN_OHMS, TIMER_MAX_OUT_A, TIMER_RATED_V, TIMER_REVERSE_V } from './models'

// lit: the 0..1 activity level of an output (a light's glow, a buzzer's loudness, a motor's speed).
// spin: which way a motor turns, 1 when V(a) > V(b); 0 when still. launchReady: enough volts to launch its propeller.
export interface PartVisual { lit: number; overloaded: boolean; hot: boolean; spin: -1 | 0 | 1; launchReady: boolean; charge?: number; out?: boolean; active?: number }
// charge: how full a capacitor is, 0..1 (set for capacitors only). out: whether a 555's OUT pin is high (555 chips only). active: which output of a counter chip is on, 0..5 (counter chips only).

export const RATINGS = { ledMaxA: 0.030, lampMaxW: 1.8, resistorMaxW: 0.25, knobMaxW: 2, batteryHotA: 2, transistorMaxW: 2, transistorMaxBaseA: 0.05 }

/** Below these a light shows nothing at all. */
const LIT_MIN_A = 0.0005 // LED current
const LIT_MIN_W = 0.02 // lamp power
const MOTOR_NOISE_V = 1e-6 // motor volts: a motor with a loose leg reads solver noise, and must stand still
/** The level (0..1) from which an output counts as on ("lit" for a light) for goals, cheers and flashes. */
export const LIT_MIN = 0.05
/** The part kinds that light up. */
export const LIGHT_KINDS = ['lamp', 'led'] as const
export type LightKind = (typeof LIGHT_KINDS)[number]
export const isLightKind = (k: string): k is LightKind => (LIGHT_KINDS as readonly string[]).includes(k)
/** The part kinds that do something a kid can see or hear. */
export const OUTPUT_KINDS = [...LIGHT_KINDS, 'buzzer', 'motor'] as const
export type OutputKind = (typeof OUTPUT_KINDS)[number]
const isOutputKind = (k: string): k is OutputKind => (OUTPUT_KINDS as readonly string[]).includes(k)

// Moving current dots: still below DOT_MIN_A; speed (canvas units/s) ramps up to DOT_FULL_A.
const DOT_MIN_A = 1e-4
const DOT_FULL_A = 0.05
const DOT_BASE_SPEED = 40
const DOT_EXTRA_SPEED = 400

export const UNLIT: Readonly<PartVisual> = Object.freeze({ lit: 0, overloaded: false, hot: false, spin: 0, launchReady: false })

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

export function derive(part: NetPart, r: PartResult): PartVisual {
  const absI = Math.abs(r.current)
  const absV = Math.abs(r.voltage)
  switch (part.kind) {
    case 'led': {
      // A reverse-biased LED (negative current) is never lit or overloaded.
      if (r.current < 0) return { ...UNLIT }
      return {
        ...UNLIT,
        lit: r.current >= LIT_MIN_A ? Math.min(1, r.current / LED_NOMINAL_A) : 0,
        overloaded: r.current > RATINGS.ledMaxA,
      }
    }
    case 'lamp':
      return {
        ...UNLIT,
        lit: r.power >= LIT_MIN_W ? Math.min(1, r.power / LAMP_NOMINAL_W) : 0,
        overloaded: r.power > RATINGS.lampMaxW,
      }
    case 'buzzer':
      return { ...UNLIT, lit: clamp01((absV - BUZZER_ON_V) / BUZZER_SPAN_V) }
    case 'motor': {
      const lit = absV < MOTOR_NOISE_V ? 0 : clamp01(absV / MOTOR_FULL_V)
      return {
        ...UNLIT,
        lit,
        overloaded: absV > MOTOR_MAX_V,
        spin: lit === 0 ? 0 : r.voltage > 0 ? 1 : -1,
        launchReady: absV >= LAUNCH_V,
      }
    }
    case 'resistor':
      return { ...UNLIT, overloaded: r.power > RATINGS.resistorMaxW }
    case 'knob':
      // Each section heats up on its own: near an end, a short one can burn while the total looks fine.
      return { ...UNLIT, overloaded: r.sections?.some((w) => w > RATINGS.knobMaxW) ?? false }
    case 'transistor':
      // Too much heat, or a base wired with no resistor to hold its current back.
      return { ...UNLIT, overloaded: r.power > RATINGS.transistorMaxW || Math.abs(r.base ?? 0) > RATINGS.transistorMaxBaseA }
    case 'capacitor':
      // Too many volts across it, or more than a little the wrong way round.
      return { ...UNLIT, charge: clamp01(r.charge ?? 0), overloaded: r.voltage > CAP_RATED_V || r.voltage < -CAP_REVERSE_V }
    case 'timer555': {
      // `current` is the chip's own drain plus what leaves OUT (timer555 `result`), so the OUT current is what is left
      // after taking the drain (supply / TIMER_DRAIN_OHMS) away.
      const outA = r.current - r.voltage / TIMER_DRAIN_OHMS
      // Too many volts on the supply, a little too much the wrong way round, or too much current through OUT.
      return { ...UNLIT, out: r.out === 1, overloaded: r.voltage > TIMER_RATED_V || r.voltage < -TIMER_REVERSE_V || Math.abs(outA) > TIMER_MAX_OUT_A }
    }
    case 'counter4017': {
      // `current` is the chip's own drain plus what the lit output sources (counter4017 `result`).
      const outA = r.current - r.voltage / TIMER_DRAIN_OHMS
      return { ...UNLIT, active: r.out ?? 0, overloaded: r.voltage > TIMER_RATED_V || r.voltage < -TIMER_REVERSE_V || Math.abs(outA) > TIMER_MAX_OUT_A }
    }
    case 'battery':
      return { ...UNLIT, hot: absI > RATINGS.batteryHotA }
    default:
      return { ...UNLIT }
  }
}

/** Is this output on (level `min` or more) in a solved circuit? False for other parts and unsolved ones. */
export function isActive(part: NetPart, result: Extract<SolveResult, { ok: true }>, min = LIT_MIN): boolean {
  const r = result.parts[part.id]
  return isOutputKind(part.kind) && r !== undefined && derive(part, r).lit >= min
}

export function dotSpeed(currentA: number): number {
  const absI = Math.abs(currentA)
  return absI < DOT_MIN_A ? 0 : DOT_BASE_SPEED + DOT_EXTRA_SPEED * Math.min(1, absI / DOT_FULL_A)
}
