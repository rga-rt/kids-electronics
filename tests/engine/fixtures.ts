import type { LedColor, NetPart, Netlist, PartParams } from '../../engine/types'

// Single source of truth for the ngspice reference circuits. Used by reference.test.ts and scripts/ngspice-ref.mjs.
// Ground node for ngspice is the node on the battery's pin b ('−'), i.e. 'n' in every fixture.
type V = 1.5 | 3 | 9

export const bat = (voltage: V = 9): NetPart => ({ id: 'B', kind: 'battery', nodes: { a: 'p', b: 'n' }, params: { voltage } })
const lamp = (id: string, a: string, b: string): NetPart => ({ id, kind: 'lamp', nodes: { a, b }, params: {} })
export const res = (id: string, a: string, b: string, ohms: number): NetPart => ({ id, kind: 'resistor', nodes: { a, b }, params: { ohms } })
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
/** A capacitor; `farads` may also be a whole params object (for the hostile-input tests). */
export const cap = (id: string, a: string, b: string, farads: number | PartParams = 100e-6): NetPart => ({ id, kind: 'capacitor', nodes: { a, b }, params: typeof farads === 'number' ? { farads } : farads })
/** A 555 timer; `pins` maps its pin names to nodes, and a pin left out gets a node of its own (unwired, as in a real netlist). */
export const timer555 = (id: string, pins: Partial<Record<'gnd' | 'trig' | 'out' | 'thr' | 'dis' | 'vcc', string>>): NetPart => ({
  id,
  kind: 'timer555',
  nodes: Object.fromEntries(['gnd', 'trig', 'out', 'thr', 'dis', 'vcc'].map((pin) => [pin, pins[pin as keyof typeof pins] ?? `${id}.${pin}`])),
  params: {},
})
/** A 4017 counter chip; `pins` maps its pin names to nodes, and a pin left out gets a node of its own (unwired). */
export const counter = (id: string, pins: Partial<Record<'gnd' | 'vcc' | 'clk' | 'rst' | 'q0' | 'q1' | 'q2' | 'q3' | 'q4' | 'q5', string>>): NetPart => ({
  id,
  kind: 'counter4017',
  nodes: Object.fromEntries(['gnd', 'vcc', 'clk', 'rst', 'q0', 'q1', 'q2', 'q3', 'q4', 'q5'].map((pin) => [pin, pins[pin as keyof typeof pins] ?? `${id}.${pin}`])),
  params: {},
})
/** Battery -> `ohms` resistor -> capacitor -> battery: the plain RC charger of the time-engine tests. */
export const rcNet = (ohms = 1000): Netlist => ({ parts: [bat(), res('R', 'p', 'x', ohms), cap('C', 'x', 'n')] })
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

// Circuits that change over time. `samples` are seconds, exact multiples of the 2 ms engine step so the engine and
// ngspice are read at the same instant. `initial` is a capacitor's starting volts by part id (ngspice: `ic=` with `uic`);
// without it the capacitor starts empty. The capacitor's ESR (0.05 Ω × at most 1000 µF = 50 µs) is invisible at 2 ms
// sampling; tests/engine/capacitor.test.ts pins it instead.
export const TRAN_FIXTURES: { name: string; net: Netlist; samples: number[]; initial?: Record<string, number> }[] = [
  // RC with tau = 0.1 s.
  { name: 'rc-charge', net: { parts: [bat(9), res('R', 'p', 'x', 1000), cap('C', 'x', 'n', 100e-6)] }, samples: [0.048, 0.1, 0.2, 0.3, 0.5] },
  // A capacitor charged to 9 V feeds a lamp through 220 Ω (tau about 0.11 s). The battery stays in the netlist behind an
  // OPEN switch (it names the ground for the deck), so nothing drives the loop but the capacitor.
  {
    name: 'rc-discharge-lamp',
    net: { parts: [bat(9), sw('S', 'switch', 'p', 'x', false), cap('C', 'x', 'n', 470e-6), res('R', 'x', 'm', 220), lamp('L', 'm', 'n')] },
    samples: [0.004, 0.012, 0.048, 0.1, 0.2],
    initial: { C: 9 },
  },
  // Switch closed: 330 Ω charges a 470 µF in parallel with the LED, which lights as the capacitor fills.
  {
    name: 'rc-led-fade',
    net: { parts: [bat(9), sw('S', 'switch', 'p', 'm', true), res('R', 'm', 'y', 330), led('D', 'y', 'n', 'red'), cap('C', 'y', 'n', 470e-6)] },
    samples: [0.008, 0.02, 0.1, 0.5],
  },
  // Switch open, capacitor charged to 9 V: it drains through 330 Ω and the LED, which fades out.
  {
    name: 'rc-led-fade-open',
    net: { parts: [bat(9), sw('S', 'switch', 'p', 'x', false), cap('C', 'x', 'n', 470e-6), res('R', 'x', 'y', 330), led('D', 'y', 'n', 'red')] },
    samples: [0.048, 0.1, 0.2, 0.3, 0.5, 0.8],
    initial: { C: 9 },
  },
  // The capacitor fills within a few milliseconds (tau about 1 ms), so only the settled state is compared (earlier samples show the backward Euler lag).
  { name: 'cap-across-battery', net: { parts: [bat(9), cap('C', 'p', 'n', 470e-6)] }, samples: [0.048, 0.2] },
]
