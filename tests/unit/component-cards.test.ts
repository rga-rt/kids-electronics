import { describe, it, expect } from 'vitest'
import { COMPONENT_CARDS } from '../../content/components'

const words = (s: string) => s.split(/\s+/).filter(Boolean).length
const kinds = ['battery', 'lamp', 'led', 'resistor', 'switch', 'button', 'knob', 'buzzer', 'motor', 'transistor', 'ldr', 'touch', 'reed', 'magnet', 'capacitor', 'timer555', 'counter4017'] as const

describe('component cards', () => {
  it('covers every placeable component', () => {
    expect(Object.keys(COMPONENT_CARDS).sort()).toEqual([...kinds].sort())
  })

  for (const kind of kinds) {
    for (const locale of ['es', 'en'] as const) {
      const card = COMPONENT_CARDS[kind]
      for (const field of ['name', 'what', 'does', 'try', 'unitsNote'] as const) {
        const text = card[field]?.[locale]
        if (field === 'unitsNote' && text === undefined) continue
        it(`${kind}.${field}.${locale} is non-empty and at most 25 words`, () => {
          expect(text).toBeTruthy()
          expect(words(text!)).toBeGreaterThan(0)
          expect(words(text!)).toBeLessThanOrEqual(25)
        })
      }
      it(`${kind}.try.${locale} starts with the Try prefix`, () => {
        expect(card.try[locale]).toMatch(locale === 'es' ? /^Prueba:/ : /^Try:/)
      })
    }
  }

  it('has units notes for battery, resistor and led', () => {
    for (const k of ['battery', 'resistor', 'led'] as const) expect(COMPONENT_CARDS[k].unitsNote).toBeDefined()
  })

  it('tells the curious about both knob values', () => {
    for (const locale of ['es', 'en'] as const) {
      expect(COMPONENT_CARDS.knob.unitsNote?.[locale]).toContain('1 kΩ')
      expect(COMPONENT_CARDS.knob.unitsNote?.[locale]).toContain('50 Ω')
    }
  })

  it('says the buzzer makes sound when current flows', () => {
    expect(COMPONENT_CARDS.buzzer.what.es).toMatch(/ruido.*corriente|sonido.*corriente/)
    expect(COMPONENT_CARDS.buzzer.what.en).toMatch(/sound.*current/)
  })

  it('explains the motor red + dot, and that swapping its wires reverses the spin', () => {
    const { does } = COMPONENT_CARDS.motor
    expect(does.es).toMatch(/punto rojo.*\+/)
    expect(does.es).toMatch(/cables.*al revés/)
    expect(does.en).toMatch(/red dot.*\+/)
    expect(does.en).toMatch(/wires.*backwards/)
  })

  it('writes short sentences: no semicolons in any card', () => {
    for (const kind of kinds) {
      for (const field of ['name', 'what', 'does', 'try', 'unitsNote'] as const) {
        for (const locale of ['es', 'en'] as const) expect(COMPONENT_CARDS[kind][field]?.[locale] ?? '', `${kind}.${field}.${locale}`).not.toContain(';')
      }
    }
  })

  it('names the knob’s middle leg and the other two in the same words in both places', () => {
    const { does, try: tryIt } = COMPONENT_CARDS.knob
    for (const t of [does.es, tryIt.es]) {
      expect(t).toContain('pata central')
      expect(t).toContain('otras dos')
    }
    for (const t of [does.en, tryIt.en]) expect(t).toContain('middle leg')
  })

  it('has the motor try wiring the red dot to + and the other side to −, then swapping the wires', () => {
    const t = COMPONENT_CARDS.motor.try
    expect(t.es).toMatch(/punto rojo.*\+.*−/)
    expect(t.es).toContain('intercambia los cables')
    expect(t.es).not.toMatch(/\bcambia los cables/)
    expect(t.en).toMatch(/red dot.*\+.*−/)
    expect(t.en).toContain('swap the wires')
  })

  it('uses the brief LED examples', () => {
    expect(COMPONENT_CARDS.led.what.es).toBe('Una lucecita que brilla cuando la corriente pasa por ella.')
    expect(COMPONENT_CARDS.led.try.es).toBe('Prueba: quita la resistencia. ¿Qué le pasa al LED?')
  })
})
