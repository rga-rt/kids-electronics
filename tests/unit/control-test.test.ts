import { describe, it, expect } from 'vitest'
import {
  UNTESTED, UNTURNED, activeCount, closeControls, lookAt, observe, observeKnobs, testsIn, tested, turned,
  type KnobCheck, type Look,
} from '../../lib/controlTest'
import { evaluate } from '../../lib/checks'
import { SOLUTIONS_2, buzzer, knob, motor, rheo } from './fixtures/world2-docs'
import { npnMotor } from './fixtures/world3-docs'
import { bat, btn, loop, part } from './fixtures/world1-docs'
import { toNetlist } from '../../lib/circuit/doc'
import type { CircuitDoc } from '../../lib/circuit/doc'
import { solve } from '../../engine/solve'
import type { Check } from '../../content/schema'

const run = (steps: Array<[ok: boolean, lit: number | null]>, need = 1) =>
  steps.reduce((s, [ok, lit]) => observe(s, ok, lit, need), UNTESTED)

describe('control test bookkeeping', () => {
  it('starts untested', () => {
    expect(tested(UNTESTED)).toBe(false)
  })

  it('on, then off: tested', () => {
    expect(tested(run([[true, 1]]))).toBe(false)
    expect(tested(run([[true, 1], [true, 0]]))).toBe(true)
  })

  it('off, then on: tested (order does not matter)', () => {
    expect(tested(run([[true, 0]]))).toBe(false)
    expect(tested(run([[true, 0], [true, 2]], 2))).toBe(true)
  })

  it('needs at least `count` lights for "on"', () => {
    expect(run([[true, 1]], 2).sawOn).toBe(false)
    expect(tested(run([[true, 0], [true, 1]], 2))).toBe(false)
  })

  it('some but not all lights off is neither on nor off', () => {
    const s = run([[true, 1]], 2)
    expect(s).toEqual({ sawOn: false, sawOff: false })
  })

  it('resets when the structure breaks', () => {
    const s = run([[true, 1], [false, 0]])
    expect(s).toEqual(UNTESTED)
    expect(tested(run([[true, 1], [false, 0], [true, 0]]))).toBe(false)
    expect(tested(run([[true, 1], [false, 0], [true, 0], [true, 1]]))).toBe(true)
  })

  it('a missing result changes nothing', () => {
    expect(run([[true, 1], [true, null]])).toEqual({ sawOn: true, sawOff: false })
  })

  it('button: holding it down lights the lamp (on), letting go darkens it (off)', () => {
    const doc: CircuitDoc = {
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'btn', kind: 'button', x: 200, y: 0, rotation: 0, params: { closed: false } },
        { id: 'lamp', kind: 'lamp', x: 400, y: 0, rotation: 0, params: {} },
      ],
      wires: [
        { id: 'w1', from: 'bat:a', to: 'btn:a' },
        { id: 'w2', from: 'btn:b', to: 'lamp:a' },
        { id: 'w3', from: 'lamp:b', to: 'bat:b' },
      ],
    }
    const count = (d: CircuitDoc) => { const net = toNetlist(d, {}); return activeCount(net, solve(net), 'lamp') }
    const released = count(doc)
    const held = count({ ...doc, parts: doc.parts.map((p) => (p.id === 'btn' ? { ...p, params: { closed: true } } : p)) })
    expect(released).toBe(0)
    expect(held).toBe(1)
    expect(tested(run([[true, held], [true, released]]))).toBe(true)
  })

  it('activeCount is null without a usable result', () => {
    expect(activeCount({ parts: [] }, null, 'lamp')).toBeNull()
  })

  it('activeCount counts any output kind: a buzzing buzzer, a spinning motor', () => {
    const count = (d: CircuitDoc, kind: 'buzzer' | 'motor' | 'lamp') => { const net = toNetlist(d, {}); return activeCount(net, solve(net), kind) }
    expect(count(loop(bat(9), buzzer()), 'buzzer')).toBe(1)
    expect(count(loop(bat(3), motor()), 'motor')).toBe(1)
    expect(count(loop(bat(3), motor()), 'lamp')).toBe(0)
    expect(count({ parts: [bat(9), motor()], wires: [] }, 'motor')).toBe(0)
  })

  it('finds every test a goal asks for: its controls and knobControls checks, in order', () => {
    const c = { type: 'controls', control: 'switch', kind: 'lamp' } as const
    const b = { type: 'controls', control: 'button', kind: 'buzzer' } as const
    const k = { type: 'knobControls', kind: 'motor' } as const
    expect(testsIn(c)).toEqual([c])
    expect(testsIn({ type: 'allOf', checks: [{ type: 'hasPart', kind: 'lamp' }, c] })).toEqual([c])
    expect(testsIn({ type: 'allOf', checks: [b, c] })).toEqual([b, c])
    expect(testsIn({ type: 'allOf', checks: [k, c] })).toEqual([k, c])
    expect(testsIn({ type: 'lit', kind: 'lamp' })).toEqual([])
    expect(testsIn(null)).toEqual([])
  })
})

