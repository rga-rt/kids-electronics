import type { LedColor, NetPart, Netlist } from '../../engine/types'

// Single source of truth for the ngspice reference circuits. Used by reference.test.ts and scripts/ngspice-ref.mjs.
// Ground node for ngspice is the node on the battery's pin b ('−'), i.e. 'n' in every fixture.
type V = 1.5 | 3 | 9

const bat = (voltage: V): NetPart => ({ id: 'B', kind: 'battery', nodes: { a: 'p', b: 'n' }, params: { voltage } })
const lamp = (id: string, a: string, b: string): NetPart => ({ id, kind: 'lamp', nodes: { a, b }, params: {} })
const res = (id: string, a: string, b: string, ohms: number): NetPart => ({ id, kind: 'resistor', nodes: { a, b }, params: { ohms } })
const led = (id: string, a: string, b: string, color: LedColor): NetPart => ({ id, kind: 'led', nodes: { a, b }, params: { color } })
const wire = (id: string, a: string, b: string): NetPart => ({ id, kind: 'wire', nodes: { a, b }, params: {} })
const buzzer = (id: string, a: string, b: string): NetPart => ({ id, kind: 'buzzer', nodes: { a, b }, params: {} })
const motor = (id: string, a: string, b: string): NetPart => ({ id, kind: 'motor', nodes: { a, b }, params: {} })
const knob = (id: string, a: string, w: string, b: string, ohms: number, position: number): NetPart => ({
  id,
  kind: 'knob',
  nodes: { a, w, b },
  params: { ohms, position },
})
/** An NPN transistor: collector, base, emitter. */
export const npn = (id: string, c: string, b: string, e: string): NetPart => ({ id, kind: 'transistor', nodes: { c, b, e }, params: {} })
const ldr = (id: string, a: string, b: string, light: number): NetPart => ({ id, kind: 'ldr', nodes: { a, b }, params: { light } })
const touch = (id: string, a: string, b: string, closed: boolean): NetPart => ({ id, kind: 'touch', nodes: { a, b }, params: { closed } })
const sw = (id: string, kind: 'switch' | 'button', a: string, b: string, closed: boolean): NetPart => ({
  id,
  kind,
  nodes: { a, b },
  params: { closed },
})

// battery + -> wire -> R -> LED -> battery −
const ledSeries = (v: V, color: LedColor, ohms: number, reversed = false): Netlist => ({
  parts: [
    bat(v),
    wire('W1', 'p', 'x'),
    res('R', 'x', 'y', ohms),
    reversed ? led('D', 'z', 'y', color) : led('D', 'y', 'z', color),
    wire('W2', 'z', 'n'),
  ],
})

// battery + -> R -> light sensor -> LED -> battery −
const ldrLed = (light: number): Netlist => ({
  parts: [bat(9), res('R', 'p', 'x', 330), ldr('S', 'x', 'y', light), led('D', 'y', 'n', 'red')],
})

// The transistor as a switch: a resistor from + into the base (sense wire WB), the load from + into the
// collector (sense wire WC), the emitter on −. `load` is the motor, or an LED with its 330 Ω.
export const npnSwitch = (baseOhms: number, load: 'motor' | 'led' = 'motor'): Netlist => ({
  parts: [
    bat(9),
    res('RB', 'p', 'rb', baseOhms),
    wire('WB', 'rb', 'b'),
    ...(load === 'motor' ? [motor('M', 'p', 'mc')] : [res('RL', 'p', 'la', 330), led('D', 'la', 'mc', 'red')]),
    wire('WC', 'mc', 'c'),
    npn('T', 'c', 'b', 'n'),
  ],
})

export const FIXTURES: { name: string; net: Netlist }[] = [
  { name: 'lamp-3v', net: { parts: [bat(3), lamp('L', 'p', 'n')] } },
  { name: 'lamps-series-3v', net: { parts: [bat(3), lamp('L1', 'p', 'm'), lamp('L2', 'm', 'n')] } },
  {
    name: 'switch-lamp-closed',
    net: { parts: [bat(3), sw('S', 'switch', 'p', 'm', true), lamp('L', 'm', 'n')] },
  },
  {
    name: 'button-lamp-pressed',
    net: { parts: [bat(3), sw('S', 'button', 'p', 'm', true), lamp('L', 'm', 'n')] },
  },
  { name: 'led-red-9v-direct', net: { parts: [bat(9), led('D', 'p', 'n', 'red')] } },
  { name: 'led-reversed-3v-330', net: ledSeries(3, 'red', 330, true) },
  { name: 'led-red-9v-330', net: ledSeries(9, 'red', 330) },
  { name: 'led-red-9v-1k', net: ledSeries(9, 'red', 1000) },
  { name: 'led-green-9v-1k', net: ledSeries(9, 'green', 1000) },
  { name: 'two-lamps-parallel-3v', net: { parts: [bat(3), lamp('L1', 'p', 'n'), lamp('L2', 'p', 'n')] } },
  // Knob across the battery, its slider feeding a load.
  { name: 'knob-divider-1k-p05', net: { parts: [bat(9), knob('K', 'p', 'm', 'n', 1000, 0.05), res('R', 'm', 'n', 1000)] } },
  // Knob as a variable resistor: end b is not connected to anything.
  { name: 'knob-rheostat-1k-led', net: { parts: [bat(9), knob('K', 'p', 'x', 'open', 1000, 0.5), res('R', 'x', 'y', 330), led('D', 'y', 'n', 'red')] } },
  { name: 'knob-50-load10', net: { parts: [bat(9), knob('K', 'p', 'x', 'open', 50, 0.05), res('L', 'x', 'n', 10)] } },
  { name: 'buzzer-3v', net: { parts: [bat(3), buzzer('Z', 'p', 'n')] } },
  { name: 'motor-9v', net: { parts: [bat(9), motor('M', 'p', 'n')] } },
  { name: 'motor-3v', net: { parts: [bat(3), motor('M', 'p', 'n')] } },
  { name: 'npn-motor-1k', net: npnSwitch(1000) },
  { name: 'npn-motor-10k', net: npnSwitch(10000) },
  { name: 'npn-led-10k', net: npnSwitch(10000, 'led') },
  { name: 'ldr-bright', net: ldrLed(1) },
  { name: 'ldr-dark', net: ldrLed(0) },
  // Held: battery -> touch pad (100 kΩ) -> LED with its 330 Ω.
  { name: 'touch-held', net: { parts: [bat(9), touch('P', 'p', 'x', true), res('R', 'x', 'y', 330), led('D', 'y', 'n', 'red')] } },
  // Base pulled down to − through 10 kΩ: the transistor is off.
  { name: 'npn-cutoff', net: { parts: [bat(9), res('RB', 'b', 'n', 10000), motor('M', 'p', 'c'), npn('T', 'c', 'b', 'n')] } },
]
