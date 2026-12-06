import type { PartModel } from './types'

/** A magnet has no pins and takes no part in the circuit: it is never in the netlist (toNetlist skips it). It only closes reeds near it. */
export const magnet: PartModel = {
  pins: [],
  result: () => ({ current: 0, voltage: 0, power: 0 }),
}
