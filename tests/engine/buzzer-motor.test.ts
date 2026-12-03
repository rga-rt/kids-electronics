import { describe, it, expect } from 'vitest'
import { solve } from '../../engine/solve'
import { derive, isActive, isLit, LIT_MIN } from '../../engine/derive'
import { stepHealth, POP_AFTER_MS } from '../../engine/health'
import { BUZZER_ON_V, BUZZER_R, BUZZER_SPAN_V, LAUNCH_V, MOTOR_FULL_V, MOTOR_MAX_V, MOTOR_R, SPIN_V } from '../../engine/models'
import { MODELS } from '../../engine/parts'
import type { BatteryVoltage, NetPart, Netlist, SolveResult } from '../../engine/types'

const bat = (id: string, a: string, b: string, voltage: BatteryVoltage): NetPart => ({ id, kind: 'battery', nodes: { a, b }, params: { voltage } })
const load = (kind: 'buzzer' | 'motor', a = 'p', b = 'n'): NetPart => ({ id: 'X', kind, nodes: { a, b }, params: {} })
/** One battery with the part straight across it. */
const across = (kind: 'buzzer' | 'motor', voltage: BatteryVoltage, swapped = false): Netlist => ({
  parts: [bat('B', 'p', 'n', voltage), swapped ? load(kind, 'n', 'p') : load(kind)],
})
/** Two 9 V batteries in series across a motor. */
const doubled: Netlist = { parts: [bat('B1', 'p', 'm', 9), bat('B2', 'm', 'n', 9), load('motor')] }

type Solved = Extract<SolveResult, { ok: true }>
function ok(net: Netlist): Solved {
  const r = solve(net)
  if (!r.ok) throw new Error('solve failed: ' + r.reason)
  return r
}
function measure(net: Netlist) {
  const part = net.parts.find((p) => p.id === 'X')!
  const r = ok(net).parts.X!
  return { r, visual: derive(part, r), active: isActive(part, ok(net)), lit: isLit(part, ok(net)) }
}

describe('buzzer and motor models', () => {
  it('are two-pin parts with the spec constants', () => {
    expect(MODELS.buzzer.pins).toEqual(['a', 'b'])
    expect(MODELS.motor.pins).toEqual(['a', 'b'])
    expect([BUZZER_R, BUZZER_ON_V, BUZZER_SPAN_V]).toEqual([300, 1, 8])
    expect([MOTOR_R, MOTOR_FULL_V, MOTOR_MAX_V, LAUNCH_V, SPIN_V]).toEqual([10, 6, 12, 7, 1])
  })

  it('3 V on the buzzer: 2.990 V, level 0.2488, no spin', () => {
    const { r, visual, active } = measure(across('buzzer', 3))
    expect(r.voltage).toBeCloseTo(2.99, 3)
    expect(r.current).toBeCloseTo(r.voltage / 300, 12)
    expect(visual.lit).toBeCloseTo(0.2488, 4)
    expect(visual).toMatchObject({ overloaded: false, hot: false, spin: 0, launchReady: false })
    expect(active).toBe(true)
  })

  it('1.5 V on the buzzer is a faint level of 0.062, still on', () => {
    const { visual, active } = measure(across('buzzer', 1.5))
    expect(visual.lit).toBeCloseTo(0.062, 3)
    expect(active).toBe(true)
  })

  it('the buzzer is not polarized: swapped pins sound the same', () => {
    expect(measure(across('buzzer', 3, true)).visual).toEqual(measure(across('buzzer', 3)).visual)
  })

  it('9 V on the motor: 7.5 V, full speed forward, ready to launch', () => {
    const { r, visual, active } = measure(across('motor', 9))
    expect(r.voltage).toBeCloseTo(7.5, 9)
    expect(visual).toEqual({ lit: 1, overloaded: false, hot: false, spin: 1, launchReady: true })
    expect(active).toBe(true)
  })

  it('the motor with its pins swapped spins backwards, and still launches', () => {
    const { r, visual } = measure(across('motor', 9, true))
    expect(r.voltage).toBeCloseTo(-7.5, 9)
    expect(visual).toEqual({ lit: 1, overloaded: false, hot: false, spin: -1, launchReady: true })
  })

  it('3 V on the motor: level 0.4545, not ready to launch', () => {
    const { r, visual } = measure(across('motor', 3))
    expect(r.voltage).toBeCloseTo(30 / 11, 9)
    expect(visual.lit).toBeCloseTo(0.4545, 4)
    expect(visual).toMatchObject({ overloaded: false, spin: 1, launchReady: false })
  })

  it('two 9 V batteries in series overload the motor (12.86 V)', () => {
    const { r, visual } = measure(doubled)
    expect(r.voltage).toBeCloseTo(12.857, 3)
    expect(visual.overloaded).toBe(true)
    expect(measure(across('motor', 9)).visual.overloaded).toBe(false)
  })

  it('the overloaded motor pops through stepHealth', () => {
    const res = ok(doubled)
    const first = stepHealth({}, doubled, res, POP_AFTER_MS - 1)
    expect(first.overloaded).toBe(true)
    expect(first.health.X!.popped).toBe(false)
    expect(stepHealth(first.health, doubled, res, 1).health.X!.popped).toBe(true)
  })

  it('a motor with only one leg wired stands still: solver noise is not a voltage', () => {
    for (const [a, b] of [['p', 'free'], ['free', 'p'], ['n', 'free']] as const) {
      const { visual, active } = measure({ parts: [bat('B', 'p', 'n', 9), load('motor', a, b)] })
      expect(visual, `${a}-${b}`).toEqual({ lit: 0, overloaded: false, hot: false, spin: 0, launchReady: false })
      expect(active).toBe(false)
    }
  })

  it('buzzers and motors are active outputs but not lights', () => {
    for (const kind of ['buzzer', 'motor'] as const) {
      const m = measure(across(kind, 3))
      expect(m.visual.lit).toBeGreaterThanOrEqual(LIT_MIN)
      expect(m.active).toBe(true)
      expect(m.lit).toBe(false)
    }
  })
})
