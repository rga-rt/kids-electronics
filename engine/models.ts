import type { BatteryVoltage, NetPart } from './types'

export const BATTERY_R_INT: Record<BatteryVoltage, number> = { 1.5: 0.5, 3: 1, 9: 2 } // ohms
export const WIRE_R = 1e-3 // wires and closed switches/buttons
export const LAMP_R = 10 // ohms, rated 0.9 W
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
