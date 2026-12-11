import { describe, it, expect } from 'vitest'
import { solve } from '../../engine/solve'
import { MODELS } from '../../engine/parts'
import { TOUCH_R } from '../../engine/models'
import type { NetPart, Netlist } from '../../engine/types'
import { PART_DEFS } from '../../lib/circuit/parts'
import { COMPONENT_CARDS } from '../../content/components'
import { isMomentary, snapshotDoc, type CircuitDoc } from '../../lib/circuit/doc'

const pad = (closed?: boolean): NetPart => ({ id: 'T', kind: 'touch', nodes: { a: 'p', b: 'n' }, params: closed === undefined ? {} : { closed } })
const onBattery = (closed?: boolean): Netlist => ({
  parts: [{ id: 'B', kind: 'battery', nodes: { a: 'p', b: 'n' }, params: { voltage: 9 } }, pad(closed)],
})
function padOf(net: Netlist) {
  const r = solve(net)
  if (!r.ok) throw new Error(r.reason)
  return r.parts.T!
}

describe('touch pad', () => {
  it('is 100 kΩ, with pins a and b', () => {
    expect(TOUCH_R).toBe(100000)
    expect(MODELS.touch.pins).toEqual(['a', 'b'])
    expect(Object.keys(PART_DEFS.touch.pins)).toEqual(['a', 'b'])
  })

  it('conducts through 100 kΩ while held', () => {
    const r = padOf(onBattery(true))
    expect(r.voltage / r.current).toBeCloseTo(100000, 0)
  })

  it('is open when released or when the param is missing', () => {
    expect(padOf(onBattery(false)).current).toBe(0)
    expect(padOf(onBattery()).current).toBe(0)
  })

  it('is momentary, like the button, and a snapshot never carries a press', () => {
    expect(isMomentary('touch')).toBe(true)
    expect(isMomentary('button')).toBe(true)
    expect(isMomentary('switch')).toBe(false)
    const doc: CircuitDoc = {
      parts: [
        { id: 't1', kind: 'touch', x: 0, y: 0, rotation: 0, params: { closed: true } },
        { id: 's1', kind: 'switch', x: 0, y: 0, rotation: 0, params: { closed: true } },
      ],
      wires: [],
    }
    const snap = snapshotDoc(doc)
    expect(snap.parts[0]!.params.closed).toBe(false)
    expect(snap.parts[1]!.params.closed).toBe(true)
  })

  it('has a component card', () => {
    expect(COMPONENT_CARDS.touch.name.es).toBeTruthy()
  })
})
