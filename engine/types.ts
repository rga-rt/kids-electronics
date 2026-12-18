export type PartKind = 'battery' | 'resistor' | 'led' | 'lamp' | 'switch' | 'button' | 'knob' | 'buzzer' | 'motor' | 'transistor' | 'ldr' | 'touch' | 'reed' | 'magnet' | 'wire' | 'capacitor' | 'timer555' | 'counter4017'
export type LedColor = 'red' | 'yellow' | 'green' | 'blue'
/** The batteries a kid can use (spec §6: fixed, kid-friendly values). */
export const BATTERY_VOLTAGES = [1.5, 3, 9] as const
export type BatteryVoltage = (typeof BATTERY_VOLTAGES)[number]
export interface PartParams { voltage?: BatteryVoltage; ohms?: number; color?: LedColor; closed?: boolean; position?: number; light?: number; farads?: number }
// ohms: a resistor's value, or a knob's total. position: where a knob's slider sits, from a (0) to b (1).
// farads: a capacitor's capacitance.
// light: how much light a light sensor gets, from dark (0) to bright (1); missing means bright.
export interface NetPart { id: string; kind: PartKind; nodes: Record<string, string>; params: PartParams }
// nodes: pin name -> node id. Battery: a = '+', b = '−'. LED: a = anode, b = cathode. Knob: w = slider. Motor: a = '+'.
// Transistor (NPN): c = collector, b = base, e = emitter.
export interface Netlist { parts: NetPart[] }
export interface PartResult { current: number; voltage: number; power: number; sections?: [number, number]; base?: number; charge?: number; out?: number }
// current: amps flowing through the part from a to b (negative for a battery that is delivering).
// voltage: V(a) − V(b). power: |voltage × current| for loads; for batteries, the power lost in r_int.
// A knob's current is the one from a to w; its sections are the watts in a–w and w–b, and power their sum.
// A capacitor's charge is its voltage as a share of its rating, from 0 (empty) to 1 (full).
// A 555's out is its latch: 1 while OUT is high, 0 while low.
// A counter chip's out is its count: 0 to 5, the one output that is high.
// A transistor's current is the collector current into c, base the current into b, voltage V(c) − V(e) and
// power Vce·Ic + Vbe·Ib.
// nodes: every node's voltage, relative to its island's reference node. islands: node -> that reference node, so
// two nodes can be compared only when they share one.
export type SolveResult =
  | { ok: true; parts: Record<string, PartResult>; iterations: number; nodes: Record<string, number>; islands: Record<string, string> }
  | { ok: false; reason: 'no-converge' | 'singular' }
