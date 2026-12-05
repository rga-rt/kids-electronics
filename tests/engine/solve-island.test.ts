import { describe, it, expect } from 'vitest'
import { solve } from '../../engine/solve'
import { buildTopology } from '../../engine/topology'
import type { BatteryVoltage, NetPart, Netlist } from '../../engine/types'

// Netlists built the way lib/circuit/doc.ts toNetlist builds them: each pin is node `<id>:<pin>`
// and each wire is a part joining two pin nodes.
const battery = (id: string, voltage: BatteryVoltage): NetPart => ({ id, kind: 'battery', nodes: { a: `${id}:a`, b: `${id}:b` }, params: { voltage } })
const led = (id: string): NetPart => ({ id, kind: 'led', nodes: { a: `${id}:a`, b: `${id}:b` }, params: { color: 'red' } })
const resistor = (id: string, ohms: number): NetPart => ({ id, kind: 'resistor', nodes: { a: `${id}:a`, b: `${id}:b` }, params: { ohms } })
const wire = (id: string, a: string, b: string): NetPart => ({ id, kind: 'wire', nodes: { a, b }, params: {} })

/** A battery with only an LED's cathode wired to its − pin (a kid halfway through wiring). */
const halfWired = (bat: string, l: string, v: BatteryVoltage): Netlist => ({
  parts: [battery(bat, v), led(l), wire('w1', `${bat}:b`, `${l}:b`)],
})

/** bat+ → L1 anode, L1 cathode → L2 cathode, L2 anode → 330 Ω → bat− (the second LED put in backwards). */
const opposedLeds = (bat: string, l1: string, l2: string, r: string): Netlist => ({
  parts: [
    battery(bat, 3),
    led(l1),
    led(l2),
    resistor(r, 330),
    wire('w1', `${bat}:a`, `${l1}:a`),
    wire('w2', `${l1}:b`, `${l2}:b`),
    wire('w3', `${l2}:a`, `${r}:a`),
    wire('w4', `${r}:b`, `${bat}:b`),
  ],
})

const ID_ORDERS: [string, string][] = [
  ['f1', 'a1'],
  ['a1', 'f1'],
  ['p1', 'p2'],
  ['z9', 'b0'],
]

describe('islands whose smallest node floats', () => {
  for (const v of [3, 9] as const) {
    for (const [bat, l] of ID_ORDERS) {
      it(`half-wired LED at ${v} V (battery ${bat}, LED ${l}) converges with no current`, () => {
        const r = solve(halfWired(bat, l, v))
        if (!r.ok) throw new Error('solve failed: ' + r.reason)
        expect(Math.abs(r.parts[l].current)).toBeLessThan(1e-9)
        expect(Math.abs(r.parts[bat].current)).toBeLessThan(1e-9)
        expect(Number.isFinite(r.parts[l].voltage)).toBe(true)
      })
    }
  }

  const ORDERS: [string, string, string, string][] = [
    ['b', 'L1', 'L2', 'R'],
    ['f1', 'a1', 'c1', 'd1'],
    ['z1', 'a1', 'b1', 'c1'],
    ['a1', 'z1', 'y1', 'x1'],
  ]
  for (const ids of ORDERS) {
    it(`opposed series LEDs (${ids.join(', ')}) converge with only leakage`, () => {
      const r = solve(opposedLeds(...ids))
      if (!r.ok) throw new Error('solve failed: ' + r.reason)
      const [bat, l1, l2, res] = ids
      for (const id of [bat, l1, l2, res]) expect(Math.abs(r.parts[id].current)).toBeLessThan(1e-6)
      // Nearly all of the battery shows up across the reversed LED.
      expect(r.parts[l2].voltage).toBeLessThan(-2)
    })
  }

  // Newton circles the two floating nodes here instead of settling: only the current test stops it.
  it('three LEDs in alternating directions converge with only leakage', () => {
    const parts: NetPart[] = [battery('b0', 1.5), resistor('r9', 10), led('l0'), led('l1'), led('l2')]
    parts.push(wire('w0', 'b0:a', 'l0:b'), wire('w1', 'l0:a', 'l1:a'), wire('w2', 'l1:b', 'l2:b'), wire('w3', 'l2:a', 'r9:a'), wire('w4', 'r9:b', 'b0:b'))
    const r = solve({ parts })
    if (!r.ok) throw new Error('solve failed: ' + r.reason)
    for (const p of parts) expect(Math.abs(r.parts[p.id].current)).toBeLessThan(1e-9)
  })

  it('uses a battery pin as the reference of an island that has one, whatever the ids', () => {
    for (const [bat, l] of ID_ORDERS) {
      const topo = buildTopology(halfWired(bat, l, 3))
      expect([...topo.refs]).toEqual([`${bat}:a`])
    }
  })
})
