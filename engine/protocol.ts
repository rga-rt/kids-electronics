import type { Netlist, SolveResult } from './types'

export type ToWorker = { type: 'solve'; seq: number; netlist: Netlist }
export type FromWorker = { type: 'result'; seq: number; result: SolveResult }
