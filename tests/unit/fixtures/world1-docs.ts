// Hand-built circuits for the World 1 content tests. Positions are irrelevant:
// checks look only at topology and simulated behavior.
import type { CircuitDoc, PlacedPart, TerminalId, Wire } from '../../../lib/circuit/doc'
import type { PartHealth } from '../../../engine/health'
import type { PartParams } from '../../../engine/types'

export function part(id: string, kind: PlacedPart['kind'], params: PartParams = {}): PlacedPart {
  return { id, kind, x: 0, y: 0, rotation: 0, params }
}

let wireSeq = 0
export function wire(from: TerminalId, to: TerminalId): Wire {
  return { id: `w${++wireSeq}`, from, to }
}

/** A single series loop: battery + → each part's a → b → … → battery −. */
export function loop(battery: PlacedPart, ...parts: PlacedPart[]): CircuitDoc {
  const wires: Wire[] = []
  let prev: TerminalId = `${battery.id}:a`
  for (const p of parts) {
    wires.push(wire(prev, `${p.id}:a`))
    prev = `${p.id}:b`
  }
  wires.push(wire(prev, `${battery.id}:b`))
  return { parts: [battery, ...parts], wires }
}

export const bat = (v: 3 | 9, id = 'bat') => part(id, 'battery', { voltage: v })
export const lamp = (id: string) => part(id, 'lamp')
export const led = (id = 'led') => part(id, 'led', { color: 'red' })
export const res = (ohms: number, id = 'r') => part(id, 'resistor', { ohms })
export const sw = (id = 'sw') => part(id, 'switch', { closed: false })
export const btn = (id = 'btn') => part(id, 'button', { closed: false })

export const healthy: Record<string, PartHealth> = {}
export const poppedHealth = (...ids: string[]): Record<string, PartHealth> =>
  Object.fromEntries(ids.map((id) => [id, { popped: true, overloadedMs: 600 }]))

/** Battery → control → two lamps in parallel → battery. */
export function controlParallel(control: PlacedPart, v: 3 | 9 = 3): CircuitDoc {
  const b = bat(v)
  const l1 = lamp('l1')
  const l2 = lamp('l2')
  return {
    parts: [b, control, l1, l2],
    wires: [
      wire(`${b.id}:a`, `${control.id}:a`),
      wire(`${control.id}:b`, 'l1:a'),
      wire(`${control.id}:b`, 'l2:a'),
      wire('l1:b', `${b.id}:b`),
      wire('l2:b', `${b.id}:b`),
    ],
  }
}

export const SOLUTIONS = {
  'w1-p1': {
    guided: () => loop(bat(3), lamp('l1')),
    challenge: () => loop(bat(3), lamp('l1'), lamp('l2')),
  },
  'w1-p2': {
    guided: () => loop(bat(3), sw(), lamp('l1')),
    challenge: () => loop(bat(3), sw(), lamp('l1'), lamp('l2')),
  },
  'w1-p3': {
    guided: () => loop(bat(3), btn(), lamp('l1')),
    challenge: () => controlParallel(btn()),
  },
  'w1-p4': {
    // The 9 V battery drives far too much current through the bare LED, so it pops.
    guided: () => loop(bat(9), led()),
    guidedHealth: () => poppedHealth('led'),
    // LED flipped: battery + → cathode (b), anode (a) → battery −.
    challenge: (): CircuitDoc => {
      const b = bat(9)
      const l = led()
      return { parts: [b, l], wires: [wire('bat:a', 'led:b'), wire('led:a', 'bat:b')] }
    },
  },
  'w1-p5': {
    guided: () => loop(bat(9), res(330), led()),
    challenge: () => loop(bat(9), res(1000), led()),
  },
} as const
