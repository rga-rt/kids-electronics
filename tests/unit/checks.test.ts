import { describe, it, expect } from 'vitest'
import { activeCount } from '../../lib/controlTest'
import { evaluate, findChecks, walkChecks } from '../../lib/checks'
import type { Check } from '../../content/schema'
import type { CircuitDoc } from '../../lib/circuit/doc'
import type { SolveResult } from '../../engine/types'
import { solve } from '../../engine/solve'
import { derive } from '../../engine/derive'
import { toNetlist } from '../../lib/circuit/doc'
import { bat, btn, controlParallel, healthy, lamp, led, loop, part, poppedHealth, res, sw, wire } from './fixtures/world1-docs'
import { SOLUTIONS_2, buzzer, knob, motor, rheo, switchedMotor } from './fixtures/world2-docs'
import { npnMotor, sensorLed, transistorLed, w3 } from './fixtures/world3-docs'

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

describe('evaluate: reversed beside a counter, through a closed contact', () => {
  // Q0 (lit) and Q1 (off) LEDs share one 330 Ω; Q1's LED sits behind a button (or a switch), its off anode reads reversed volts.
  const behind = (closed: boolean, backwards = false, control: 'button' | 'switch' | 'touch' = 'button') =>
    w3(
      [bat(9), part('n', 'counter4017'), part('bt', control, { closed }), part('l0', 'led', { color: 'red' }), part('l1', 'led', { color: 'red' }), part('rl', 'resistor', { ohms: 330 })],
      [
        ['bat:a', 'n:vcc'], ['bat:b', 'n:gnd'], ['n:rst', 'bat:b'], ['rl:b', 'bat:b'],
        ...(backwards ? [] : [['n:q0', 'l0:a'], ['l0:b', 'rl:a']]),
        ...(backwards
          ? [['n:q0', 'bt:a'], ['bt:b', 'l1:b'], ['l1:a', 'rl:a']] // the lit Q0 drives the cathode
          : [['n:q1', 'bt:a'], ['bt:b', 'l1:a'], ['l1:b', 'rl:a']]),
      ] as Array<[never, never]>,
    )
  const rev = (doc: CircuitDoc) => evaluate({ type: 'reversed', kind: 'led' }, doc, healthy)

  it.each(['button', 'switch', 'touch'] as const)('an LED behind a closed %s on a counter output is not reversed', (control) => {
    const doc = behind(true, false, control)
    // The case only counts if the LED does read reversed volts, enough of them for the check to look at it.
    const res = solve(toNetlist(doc, healthy))
    expect(res.ok && res.parts.l1!.voltage).toBeLessThan(-0.5)
    expect(rev(doc)).toBe(false)
  })
  it('an LED behind an open button is not reversed either', () => expect(rev(behind(false))).toBe(false))
  it('an LED really backwards behind the closed button is still reported', () => expect(rev(behind(true, true))).toBe(true))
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
    const dark: SolveResult = { ok: true, iterations: 1, nodes: {}, islands: {}, parts: Object.fromEntries(toNetlist(doc, healthy).parts.map((p) => [p.id, { current: 0, voltage: 0, power: 0 }])) }
    expect(evaluate({ type: 'lit', kind: 'lamp' }, doc, healthy)).toBe(true)
    expect(evaluate({ type: 'lit', kind: 'lamp' }, doc, healthy, dark)).toBe(false)
  })

  it('ignores a result that is not ok', () => {
    const doc = loop(bat(3), lamp('l1'))
    expect(evaluate({ type: 'lit', kind: 'lamp' }, doc, healthy, { ok: false, reason: 'no-converge' })).toBe(true)
  })
})