describe('knob test bookkeeping', () => {
  /** A motor run off the 50 Ω knob, with the knob at `position`. */
  const net = (position: number, id = 'k') => toNetlist(rheo(bat(9), knob(50, id, position), [motor()]), {})
  const look = (s: ReturnType<typeof observeKnobs>, position: number, structureOk = true, need = 1) => {
    const n = net(position)
    return observeKnobs(s, structureOk, n, solve(n), 'motor', need)
  }
  const sweep = (positions: number[], need = 1) => positions.reduce((s, p) => look(s, p, true, need), UNTURNED)

  it('starts unturned', () => {
    expect(turned(UNTURNED)).toBe(false)
  })

  it('turned once the knob has covered half its travel, either way', () => {
    expect(turned(sweep([0.5]))).toBe(false)
    expect(turned(sweep([0.5, 0.9]))).toBe(false)
    expect(turned(sweep([0.5, 0.9, 0.4]))).toBe(true)
    expect(turned(sweep([0.9, 0.1]))).toBe(true)
  })

  it('records nothing while fewer than `need` outputs are on', () => {
    expect(turned(sweep([0.05, 0.95], 2))).toBe(false)
    const dead = (p: number) => toNetlist({ parts: [bat(9), knob(50, 'k', p), motor()], wires: [] }, {})
    const s = [0.05, 0.95].reduce((st, p) => observeKnobs(st, true, dead(p), solve(dead(p)), 'motor', 1), UNTURNED)
    expect(turned(s)).toBe(false)
  })

  it('a missing result changes nothing', () => {
    const s = sweep([0.1])
    expect(observeKnobs(s, true, net(0.9), null, 'motor', 1)).toBe(s)
  })

  it('forgets everything when the structure breaks', () => {
    const s = look(sweep([0.1]), 0.9, false)
    expect(s).toEqual(UNTURNED)
    expect(turned(look(s, 0.9))).toBe(false)
  })

  it('a knob position that is not a number counts as the middle, like the engine', () => {
    const n = net(0.5)
    n.parts.find((p) => p.id === 'k')!.params.position = Number.NaN
    const s = observeKnobs(look(UNTURNED, 1), true, n, solve(n), 'motor', 1)
    expect(turned(s)).toBe(true)
  })

  it('tracks each knob on its own: two half turns on different knobs are not one full one', () => {
    const two = (p1: number, p2: number) => {
      const n = toNetlist(rheo(bat(9), knob(50, 'k1', p1), [motor()], [knob(50, 'k2', p2)]), {})
      // k2 sits in series before k1: battery + → k2 a, k2 b → k1 a. rheo wires `before` parts a→b.
      return n
    }
    const s = [two(0.2, 0.5), two(0.5, 0.2), two(0.45, 0.45)].reduce((st, n) => observeKnobs(st, true, n, solve(n), 'motor', 1), UNTURNED)
    expect(turned(s)).toBe(false)
    const n = two(0.8, 0.45)
    expect(turned(observeKnobs(s, true, n, solve(n), 'motor', 1))).toBe(true)
  })

  it('closeControls closes every switch and button on a copy', () => {
    const doc = loop(bat(3), btn(), part('sw', 'switch', { closed: false }), motor())
    const before = structuredClone(doc)
    const closed = closeControls(doc)
    expect(closed.parts.filter((p) => p.kind === 'switch' || p.kind === 'button').every((p) => p.params.closed === true)).toBe(true)
    expect(doc).toEqual(before)
  })
})

