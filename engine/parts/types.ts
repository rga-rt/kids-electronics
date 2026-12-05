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

/** How one kind of part behaves electrically. */
export interface PartModel {
  pins: readonly string[]
  /** Stamps what does not depend on the solution (called once per solve). */
  linear?(p: NetPart, s: Stamper): void
  /** A fresh element per solve: it may keep state between iterations. */
  nonlinear?(p: NetPart): NonlinearElement
  /** The part's current, voltage and power, given the solved node voltages. */
  result(p: NetPart, v: (node: string) => number): PartResult
}

/** The node wired to a part's pin; throws if the part has no such pin. */
export const pinNode = (p: NetPart, pin: string): string => {
  const node = p.nodes[pin]
  if (node === undefined) throw new Error(`part ${p.id} (${p.kind}) has no pin "${pin}"`)
  return node
}
