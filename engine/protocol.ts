import type { Netlist, SolveResult } from './types'

export type ToWorker =
  | { type: 'solve'; seq: number; netlist: Netlist }
  /** A circuit with a reactive part: the worker keeps the clock and streams `frame`s until a `solve` or a new `run`. */
  | { type: 'run'; seq: number; netlist: Netlist }
  | { type: 'discharge'; id: string }
  | { type: 'pause' }
  | { type: 'resume' }
export type FromWorker =
  | { type: 'result'; seq: number; result: SolveResult }
  | { type: 'frame'; seq: number; result: SolveResult; t: number; flicker?: true }
