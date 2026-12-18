import type { Netlist, SolveResult } from './types'

export type ToWorker =
  | { type: 'solve'; seq: number; netlist: Netlist }
  /** A circuit with a reactive part: the worker keeps the clock and streams `frame`s until a `solve` or a new `run`. */
  | { type: 'run'; seq: number; netlist: Netlist }
  | { type: 'discharge'; id: string }
  /** Jump the running circuit to where it settles (Transient.fastForward). Answered with one `jumped` frame, or nothing. */
  | { type: 'fastForward' }
  | { type: 'pause' }
  | { type: 'resume' }
export type FromWorker =
  | { type: 'result'; seq: number; result: SolveResult }
  /** `jumped`: the frame answers a fastForward. It is no time (`t` did not move) and never a flicker. */
  | { type: 'frame'; seq: number; result: SolveResult; t: number; flicker?: true; jumped?: true }
