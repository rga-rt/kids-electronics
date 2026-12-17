import { describe, it, expect } from 'vitest'
import { derive, UNLIT } from '../../engine/derive'
import { CAP_RATED_V, CAP_REVERSE_V } from '../../engine/models'
import { nextValue, valueLabel } from '../../lib/circuit/values'
import { PART_DEFS } from '../../lib/circuit/parts'
import { isMomentary, snapshotDoc, toNetlist } from '../../lib/circuit/doc'
import { FREE_PLAY_TRAY } from '../../content/parts'
import { COMPONENT_CARDS } from '../../content/components'
import type { NetPart, PartParams } from '../../engine/types'
import es from '../../locales/es.json'
import en from '../../locales/en.json'

const cap: NetPart = { id: 'c', kind: 'capacitor', nodes: { a: 'c:a', b: 'c:b' }, params: { farads: 100e-6 } }
const res = (voltage: number, charge = 0.5) => ({ current: 0.01, voltage, power: 0, charge })

describe('capacitor derive', () => {
  it('gives the charge and clamps it into 0..1', () => {
    expect(derive(cap, res(5, 0.3)).charge).toBe(0.3)
    expect(derive(cap, res(5, 1.4)).charge).toBe(1)
    expect(derive(cap, { current: 0, voltage: 0, power: 0 }).charge).toBe(0)
    expect(UNLIT.charge).toBeUndefined()
  })
  it('overloads above the rating and when reversed more than the tolerance, at the exact boundaries', () => {
    expect(derive(cap, res(CAP_RATED_V)).overloaded).toBe(false)
    expect(derive(cap, res(CAP_RATED_V + 0.01)).overloaded).toBe(true)
    expect(derive(cap, res(-CAP_REVERSE_V)).overloaded).toBe(false)
    expect(derive(cap, res(-CAP_REVERSE_V - 0.01)).overloaded).toBe(true)
    expect([CAP_RATED_V, CAP_REVERSE_V]).toEqual([16, 1])
  })
})

describe('capacitor on the workbench', () => {
  it('is a polarised inline part in the parts group, not momentary', () => {
    const d = PART_DEFS.capacitor
    expect(d.group).toBe('parts')
    expect(d.size).toEqual({ w: 88, h: 44 })
    expect(d.poles).toEqual({ a: 'plus', b: 'minus' })
    expect(d.value).toEqual({ key: 'farads', options: [10e-6, 100e-6, 470e-6, 1000e-6], aria: 'actions.capacitance' })
    expect(isMomentary('capacitor')).toBe(false)
  })
  it('is in free play once, at 100 µF', () => {
    expect(FREE_PLAY_TRAY.filter((i) => i.kind === 'capacitor')).toEqual([{ kind: 'capacitor', params: { farads: 100e-6 } }])
  })
  it('steps 10, 100, 470, 1000 µF and wraps', () => {
    let params: PartParams = { farads: 10e-6 }
    const seen: number[] = []
    for (let i = 0; i < 5; i++) {
      params = nextValue('capacitor', params)!
      seen.push(params.farads!)
    }
    expect(seen).toEqual([100e-6, 470e-6, 1000e-6, 10e-6, 100e-6])
  })
  it('labels the value in µF, es and en', () => {
    const t = (locale: 'es' | 'en') => (key: string, named?: Record<string, unknown>) => {
      const msg = (key.split('.').reduce((o: any, k) => o[k], locale === 'es' ? es : en) as string)
      return msg.replace('{value}', String(named?.value))
    }
    expect(valueLabel(t('es'), 'es', 'capacitor', { farads: 470e-6 })).toBe('470 µF')
    expect(valueLabel(t('en'), 'en', 'capacitor', { farads: 10e-6 })).toBe('10 µF')
    expect(valueLabel(t('en'), 'en', 'capacitor', { farads: 1000e-6 })).toBe('1,000 µF')
  })
  it('has a card in both languages that says what it is, that it fills up and to mind the + leg', () => {
    const { what, does } = COMPONENT_CARDS.capacitor
    expect(what.es).toMatch(/pila/)
    expect(does.es).toMatch(/Se llena/)
    expect(does.es).toContain('Conéctalo con la pata + hacia el lado positivo. Al revés se estropea.')
    expect(does.en).toMatch(/fills up/)
    expect(does.en).toMatch(/\+ leg/)
    expect(COMPONENT_CARDS.capacitor.unitsNote!.es).toContain('16')
  })
  it('keeps the es and en keys it adds in step', () => {
    for (const [sec, key] of [['parts', 'capacitor'], ['actions', 'capacitance'], ['actions', 'empty'], ['units', 'microfarads']] as const) {
      expect((es as any)[sec][key], `es ${sec}.${key}`).toBeTruthy()
      expect((en as any)[sec][key], `en ${sec}.${key}`).toBeTruthy()
    }
  })
  it('saves a circuit with a capacitor without any charge in it, so it reloads empty', () => {
    const doc = { parts: [{ id: 'c', kind: 'capacitor' as const, x: 0, y: 0, rotation: 0 as const, params: { farads: 470e-6 } }], wires: [] }
    const saved = snapshotDoc(doc)
    expect(saved.parts[0]!.params).toEqual({ farads: 470e-6 })
    expect(JSON.stringify(saved)).not.toMatch(/charge/)
    expect(toNetlist(saved, new Set()).parts[0]!.params).toEqual({ farads: 470e-6 })
  })
})
