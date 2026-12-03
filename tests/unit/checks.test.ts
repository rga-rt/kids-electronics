import { describe, it, expect } from 'vitest'
import { evaluate, findChecks, walkChecks } from '../../lib/checks'
import type { Check } from '../../content/schema'
import type { CircuitDoc } from '../../lib/circuit/doc'
import type { SolveResult } from '../../engine/types'
import { solve } from '../../engine/solve'
import { derive } from '../../engine/derive'
import { toNetlist } from '../../lib/circuit/doc'
import { bat, btn, controlParallel, healthy, lamp, led, loop, part, poppedHealth, res, sw, wire } from './fixtures/world1-docs'

const empty: CircuitDoc = { parts: [], wires: [] }

describe('evaluate: hasPart', () => {
  it('counts parts of a kind, popped ones included', () => {
    const doc = loop(bat(3), lamp('l1'), lamp('l2'))
    expect(evaluate({ type: 'hasPart', kind: 'lamp' }, doc, healthy)).toBe(true)
    expect(evaluate({ type: 'hasPart', kind: 'lamp', count: 2 }, doc, poppedHealth('l1'))).toBe(true)
    expect(evaluate({ type: 'hasPart', kind: 'lamp', count: 3 }, doc, healthy)).toBe(false)
    expect(evaluate({ type: 'hasPart', kind: 'resistor' }, doc, healthy)).toBe(false)
    expect(evaluate({ type: 'hasPart', kind: 'battery' }, empty, healthy)).toBe(false)
  })
})

describe('evaluate: lit', () => {
  it('is true for a lamp in a closed loop and false when the loop is open', () => {
    expect(evaluate({ type: 'lit', kind: 'lamp' }, loop(bat(3), lamp('l1')), healthy)).toBe(true)
    const open = loop(bat(3), lamp('l1'))
    open.wires.pop()
    expect(evaluate({ type: 'lit', kind: 'lamp' }, open, healthy)).toBe(false)
  })

  it('respects count, min and max', () => {
    const series = loop(bat(3), lamp('l1'), lamp('l2'))
    expect(evaluate({ type: 'lit', kind: 'lamp', count: 2, min: 0.15 }, series, healthy)).toBe(true)
    expect(evaluate({ type: 'lit', kind: 'lamp', count: 3 }, series, healthy)).toBe(false)
    expect(evaluate({ type: 'lit', kind: 'lamp', count: 2, min: 0.9 }, series, healthy)).toBe(false)
    const bright = loop(bat(9), res(330), led())
    expect(evaluate({ type: 'lit', kind: 'led', max: 0.5 }, bright, healthy)).toBe(false)
    expect(evaluate({ type: 'lit', kind: 'led', max: 0.5 }, loop(bat(9), res(1000), led()), healthy)).toBe(true)
  })

  it('never counts popped parts', () => {
    expect(evaluate({ type: 'lit', kind: 'led' }, loop(bat(9), res(330), led()), poppedHealth('led'))).toBe(false)
  })
})

describe('evaluate: popped', () => {
  it('is true only when a part of that kind is popped', () => {
    const doc = loop(bat(9), led())
    expect(evaluate({ type: 'popped', kind: 'led' }, doc, healthy)).toBe(false)
    expect(evaluate({ type: 'popped', kind: 'led' }, doc, poppedHealth('led'))).toBe(true)
    expect(evaluate({ type: 'popped', kind: 'lamp' }, doc, poppedHealth('led'))).toBe(false)
  })
})

