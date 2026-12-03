export type PartKind = 'battery' | 'resistor' | 'led' | 'lamp' | 'switch' | 'button' | 'wire'
export type LedColor = 'red' | 'yellow' | 'green' | 'blue'
/** The batteries a kid can use (spec §6: fixed, kid-friendly values). */
export const BATTERY_VOLTAGES = [1.5, 3, 9] as const
export type BatteryVoltage = (typeof BATTERY_VOLTAGES)[number]
export interface PartParams { voltage?: BatteryVoltage; ohms?: number; color?: LedColor; closed?: boolean }
export interface NetPart { id: string; kind: PartKind; nodes: Record<string, string>; params: PartParams }
// nodes: pin name -> node id. Battery: a = '+', b = '−'. LED: a = anode, b = cathode.
export interface Netlist { parts: NetPart[] }
export interface PartResult { current: number; voltage: number; power: number }
// current: amps flowing through the part from a to b (negative for a battery that is delivering).
// voltage: V(a) − V(b). power: |voltage × current| for loads; for batteries, the power lost in r_int.
export type SolveResult =
  | { ok: true; parts: Record<string, PartResult>; iterations: number }
  | { ok: false; reason: 'no-converge' | 'singular' }