describe('World 2 checks', () => {
  const at = (doc: CircuitDoc, id: string, params: Record<string, unknown>): CircuitDoc => ({
    ...doc,
    parts: doc.parts.map((p) => (p.id === id ? { ...p, params: { ...p.params, ...params } } : p)),
  })
  /** The level of part `id` with every knob at `position`. */
  const levelAt = (doc: CircuitDoc, id: string, position: number) => {
    const net = toNetlist({ ...doc, parts: doc.parts.map((p) => (p.kind === 'knob' ? { ...p, params: { ...p.params, position } } : p)) }, healthy)
    const r = solve(net)
    if (!r.ok) throw new Error('no solve')
    return derive(net.parts.find((p) => p.id === id)!, r.parts[id]!).lit
  }

  describe('knobControls', () => {
    it('led: passes for 1 kΩ + 330 Ω + 1 LED (spread 0.66), fails with the 50 Ω knob', () => {
      const doc = SOLUTIONS_2['w2-p1'].guided()
      expect(levelAt(doc, 'led', 0.05)).toBeCloseTo(0.94, 1)
      expect(levelAt(doc, 'led', 0.95)).toBeCloseTo(0.28, 1)
      expect(evaluate({ type: 'knobControls', kind: 'led' }, doc, healthy)).toBe(true)
      expect(evaluate({ type: 'knobControls', kind: 'led' }, rheo(bat(9), knob(50), [res(330), led()]), healthy)).toBe(false)
    })

    it('led count 2 spread 0.3: passes with two LEDs in series (spread 0.49), which miss the default spread', () => {
      const doc = SOLUTIONS_2['w2-p1'].challenge()
      expect(levelAt(doc, 'l1', 0.05) - levelAt(doc, 'l1', 0.95)).toBeCloseTo(0.49, 1)
      expect(evaluate({ type: 'knobControls', kind: 'led', count: 2, spread: 0.3 }, doc, healthy)).toBe(true)
      expect(evaluate({ type: 'knobControls', kind: 'led', count: 2 }, doc, healthy)).toBe(false)
      expect(evaluate({ type: 'knobControls', kind: 'led', count: 3, spread: 0.3 }, doc, healthy)).toBe(false)
    })

    it('motor: passes with the 50 Ω knob (1.0 / 0.25), fails with the 1 kΩ knob', () => {
      const doc = SOLUTIONS_2['w2-p6'].guided()
      expect(levelAt(doc, 'm', 0.05)).toBeCloseTo(1, 1)
      expect(levelAt(doc, 'm', 0.95)).toBeCloseTo(0.25, 1)
      expect(evaluate({ type: 'knobControls', kind: 'motor' }, doc, healthy)).toBe(true)
      expect(evaluate({ type: 'knobControls', kind: 'motor' }, rheo(bat(9), knob(1000), [motor()]), healthy)).toBe(false)
    })

    it('fails without a knob, with the knob out of the loop, or with the loop open', () => {
      expect(evaluate({ type: 'knobControls', kind: 'led' }, loop(bat(9), res(330), led()), healthy)).toBe(false)
      const bystander = loop(bat(9), res(330), led())
      bystander.parts.push(knob(1000))
      expect(evaluate({ type: 'knobControls', kind: 'led' }, bystander, healthy)).toBe(false)
      const open = SOLUTIONS_2['w2-p6'].challenge()
      expect(evaluate({ type: 'knobControls', kind: 'motor' }, open, healthy)).toBe(true)
      expect(evaluate({ type: 'knobControls', kind: 'motor' }, at(open, 'sw', { closed: false }), healthy)).toBe(false)
    })

    it('does not care where the knob is turned right now', () => {
      for (const position of [0, 0.3, 1]) {
        expect(evaluate({ type: 'knobControls', kind: 'motor' }, at(SOLUTIONS_2['w2-p6'].guided(), 'k', { position }), healthy)).toBe(true)
      }
    })
  })

  describe('launched', () => {
    it('is true at 9 V straight on the motor and false at 3 V', () => {
      expect(evaluate({ type: 'launched' }, SOLUTIONS_2['w2-p5'].challenge(), healthy)).toBe(true)
      expect(evaluate({ type: 'launched' }, SOLUTIONS_2['w2-p5'].guided(), healthy)).toBe(false)
      expect(evaluate({ type: 'launched' }, loop(bat(9), lamp('l1')), healthy)).toBe(false)
    })
  })

  describe('spins', () => {
    it('follows the motor orientation, and neither direction passes with the switch open', () => {
      const fwd = switchedMotor(3, 'forward')
      const back = switchedMotor(3, 'backward')
      expect(evaluate({ type: 'spins', direction: 'forward' }, fwd, healthy)).toBe(true)
      expect(evaluate({ type: 'spins', direction: 'backward' }, fwd, healthy)).toBe(false)
      expect(evaluate({ type: 'spins', direction: 'backward' }, back, healthy)).toBe(true)
      expect(evaluate({ type: 'spins', direction: 'forward' }, back, healthy)).toBe(false)
      for (const dir of ['forward', 'backward'] as const) {
        expect(evaluate({ type: 'spins', direction: dir }, switchedMotor(3, 'forward', false), healthy)).toBe(false)
        expect(evaluate({ type: 'spins', direction: dir }, switchedMotor(3, 'backward', false), healthy)).toBe(false)
      }
      expect(evaluate({ type: 'spins', direction: 'forward', count: 2 }, fwd, healthy)).toBe(false)
    })
  })

  describe('output kinds in lit, controls and popped', () => {
    it('controls button buzzer passes for a button-buzzer doorbell, not for a buzzer always on', () => {
      expect(evaluate({ type: 'controls', control: 'button', kind: 'buzzer' }, SOLUTIONS_2['w2-p3'].guided(), healthy)).toBe(true)
      expect(evaluate({ type: 'controls', control: 'button', kind: 'buzzer' }, loop(bat(9), buzzer()), healthy)).toBe(false)
    })

    it('the doorbell with a light passes both controls checks together', () => {
      const both: Check = { type: 'allOf', checks: [{ type: 'controls', control: 'button', kind: 'buzzer' }, { type: 'controls', control: 'button', kind: 'lamp' }] }
      expect(evaluate(both, SOLUTIONS_2['w2-p3'].challenge(), healthy)).toBe(true)
      expect(evaluate(both, SOLUTIONS_2['w2-p3'].guided(), healthy)).toBe(false)
    })

    it('controls switch motor: a switched motor (the open switch stops it dead)', () => {
      expect(evaluate({ type: 'controls', control: 'switch', kind: 'motor' }, switchedMotor(3, 'forward', false), healthy)).toBe(true)
    })

    it('lit motor: a motor on 3 V spins', () => {
      expect(evaluate({ type: 'lit', kind: 'motor' }, SOLUTIONS_2['w2-p5'].guided(), healthy)).toBe(true)
      expect(evaluate({ type: 'lit', kind: 'buzzer' }, SOLUTIONS_2['w2-p5'].guided(), healthy)).toBe(false)
    })
  })

  it('every World 2 solution meets its goal from spec §5.4', () => {
    const goals: Record<keyof typeof SOLUTIONS_2, [Check, Check]> = {
      'w2-p1': [{ type: 'knobControls', kind: 'led' }, { type: 'knobControls', kind: 'led', count: 2, spread: 0.3 }],
      'w2-p2': [{ type: 'lit', kind: 'lamp', count: 2, max: 0.4 }, { type: 'lit', kind: 'lamp', count: 2, min: 0.6 }],
      'w2-p3': [
        { type: 'controls', control: 'button', kind: 'buzzer' },
        { type: 'allOf', checks: [{ type: 'controls', control: 'button', kind: 'buzzer' }, { type: 'controls', control: 'button', kind: 'lamp' }] },
      ],
      'w2-p4': [
        { type: 'allOf', checks: [{ type: 'controls', control: 'switch', kind: 'motor' }, { type: 'spins', direction: 'forward' }] },
        { type: 'spins', direction: 'backward' },
      ],
      'w2-p5': [{ type: 'lit', kind: 'motor' }, { type: 'launched' }],
      'w2-p6': [
        { type: 'knobControls', kind: 'motor' },
        { type: 'allOf', checks: [{ type: 'knobControls', kind: 'motor' }, { type: 'controls', control: 'switch', kind: 'motor' }] },
      ],
    }
    for (const [id, [g, c]] of Object.entries(goals) as Array<[keyof typeof SOLUTIONS_2, [Check, Check]]>) {
      expect(evaluate(g, SOLUTIONS_2[id].guided(), healthy), `${id} guided`).toBe(true)
      expect(evaluate(c, SOLUTIONS_2[id].challenge(), healthy), `${id} challenge`).toBe(true)
    }
  })

  it('evaluate never mutates the doc, knob positions and control states included', () => {
    const docs = [SOLUTIONS_2['w2-p6'].challenge(), SOLUTIONS_2['w2-p1'].challenge(), SOLUTIONS_2['w2-p3'].challenge(), switchedMotor(9, 'backward', false)]
    const checks: Check[] = [
      { type: 'knobControls', kind: 'motor' },
      { type: 'knobControls', kind: 'led', count: 2, spread: 0.3 },
      { type: 'launched' },
      { type: 'spins', direction: 'backward' },
      { type: 'controls', control: 'switch', kind: 'motor' },
      { type: 'allOf', checks: [{ type: 'controls', control: 'button', kind: 'buzzer' }, { type: 'knobControls', kind: 'buzzer' }] },
    ]
    for (const doc of docs) {
      const before = structuredClone(doc)
      for (const c of checks) evaluate(c, doc, healthy)
      expect(doc).toEqual(before)
    }
  })

  it('gives the same answer with a known result as when solving', () => {
    const docs = [SOLUTIONS_2['w2-p6'].challenge(), SOLUTIONS_2['w2-p5'].challenge(), switchedMotor(3, 'backward'), SOLUTIONS_2['w2-p3'].challenge()]
    const checks: Check[] = [
      { type: 'knobControls', kind: 'motor' },
      { type: 'launched' },
      { type: 'spins', direction: 'backward' },
      { type: 'controls', control: 'button', kind: 'buzzer' },
    ]
    for (const doc of docs) {
      const result = solve(toNetlist(doc, healthy))
      for (const c of checks) expect(evaluate(c, doc, healthy, result)).toBe(evaluate(c, doc, healthy))
    }
  })
})

