import { describe, it, expect } from 'vitest'
import { localized, pickLocale, toLocale } from '../../lib/locale'

describe('pickLocale', () => {
  it('en-US -> en', () => expect(pickLocale(null, 'en-US')).toBe('en'))
  it('es-AR -> es', () => expect(pickLocale(null, 'es-AR')).toBe('es'))
  it('fr -> es', () => expect(pickLocale(null, 'fr')).toBe('es'))
  it('undefined -> es', () => expect(pickLocale(null, undefined)).toBe('es'))
  it('saved en wins over es nav', () => expect(pickLocale('en', 'es-AR')).toBe('en'))
  it('saved es wins over en nav', () => expect(pickLocale('es', 'en-US')).toBe('es'))
  it('invalid saved value is ignored', () => expect(pickLocale('xx', 'en-GB')).toBe('en'))
})

describe('toLocale / localized', () => {
  it('narrows en to en and everything else to es', () => {
    expect(toLocale('en')).toBe('en')
    expect(toLocale('es')).toBe('es')
    expect(toLocale('fr')).toBe('es')
  })
  it('picks the text in the UI language', () => {
    expect(localized({ es: 'hola', en: 'hi' }, 'en')).toBe('hi')
    expect(localized({ es: 'hola', en: 'hi' }, 'es')).toBe('hola')
    expect(localized({ es: 'hola', en: 'hi' }, 'pt')).toBe('hola')
  })
})
