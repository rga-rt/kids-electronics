import { describe, it, expect } from 'vitest'
import { fitName, sanitizeName } from '../../lib/name'

describe('sanitizeName', () => {
  it('trims and collapses spaces, keeping accents', () => {
    expect(sanitizeName('  José   Ñúñez ')).toBe('José Ñúñez')
  })
  it('returns empty for blank input', () => {
    expect(sanitizeName('   ')).toBe('')
    expect(sanitizeName('')).toBe('')
  })
  it('cuts a 40-character name to 20', () => {
    expect(sanitizeName('a'.repeat(40))).toHaveLength(20)
  })
  it('keeps emoji', () => {
    expect(sanitizeName('Sofi 🚀')).toBe('Sofi 🚀')
  })
  it('cuts by grapheme, not code unit', () => {
    const out = sanitizeName('🚀'.repeat(25))
    expect(Array.from(out)).toHaveLength(20)
  })
  it('strips control characters and normalizes to NFC', () => {
    expect(sanitizeName('Ana\u0000\u0007')).toBe('Ana')
    expect(sanitizeName('José')).toBe('José')
  })
})

describe('control characters', () => {
  it('removes them without leaving a gap', () => expect(sanitizeName('A\u0000B')).toBe('AB'))
})

describe('invisible characters', () => {
  it('a name made only of zero-width / invisible characters is blank', () => {
    expect(sanitizeName('​‌‍⁠﻿')).toBe('')
    expect(sanitizeName(' ​ ‍ ')).toBe('')
  })
  it('zero-width space, word joiner and BOM are removed from a real name', () => {
    expect(sanitizeName('﻿So​fi⁠')).toBe('Sofi')
  })
  it('keeps the joiner inside an emoji sequence', () => {
    expect(sanitizeName('Ana 👩‍🚀')).toBe('Ana 👩‍🚀')
  })
})

describe('sanitizeName with a max', () => {
  it('defaults to 20 graphemes', () => expect(sanitizeName('b'.repeat(40))).toHaveLength(20))
  it('cuts a 40-character circuit name to 30', () => expect(sanitizeName('c'.repeat(40), 30)).toHaveLength(30))
  it('still returns empty for blank input', () => expect(sanitizeName('   ', 30)).toBe(''))
})

describe('fitName', () => {
  it('keeps a name that fits', () => expect(fitName('Circuito de El timbre', 30)).toBe('Circuito de El timbre'))
  it('cuts at a word and adds an ellipsis', () => expect(fitName('Circuito de ¡Prende el foquito!', 30)).toBe('Circuito de ¡Prende el…'))
  it('cuts mid-word only when there is no word to cut at', () => expect(fitName('x'.repeat(40), 30)).toBe(`${'x'.repeat(29)}…`))
})