describe('evaluate: controls', () => {
  it('passes for a switch in series, whatever its current position', () => {
    const doc = loop(bat(3), sw(), lamp('l1'))
    expect(evaluate({ type: 'controls', control: 'switch', kind: 'lamp' }, doc, healthy)).toBe(true)
    doc.parts[1]!.params.closed = true
    expect(evaluate({ type: 'controls', control: 'switch', kind: 'lamp' }, doc, healthy)).toBe(true)
  })

  it('fails when the switch is bypassed by a wire', () => {
    const doc = loop(bat(3), sw(), lamp('l1'))
    doc.wires.push(wire('sw:a', 'sw:b'))
    expect(evaluate({ type: 'controls', control: 'switch', kind: 'lamp' }, doc, healthy)).toBe(false)
  })

  it('fails when the switch sits on a branch that misses one of the lamps', () => {
    // Battery → lamp l1 directly; switch → lamp l2 in parallel. Opening the switch leaves l1 lit.
    const b = bat(3)
    const doc: CircuitDoc = {
      parts: [b, sw(), lamp('l1'), lamp('l2')],
      wires: [wire('bat:a', 'l1:a'), wire('l1:b', 'bat:b'), wire('bat:a', 'sw:a'), wire('sw:b', 'l2:a'), wire('l2:b', 'bat:b')],
    }
    expect(evaluate({ type: 'controls', control: 'switch', kind: 'lamp', count: 2 }, doc, healthy)).toBe(false)
  })

  it('needs the control to exist and enough lights lit when closed', () => {
    expect(evaluate({ type: 'controls', control: 'switch', kind: 'lamp' }, loop(bat(3), lamp('l1')), healthy)).toBe(false)
    expect(evaluate({ type: 'controls', control: 'button', kind: 'lamp', count: 2 }, loop(bat(3), btn(), lamp('l1')), healthy)).toBe(false)
    expect(evaluate({ type: 'controls', control: 'button', kind: 'lamp', count: 2 }, controlParallel(btn()), healthy)).toBe(true)
  })

  it('does not confuse a switch with a button', () => {
    expect(evaluate({ type: 'controls', control: 'switch', kind: 'lamp' }, loop(bat(3), btn(), lamp('l1')), healthy)).toBe(false)
  })
})

describe('evaluate: reversed', () => {
  const flipped = (): CircuitDoc => ({ parts: [bat(9), led()], wires: [wire('bat:a', 'led:b'), wire('led:a', 'bat:b')] })

  it('is true for an LED wired backwards in a closed loop', () => {
    expect(evaluate({ type: 'reversed', kind: 'led' }, flipped(), healthy)).toBe(true)
    const viaResistor: CircuitDoc = {
      parts: [bat(3), res(330), led()],
      wires: [wire('bat:a', 'r:a'), wire('r:b', 'led:b'), wire('led:a', 'bat:b')],
    }
    expect(evaluate({ type: 'reversed', kind: 'led' }, viaResistor, healthy)).toBe(true)
  })

  it('is false for a forward LED, a popped LED, or an open loop', () => {
    expect(evaluate({ type: 'reversed', kind: 'led' }, loop(bat(9), res(330), led()), healthy)).toBe(false)
    expect(evaluate({ type: 'reversed', kind: 'led' }, flipped(), poppedHealth('led'))).toBe(false)
    // Only the + wire is connected to the cathode; the anode floats.
    for (const doc of [
      { parts: [bat(9), led()], wires: [wire('bat:a', 'led:b')] },
      { parts: [bat(9), led()], wires: [wire('led:a', 'bat:b')] },
      { parts: [bat(9), led(), sw()], wires: [wire('bat:a', 'led:b'), wire('led:a', 'sw:a'), wire('sw:b', 'bat:b')] },
    ] as CircuitDoc[]) {
      expect(evaluate({ type: 'reversed', kind: 'led' }, doc, healthy)).toBe(false)
    }
  })
})

describe('evaluate: allOf', () => {
  it('needs every sub-check', () => {
    const doc = loop(bat(9), res(330), led())
    const check: Check = { type: 'allOf', checks: [{ type: 'lit', kind: 'led' }, { type: 'hasPart', kind: 'resistor' }] }
    expect(evaluate(check, doc, healthy)).toBe(true)
    expect(evaluate({ type: 'allOf', checks: [...check.checks, { type: 'hasPart', kind: 'lamp' }] }, doc, healthy)).toBe(false)
  })
})

describe('evaluate: purity', () => {
  it('never mutates the doc or the health record', () => {
    const docs = [loop(bat(3), sw(), lamp('l1')), controlParallel(btn()), loop(bat(9), led()), loop(bat(9), res(330), led())]
    const checks: Check[] = [
      { type: 'controls', control: 'switch', kind: 'lamp' },
      { type: 'controls', control: 'button', kind: 'lamp', count: 2 },
      { type: 'reversed', kind: 'led' },
      { type: 'allOf', checks: [{ type: 'lit', kind: 'led' }, { type: 'popped', kind: 'led' }, { type: 'hasPart', kind: 'resistor' }] },
    ]
    for (const doc of docs) {
      for (const health of [healthy, poppedHealth('led')]) {
        const docBefore = structuredClone(doc)
        const healthBefore = structuredClone(health)
        for (const check of checks) evaluate(check, doc, health)
        expect(doc).toEqual(docBefore)
        expect(health).toEqual(healthBefore)
      }
    }
  })
})

