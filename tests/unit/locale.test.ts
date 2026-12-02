import { describe, it, expect } from 'vitest'
import { pickLocale } from '../../lib/locale'

describe('pickLocale', () => {
  it('en-US -> en', () => expect(pickLocale(null, 'en-US')).toBe('en'))
  it('es-AR -> es', () => expect(pickLocale(null, 'es-AR')).toBe('es'))
  it('fr -> es', () => expect(pickLocale(null, 'fr')).toBe('es'))
  it('undefined -> es', () => expect(pickLocale(null, undefined)).toBe('es'))
  it('saved en wins over es nav', () => expect(pickLocale('en', 'es-AR')).toBe('en'))
  it('saved es wins over en nav', () => expect(pickLocale('es', 'en-US')).toBe('es'))
  it('invalid saved value is ignored', () => expect(pickLocale('xx', 'en-GB')).toBe('en'))
})
