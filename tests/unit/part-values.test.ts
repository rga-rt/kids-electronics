import { describe, it, expect } from 'vitest'
import { nextValue, hasValue, valueLabel } from '../../lib/circuit/values'

describe('part values', () => {
  it('only batteries, resistors and knobs have a switchable value', () => {
    expect(hasValue('battery')).toBe(true)
    expect(hasValue('resistor')).toBe(true)
    expect(hasValue('knob')).toBe(true)
    for (const k of ['lamp', 'led', 'switch', 'button', 'buzzer', 'motor', 'transistor', 'ldr'] as const) expect(hasValue(k)).toBe(false)
  })
  it('cycles the battery 1.5 -> 3 -> 9 -> 1.5', () => {
    expect(nextValue('battery', { voltage: 1.5 })).toEqual({ voltage: 3 })
    expect(nextValue('battery', { voltage: 3 })).toEqual({ voltage: 9 })
    expect(nextValue('battery', { voltage: 9 })).toEqual({ voltage: 1.5 })
    expect(nextValue('battery', {})).toEqual({ voltage: 1.5 })
  })
  it('cycles the resistor 330 -> 1k -> 10k -> 330, going up to the nearest higher value from anything else', () => {
    expect(nextValue('resistor', { ohms: 330 })).toEqual({ ohms: 1000 })
    expect(nextValue('resistor', { ohms: 1000 })).toEqual({ ohms: 10000 })
    expect(nextValue('resistor', { ohms: 10000 })).toEqual({ ohms: 330 })
    expect(nextValue('resistor', { ohms: 680 })).toEqual({ ohms: 1000 })
    expect(nextValue('resistor', { ohms: 4700 })).toEqual({ ohms: 10000 })
    expect(nextValue('resistor', {})).toEqual({ ohms: 330 })
  })
  it('labels 10 kΩ', () => {
    const t = (key: string, named?: Record<string, unknown>) => `${named?.value} ${key === 'units.kohms' ? 'kΩ' : 'Ω'}`
    for (const locale of ['es', 'en']) expect(valueLabel(t, locale, 'resistor', { ohms: 10000 })).toBe('10 kΩ')
  })
  it('switches the knob 50 Ω <-> 1 kΩ', () => {
    expect(nextValue('knob', { ohms: 50 })).toEqual({ ohms: 1000 })
    expect(nextValue('knob', { ohms: 1000 })).toEqual({ ohms: 50 })
    expect(nextValue('knob', {})).toEqual({ ohms: 50 })
  })
  it('returns null for other parts', () => {
    expect(nextValue('lamp', {})).toBeNull()
  })
})
