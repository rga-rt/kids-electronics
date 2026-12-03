import { describe, it, expect } from 'vitest'
import { derive, dotSpeed, isLit, LIT_MIN, RATINGS, UNLIT } from '../../engine/derive'
import type { NetPart, PartResult } from '../../engine/types'

const part = (kind: NetPart['kind']): NetPart => ({ id: 'p', kind, nodes: { a: 'a', b: 'b' }, params: {} })
const res = (current: number, power = 0, voltage = 0): PartResult => ({ current, voltage, power })

describe('derive', () => {
  it('LED at 10 mA is half lit', () => {
    const v = derive(part('led'), res(0.01))
    expect(v.lit).toBeCloseTo(0.5, 10)
    expect(v.overloaded).toBe(false)
  })

  it('LED at 0.3 mA is unlit', () => {
    expect(derive(part('led'), res(0.0003)).lit).toBe(0)
  })

  it('LED at 31 mA is overloaded', () => {
    expect(derive(part('led'), res(0.031)).overloaded).toBe(true)
  })

  it('LED at exactly ledMaxA is not overloaded', () => {
    expect(derive(part('led'), res(RATINGS.ledMaxA)).overloaded).toBe(false)
  })

  it('reverse LED is never lit or overloaded', () => {
    const v = derive(part('led'), res(-0.031))
    expect(v.lit).toBe(0)
    expect(v.overloaded).toBe(false)
    expect(v.hot).toBe(false)
  })

  it('lamp at 0.74 W is lit ~0.822', () => {
    const v = derive(part('lamp'), res(0.1, 0.74))
    expect(v.lit).toBeCloseTo(0.822, 3)
    expect(v.overloaded).toBe(false)
  })

  it('lamp below 0.02 W is unlit', () => {
    expect(derive(part('lamp'), res(0.01, 0.019)).lit).toBe(0)
  })

  it('lamp above 1.8 W is overloaded', () => {
    expect(derive(part('lamp'), res(0.5, 1.9)).overloaded).toBe(true)
  })

  it('resistor above 0.25 W is overloaded, below is not', () => {
    expect(derive(part('resistor'), res(0.1, 0.3)).overloaded).toBe(true)
    expect(derive(part('resistor'), res(0.1, 0.2)).overloaded).toBe(false)
  })

  it('battery at 4.5 A is hot, not overloaded', () => {
    const v = derive(part('battery'), res(-4.5))
    expect(v.hot).toBe(true)
    expect(v.overloaded).toBe(false)
    expect(v.lit).toBe(0)
  })

  it('battery at 1 A is not hot', () => {
    expect(derive(part('battery'), res(-1)).hot).toBe(false)
  })

  it('wire, switch and button are inert', () => {
    for (const kind of ['wire', 'switch', 'button'] as const) {
      expect(derive(part(kind), res(0.5, 5))).toEqual({ lit: 0, overloaded: false, hot: false })
    }
  })

  it('dotSpeed follows the rule', () => {
    expect(dotSpeed(0.00005)).toBe(0)
    expect(dotSpeed(0.025)).toBe(240)
    expect(dotSpeed(1)).toBe(440)
    expect(dotSpeed(-0.025)).toBe(240)
  })
})

describe('isLit', () => {
  const solved = (r: PartResult) => ({ ok: true as const, parts: { p: r }, iterations: 1 })
  it('a light at LIT_MIN brightness or more is lit, below it is not', () => {
    expect(isLit(part('led'), solved(res(0.02 * LIT_MIN * 1.1)))).toBe(true)
    expect(isLit(part('led'), solved(res(0.02 * LIT_MIN * 0.9)))).toBe(false)
    expect(isLit(part('lamp'), solved(res(0.3, 0.9)))).toBe(true)
  })
  it('non-lights and parts missing from the result are never lit', () => {
    expect(isLit(part('resistor'), solved(res(1, 1)))).toBe(false)
    expect(isLit({ ...part('led'), id: 'other' }, solved(res(0.02)))).toBe(false)
  })
  it('UNLIT is frozen', () => {
    expect(Object.isFrozen(UNLIT)).toBe(true)
    expect(UNLIT).toEqual({ lit: 0, overloaded: false, hot: false })
  })
})
