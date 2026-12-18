import type { NetPart, PartResult } from '../types'

/** What a part can add to the system of equations, in node ids. */
export interface Stamper {
  g(a: string, b: string, siemens: number): void // conductance between two node ids
  i(from: string, to: string, amps: number): void // ideal current source pushing `amps` out of `to`, back in at `from`
  /** Voltage-controlled current source: `siemens × (v(cp) − v(cn))` flows through it from `from` to `to`. */
  vccs(from: string, to: string, cp: string, cn: string, siemens: number): void
}

/** One part's nonlinear companion model: re-stamped on every Newton iteration from the latest node voltages. */
export interface NonlinearElement {
  stamp(v: (node: string) => number, s: Stamper): boolean // true when limiting was applied
}

/**
 * A part that remembers something between time steps (backward Euler). `S` is its state, kept per part id.
 * `stamp` adds its companion model for one step of `h` seconds; `next` returns the state after the step, given the
 * solved node voltages; `result` reports the part during the step.
 */
export interface ReactiveHook<S> {
  /**
   * The state is discrete, not a continuous quantity: a change of it is a flip, and flips are counted (a capacitor's volts never are).
   * `true` counts any change (a 555's latch, 0 or 1); a function says whether two states count as a flip, for a state that
   * carries memory which is not itself a flip (a counter's clock level, and its return to 0 after a one-step reset).
   */
  discrete?: true | ((a: S, b: S) => boolean)
  init(p: NetPart): S
  stamp(p: NetPart, s: Stamper, h: number, state: S): void
  next(p: NetPart, v: (node: string) => number, h: number, state: S): S
  result(p: NetPart, v: (node: string) => number, h: number, state: S): PartResult
}

/** How one kind of part behaves electrically. */
export interface PartModel {
  pins: readonly string[]
  /** Stamps what does not depend on the solution (called once per solve). */
  linear?(p: NetPart, s: Stamper): void
  /** A fresh element per solve: it may keep state between iterations. */
  nonlinear?(p: NetPart): NonlinearElement
  /** The part's current, voltage and power, given the solved node voltages. */
  result(p: NetPart, v: (node: string) => number): PartResult
  /** Present on parts with memory: how they step through time. */
  reactive?: ReactiveHook<any>
}

/** The node wired to a part's pin; throws if the part has no such pin. */
export const pinNode = (p: NetPart, pin: string): string => {
  const node = p.nodes[pin]
  if (node === undefined) throw new Error(`part ${p.id} (${p.kind}) has no pin "${pin}"`)
  return node
}