describe('lookAt: one test of a goal on the live circuit', () => {
  const lookOf = (doc: CircuitDoc): Look => {
    const net = toNetlist(doc, {})
    return { doc, health: {}, net, result: solve(net), evaluate }
  }

  it('controls: the structure is that check alone, so an allOf that is false while the switch is open still records "off"', () => {
    const ctl = { type: 'controls', control: 'switch', kind: 'motor' } as const
    const open = SOLUTIONS_2['w2-p4'].guided()
    open.parts.find((p) => p.id === 'sw')!.params.closed = false
    const off = lookAt(ctl, undefined, lookOf(open))
    expect(off).toMatchObject({ structure: true, passed: false, state: { sawOn: false, sawOff: true } })
    const on = lookAt(ctl, off.state, lookOf(SOLUTIONS_2['w2-p4'].guided()))
    expect(on).toMatchObject({ structure: true, passed: true })
  })

  it('knob: the structure is checked with every switch closed, so an open switch keeps what was seen', () => {
    const k: KnobCheck = { type: 'knobControls', kind: 'motor' }
    const doc = (position: number, closed: boolean) => {
      const d = SOLUTIONS_2['w2-p6'].challenge()
      for (const p of d.parts) {
        if (p.kind === 'knob') p.params.position = position
        if (p.kind === 'switch') p.params.closed = closed
      }
      return d
    }
    const a = lookAt(k, undefined, lookOf(doc(0.1, true)))
    expect(a).toMatchObject({ structure: true, passed: false })
    const b = lookAt(k, a.state, lookOf(doc(0.9, false))) // switch open: motor still, nothing recorded, nothing lost
    expect(b).toMatchObject({ structure: true, passed: false })
    const c = lookAt(k, b.state, lookOf(doc(0.9, true)))
    expect(c).toMatchObject({ structure: true, passed: true })
  })

  it('knob: a broken structure (the 1 kΩ knob on a motor) never passes, however far it turns', () => {
    const k: KnobCheck = { type: 'knobControls', kind: 'motor' }
    const doc = (position: number) => rheo(bat(9), knob(1000, 'k', position), [motor()])
    const s = [0, 1, 0].reduce<ReturnType<typeof lookAt> | undefined>((prev, p) => lookAt(k, prev?.state, lookOf(doc(p))), undefined)
    expect(s).toMatchObject({ structure: false, passed: false })
  })

  it('reuses a known answer for the structure when given', () => {
    const ctl = { type: 'controls', control: 'switch', kind: 'lamp' } as const
    const doc = loop(bat(3), part('sw', 'switch', { closed: true }))
    expect(lookAt(ctl, undefined, lookOf(doc), true).structure).toBe(true)
    expect(lookAt(ctl, undefined, lookOf(doc)).structure).toBe(false)
  })
})

describe('activeCount min and responds tests', () => {
  it('counts outputs at or above a custom min', () => {
    const net = toNetlist(npnMotor(10000), {})
    const result = solve(net)
    expect(activeCount(net, result, 'motor')).toBe(1)
    expect(activeCount(net, result, 'motor', 0.5)).toBe(0)
    expect(activeCount(net, null, 'motor', 0.5)).toBeNull()
  })

  it('testsIn finds responds checks', () => {
    const c: Check = { type: 'allOf', checks: [{ type: 'responds', to: 'dark', kind: 'led' }, { type: 'hasPart', kind: 'led' }] }
    expect(testsIn(c)).toEqual([{ type: 'responds', to: 'dark', kind: 'led' }])
  })
})
