// Hand-built circuits for the World 2 checks and content tests. Positions are irrelevant:
// checks look only at topology and simulated behavior.
import type { CircuitDoc, PlacedPart, TerminalId, Wire } from '../../../lib/circuit/doc'
import { bat, btn, lamp, led, loop, part, res, wire } from './world1-docs'

export const knob = (ohms: 1000 | 50, id = 'k', position = 0.5) => part(id, 'knob', { ohms, position })
export const buzzer = (id = 'bz') => part(id, 'buzzer')
export const motor = (id = 'm') => part(id, 'motor')

/**
 * A knob wired as a variable resistor (rheostat): battery + → each `before` part → knob a, knob w (slider)
 * → each `after` part → battery −. Its b pin stays free.
 */
export function rheo(battery: PlacedPart, k: PlacedPart, after: PlacedPart[], before: PlacedPart[] = []): CircuitDoc {
  const wires: Wire[] = []
  let prev: TerminalId = `${battery.id}:a`
  for (const p of before) {
    wires.push(wire(prev, `${p.id}:a`))
    prev = `${p.id}:b`
  }
  wires.push(wire(prev, `${k.id}:a`))
  prev = `${k.id}:w`
  for (const p of after) {
    wires.push(wire(prev, `${p.id}:a`))
    prev = `${p.id}:b`
  }
  wires.push(wire(prev, `${battery.id}:b`))
  return { parts: [battery, ...before, k, ...after], wires }
}

/** Battery + → control → `a` of each output in parallel; each output's `b` → battery −. */
export function controlFanOut(battery: PlacedPart, control: PlacedPart, ...outs: PlacedPart[]): CircuitDoc {
  return {
    parts: [battery, control, ...outs],
    wires: [
      wire(`${battery.id}:a`, `${control.id}:a`),
      ...outs.flatMap((o) => [wire(`${control.id}:b`, `${o.id}:a`), wire(`${o.id}:b`, `${battery.id}:b`)]),
    ],
  }
}

/** Every output straight across the battery, side by side. */
export function parallel(battery: PlacedPart, ...outs: PlacedPart[]): CircuitDoc {
  return {
    parts: [battery, ...outs],
    wires: outs.flatMap((o) => [wire(`${battery.id}:a`, `${o.id}:a`), wire(`${o.id}:b`, `${battery.id}:b`)]),
  }
}

/** Battery → switch → motor, with the motor's + (a) to the battery's + (forward) or flipped (backward). */
export function switchedMotor(v: 3 | 9, direction: 'forward' | 'backward', closed = true): CircuitDoc {
  const b = bat(v)
  const s = part('sw', 'switch', { closed })
  const m = motor()
  const [near, far] = direction === 'forward' ? ['a', 'b'] : ['b', 'a']
  return {
    parts: [b, s, m],
    wires: [wire('bat:a', 'sw:a'), wire('sw:b', `m:${near}` as TerminalId), wire(`m:${far}` as TerminalId, 'bat:b')],
  }
}

/** One circuit per World 2 goal (spec §5.4) that meets it. */
export const SOLUTIONS_2 = {
  'w2-p1': {
    guided: () => rheo(bat(9), knob(1000), [res(330), led()]),
    challenge: () => rheo(bat(9), knob(1000), [res(330), led('l1'), led('l2')]),
  },
  'w2-p2': {
    guided: () => loop(bat(3), lamp('l1'), lamp('l2')),
    challenge: () => parallel(bat(3), lamp('l1'), lamp('l2')),
  },
  'w2-p3': {
    guided: () => loop(bat(3), btn(), buzzer()),
    challenge: () => controlFanOut(bat(3), btn(), buzzer(), lamp('l1')),
  },
  'w2-p4': {
    guided: () => switchedMotor(3, 'forward'),
    challenge: () => switchedMotor(3, 'backward'),
  },
  'w2-p5': {
    guided: () => loop(bat(3), motor()),
    challenge: () => loop(bat(9), motor()),
  },
  'w2-p6': {
    guided: () => rheo(bat(9), knob(50), [motor()]),
    // The switch is closed: with it open the motor can't move whatever the knob does.
    challenge: () => rheo(bat(9), knob(50), [motor()], [part('sw', 'switch', { closed: true })]),
  },
} satisfies Record<string, { guided: () => CircuitDoc; challenge: () => CircuitDoc }>