describe('evaluate: controls min and responds', () => {
  const motorLevel = (baseOhms: number) => {
    const net = toNetlist(npnMotor(baseOhms), healthy)
    const res = solve(net)
    if (!res.ok) throw new Error('no solve')
    const m = net.parts.find((p) => p.id === 'm')!
    return derive(m, res.parts.m!).lit
  }
  const push = (min?: number): Check => ({ type: 'controls', control: 'button', kind: 'motor', ...(min === undefined ? {} : { min }) })

  it('a motor at 1 kΩ spins strongly, at 10 kΩ barely', () => {
    expect(motorLevel(1000)).toBeGreaterThanOrEqual(0.5)
    expect(motorLevel(10000)).toBeLessThan(0.5)
  })

  it('controls min: 1 kΩ passes 0.5, 10 kΩ fails it but passes the default', () => {
    expect(evaluate(push(0.5), npnMotor(1000), healthy)).toBe(true)
    expect(evaluate(push(0.5), npnMotor(10000), healthy)).toBe(false)
    expect(evaluate(push(), npnMotor(10000), healthy)).toBe(true)
  })

  const ldrDoc = (light = 1) => sensorLed(part('s', 'ldr', { light }))
  const touchDoc = () => transistorLed('touch')
  const reedDoc = () => transistorLed('reed')
  const r = (to: 'light' | 'dark' | 'magnetAway' | 'touch'): Check => ({ type: 'responds', to, kind: 'led' })
  // 330 Ω + sensor: a light sensor in the dark still passes some current, so the "always on" nets use a wire instead.
  const always = (): CircuitDoc => loop(bat(9), part('r', 'resistor', { ohms: 330 }), led())

  it('responds light: an LED in series with a light sensor follows the light, not the dark', () => {
    expect(evaluate(r('light'), ldrDoc(), healthy)).toBe(true)
    expect(evaluate(r('dark'), ldrDoc(), healthy)).toBe(false)
  })

  it('responds touch: lit when held, off when not', () => {
    expect(evaluate(r('touch'), touchDoc(), healthy)).toBe(true)
  })

  it('responds magnetAway: lit when the magnet is away, off when it is near', () => {
    expect(evaluate(r('magnetAway'), reedDoc(), healthy)).toBe(true)
    expect(evaluate(r('touch'), reedDoc(), healthy)).toBe(false)
  })

  const dimmer = (light: number) => {
    const d = transistorLed('ldr')
    return { ...d, parts: d.parts.map((p) => (p.id === 's' ? { ...p, params: { light } } : p)) }
  }
  it('responds dark: a sensor shunting the base lights the LED in the dark, not in the light', () => {
    expect(evaluate(r('dark'), dimmer(1), healthy)).toBe(true)
    expect(evaluate(r('light'), dimmer(1), healthy)).toBe(false)
  })

  it('each variant is false for the other sensors circuits', () => {
    expect(evaluate(r('touch'), reedDoc(), healthy)).toBe(false)
    expect(evaluate(r('magnetAway'), touchDoc(), healthy)).toBe(false)
    expect(evaluate(r('dark'), ldrDoc(), healthy)).toBe(false)
    expect(evaluate(r('light'), dimmer(1), healthy)).toBe(false)
  })

  it('is false for an always-on output with the sensor part present but unconnected, and without the part', () => {
    const sensors = { light: 'ldr', dark: 'ldr', magnetAway: 'reed', touch: 'touch' } as const
    for (const to of ['light', 'dark', 'magnetAway', 'touch'] as const) {
      const on = { ...always(), parts: [...always().parts, part('s', sensors[to])] }
      expect(evaluate(r(to), on, healthy)).toBe(false)
      expect(evaluate(r(to), always(), healthy)).toBe(false)
      expect(evaluate(r(to), { parts: [], wires: [] }, healthy)).toBe(false)
    }
  })

  it('controls min: an output between LIT_MIN and min counts as off for the hand test', () => {
    const net = toNetlist(npnMotor(10000), healthy)
    const result = solve(net)
    expect(activeCount(net, result, 'motor')).toBe(1)
    expect(activeCount(net, result, 'motor', 0.5)).toBe(0)
  })

  it('does not change the doc', () => {
    const doc = touchDoc()
    const before = JSON.stringify(doc)
    evaluate(r('touch'), doc, healthy)
    expect(JSON.stringify(doc)).toBe(before)
  })
})
