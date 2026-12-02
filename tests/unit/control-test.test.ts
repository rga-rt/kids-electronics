import { describe, it, expect } from 'vitest'
import { UNTESTED, controlsIn, litCount, observe, tested } from '../../lib/controlTest'
import { toNetlist } from '../../lib/circuit/doc'
import type { CircuitDoc } from '../../lib/circuit/doc'
import { solve } from '../../engine/solve'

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
    const count = (d: CircuitDoc) => { const net = toNetlist(d, {}); return litCount(net, solve(net), 'lamp') }
    const released = count(doc)
    const held = count({ ...doc, parts: doc.parts.map((p) => (p.id === 'btn' ? { ...p, params: { closed: true } } : p)) })
    expect(released).toBe(0)
    expect(held).toBe(1)
    expect(tested(run([[true, held], [true, released]]))).toBe(true)
  })

  it('litCount is null without a usable result', () => {
    expect(litCount({ parts: [] }, null, 'lamp')).toBeNull()
  })

  it('finds the controls check in a goal, or inside an allOf', () => {
    const c = { type: 'controls', control: 'switch', kind: 'lamp' } as const
    expect(controlsIn(c)).toBe(c)
    expect(controlsIn({ type: 'allOf', checks: [{ type: 'hasPart', kind: 'lamp' }, c] })).toBe(c)
    expect(controlsIn({ type: 'lit', kind: 'lamp' })).toBeNull()
    expect(controlsIn(null)).toBeNull()
  })
})