describe('fixtures sanity', () => {
  it('a 9 V LED with no resistor is overloaded (it would pop)', () => {
    const doc = loop(bat(9), led())
    const net = toNetlist(doc, healthy)
    const r = solve(net)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(derive(net.parts.find((p) => p.id === 'led')!, r.parts.led!).overloaded).toBe(true)
  })

  it('a 330 ohm resistor keeps the 9 V LED safe', () => {
    const net = toNetlist(loop(bat(9), res(330), led()), healthy)
    const r = solve(net)
    if (!r.ok) throw new Error('no solve')
    expect(derive(net.parts.find((p) => p.id === 'led')!, r.parts.led!).overloaded).toBe(false)
  })

  it('part() builds placed parts', () => {
    expect(part('x', 'lamp').params).toEqual({})
  })
})

describe('walkChecks / findChecks', () => {
  const tree: Check = {
    type: 'allOf',
    checks: [
      { type: 'lit', kind: 'led' },
      { type: 'allOf', checks: [{ type: 'popped', kind: 'lamp' }, { type: 'controls', control: 'switch', kind: 'led' }] },
      { type: 'popped', kind: 'led' },
    ],
  }
  it('walks depth-first, root first', () => {
    expect(walkChecks(tree).map((c) => c.type)).toEqual(['allOf', 'lit', 'allOf', 'popped', 'controls', 'popped'])
    expect(walkChecks(null)).toEqual([])
  })
  it('finds every check of a type, in order', () => {
    expect(findChecks(tree, 'popped').map((c) => c.kind)).toEqual(['lamp', 'led'])
    expect(findChecks(tree, 'controls')).toHaveLength(1)
    expect(findChecks(tree, 'reversed')).toEqual([])
    expect(findChecks({ type: 'lit', kind: 'lamp' }, 'lit')).toEqual([{ type: 'lit', kind: 'lamp' }])
    expect(findChecks(undefined, 'lit')).toEqual([])
  })
})

describe('evaluate with a known result', () => {
  it('gives the same answer as solving, for every check and circuit', () => {
    const flipped: CircuitDoc = { parts: [bat(9), led()], wires: [wire('bat:a', 'led:b'), wire('led:a', 'bat:b')] }
    const closedSw = loop(bat(3), { ...sw(), params: { closed: true } }, lamp('l1'))
    const docs = [loop(bat(3), sw(), lamp('l1')), closedSw, controlParallel(btn()), loop(bat(9), led()), loop(bat(9), res(330), led()), flipped]
    const checks: Check[] = [
      { type: 'lit', kind: 'lamp' },
      { type: 'lit', kind: 'led', min: 0.5 },
      { type: 'controls', control: 'switch', kind: 'lamp' },
      { type: 'controls', control: 'button', kind: 'lamp', count: 2 },
      { type: 'reversed', kind: 'led' },
      { type: 'allOf', checks: [{ type: 'lit', kind: 'led' }, { type: 'hasPart', kind: 'resistor' }] },
    ]
    for (const doc of docs) {
      for (const health of [healthy, poppedHealth('led')]) {
        const result = solve(toNetlist(doc, health))
        for (const check of checks) expect(evaluate(check, doc, health, result)).toBe(evaluate(check, doc, health))
      }
    }
  })

  it('uses the known result instead of solving again', () => {
    const doc = loop(bat(3), lamp('l1'))
    const dark: SolveResult = { ok: true, iterations: 1, parts: Object.fromEntries(toNetlist(doc, healthy).parts.map((p) => [p.id, { current: 0, voltage: 0, power: 0 }])) }
    expect(evaluate({ type: 'lit', kind: 'lamp' }, doc, healthy)).toBe(true)
    expect(evaluate({ type: 'lit', kind: 'lamp' }, doc, healthy, dark)).toBe(false)
  })

  it('ignores a result that is not ok', () => {
    const doc = loop(bat(3), lamp('l1'))
    expect(evaluate({ type: 'lit', kind: 'lamp' }, doc, healthy, { ok: false, reason: 'no-converge' })).toBe(true)
  })
})
