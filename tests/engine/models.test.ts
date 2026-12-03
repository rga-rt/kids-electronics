import { describe, it, expect } from 'vitest'
import { MODELS, pinNode } from '../../engine/parts'
import type { NetPart } from '../../engine/types'

const part: NetPart = { id: 'R', kind: 'resistor', nodes: { a: 'x', b: 'y' }, params: { ohms: 100 } }

describe('part models', () => {
  it('every model declares its pins', () => {
    expect(MODELS.battery.pins).toEqual(['a', 'b'])
    expect(MODELS.led.pins).toEqual(['a', 'b'])
    for (const k of ['resistor', 'lamp', 'wire', 'switch', 'button', 'buzzer', 'motor'] as const) expect(MODELS[k].pins).toEqual(['a', 'b'])
  })

  it('the knob has a slider pin between its ends', () => {
    expect(MODELS.knob.pins).toEqual(['a', 'w', 'b'])
  })

  it('pinNode returns the node on a pin', () => {
    expect(pinNode(part, 'b')).toBe('y')
  })

  it('pinNode throws on an unknown pin', () => {
    expect(() => pinNode(part, 'w')).toThrow()
  })
})
