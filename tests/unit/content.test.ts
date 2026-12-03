import { describe, it, expect } from 'vitest'
import { ProjectSchema, CheckSchema } from '../../content/schema'
import type { Check, Localized, Project } from '../../content/schema'
import { WORLD_1 } from '../../content/world-1'
import { evaluate } from '../../lib/checks'
import type { CircuitDoc } from '../../lib/circuit/doc'
import { SOLUTIONS, bat, healthy, led, loop, poppedHealth, res, sw, lamp, wire } from './fixtures/world1-docs'

const words = (s: string) => s.split(/\s+/).filter(Boolean).length
const byId = (id: string) => WORLD_1.find((p) => p.id === id)!
const lastGuided = (p: Project): Check => p.guided[p.guided.length - 1]!.check

function localizedFields(p: Project): [string, Localized][] {
  return [
    ['title', p.title],
    ['intro', p.intro],
    ...p.guided.map((s, i): [string, Localized] => [`guided[${i}]`, s.text]),
    ['challenge.goal', p.challenge.goal],
    ...p.challenge.hints.map((h, i): [string, Localized] => [`hints[${i}]`, h]),
    ['learned', p.learned],
  ]
}

describe('World 1 content', () => {
  it('has five projects with unique ids, world 1, ordered 1..5', () => {
    expect(WORLD_1.map((p) => p.id)).toEqual(['w1-p1', 'w1-p2', 'w1-p3', 'w1-p4', 'w1-p5'])
    expect(new Set(WORLD_1.map((p) => p.id)).size).toBe(5)
    expect(WORLD_1.map((p) => p.order)).toEqual([1, 2, 3, 4, 5])
    for (const p of WORLD_1) expect(p.world).toBe(1)
  })

  it('uses the brief titles', () => {
    expect(WORLD_1.map((p) => p.title.es)).toEqual([
      '¡Prende el foquito!',
      'El interruptor',
      'Tu propia linterna',
      '¡Rompe el LED!',
      'El escudo del LED',
    ])
  })

  it('uses the brief challenge checks', () => {
    expect(byId('w1-p1').challenge.check).toEqual({ type: 'lit', kind: 'lamp', count: 2, min: 0.15 })
    expect(byId('w1-p2').challenge.check).toEqual({ type: 'controls', control: 'switch', kind: 'lamp', count: 2 })
    expect(byId('w1-p3').challenge.check).toEqual({ type: 'controls', control: 'button', kind: 'lamp', count: 2 })
    expect(byId('w1-p4').challenge.check).toEqual({ type: 'reversed', kind: 'led' })
    expect(byId('w1-p5').challenge.check).toEqual({ type: 'lit', kind: 'led', min: 0.05, max: 0.5 })
  })

  it('ends each guided build with the brief check', () => {
    expect(lastGuided(byId('w1-p1'))).toEqual({ type: 'lit', kind: 'lamp' })
    expect(lastGuided(byId('w1-p2'))).toEqual({ type: 'controls', control: 'switch', kind: 'lamp' })
    expect(lastGuided(byId('w1-p3'))).toEqual({ type: 'controls', control: 'button', kind: 'lamp' })
    expect(lastGuided(byId('w1-p4'))).toEqual({ type: 'popped', kind: 'led' })
    expect(lastGuided(byId('w1-p5'))).toEqual({ type: 'allOf', checks: [{ type: 'lit', kind: 'led' }, { type: 'hasPart', kind: 'resistor' }] })
  })

  it('gives each tray exactly the parts the brief asks for', () => {
    const volts = (p: Project, t: 'guided' | 'challenge') =>
      (t === 'guided' ? p.tray : p.challenge.tray).filter((i) => i.kind === 'battery').map((i) => i.params?.voltage)
    for (const id of ['w1-p1', 'w1-p2', 'w1-p3']) {
      expect(volts(byId(id), 'guided')).toEqual([3])
      expect(volts(byId(id), 'challenge')).toEqual([3])
    }
    const p4 = byId('w1-p4')
    expect(volts(p4, 'guided')).toEqual([9])
    expect(p4.tray.map((i) => i.kind).sort()).toEqual(['battery', 'led'])
    const p5 = byId('w1-p5')
    expect(volts(p5, 'guided')).toEqual([9])
    expect(p5.tray.filter((i) => i.kind === 'resistor').map((i) => i.params?.ohms)).toEqual([330])
    expect(p5.challenge.tray.filter((i) => i.kind === 'resistor').map((i) => i.params?.ohms).sort((a, b) => a! - b!)).toEqual([330, 1000])
  })

  for (const p of WORLD_1) {
    describe(p.id, () => {
      it('parses with ProjectSchema', () => {
        expect(ProjectSchema.parse(p)).toEqual(p)
      })

      it('has every localized field non-empty in both languages', () => {
        for (const [field, l] of localizedFields(p)) {
          expect(l.es.trim(), `${field}.es`).not.toBe('')
          expect(l.en.trim(), `${field}.en`).not.toBe('')
          expect(l.es, `${field}: English is written separately`).not.toBe(l.en)
        }
      })

      it('has exactly 3 hints', () => {
        expect(p.challenge.hints).toHaveLength(3)
      })

      it('keeps guided steps and hints at 25 words or fewer in both languages', () => {
        for (const l of [...p.guided.map((s) => s.text), ...p.challenge.hints]) {
          for (const locale of ['es', 'en'] as const) expect(words(l[locale]), l[locale]).toBeLessThanOrEqual(25)
        }
      })

      it('only uses the {name} placeholder', () => {
        for (const [field, l] of localizedFields(p)) {
          for (const locale of ['es', 'en'] as const) {
            const placeholders = l[locale].match(/\{[^}]*\}/g) ?? []
            for (const ph of placeholders) expect(ph, `${field}.${locale}`).toBe('{name}')
          }
        }
      })

      it('has non-empty trays and guided steps', () => {
        expect(p.tray.length).toBeGreaterThan(0)
        expect(p.challenge.tray.length).toBeGreaterThan(0)
        expect(p.guided.length).toBeGreaterThan(0)
      })

      const sol = SOLUTIONS[p.id as keyof typeof SOLUTIONS]
      it('passes every guided step and the final guided check with the hand-built solution', () => {
        const doc = sol.guided()
        const health = 'guidedHealth' in sol ? sol.guidedHealth() : healthy
        for (const step of p.guided) expect(evaluate(step.check, doc, health), step.text.en).toBe(true)
      })

      it('passes the challenge check with the hand-built solution', () => {
        expect(evaluate(p.challenge.check, sol.challenge(), healthy)).toBe(true)
      })

      it('fails the final guided check and the challenge on an empty workbench', () => {
        const empty: CircuitDoc = { parts: [], wires: [] }
        expect(evaluate(lastGuided(p), empty, healthy)).toBe(false)
        expect(evaluate(p.challenge.check, empty, healthy)).toBe(false)
      })

      it('only needs parts that its trays offer', () => {
        const kinds = (doc: CircuitDoc) => new Set(doc.parts.map((x) => x.kind))
        for (const k of kinds(sol.guided())) expect(p.tray.map((i) => i.kind)).toContain(k)
        for (const k of kinds(sol.challenge())) expect(p.challenge.tray.map((i) => i.kind)).toContain(k)
      })
    })
  }

  describe('wrong circuits', () => {
    it('w1-p1 challenge fails with one lamp', () => {
      expect(evaluate(byId('w1-p1').challenge.check, loop(bat(3), lamp('l1')), healthy)).toBe(false)
    })

    it('a lamp wired with the switch bypassed fails controls (w1-p2)', () => {
      const doc = loop(bat(3), sw(), lamp('l1'))
      doc.wires.push(wire('sw:a', 'sw:b'))
      expect(evaluate(lastGuided(byId('w1-p2')), doc, healthy)).toBe(false)
      const two = loop(bat(3), sw(), lamp('l1'), lamp('l2'))
      two.wires.push(wire('sw:a', 'sw:b'))
      expect(evaluate(byId('w1-p2').challenge.check, two, healthy)).toBe(false)
    })

    it('w1-p4 challenge fails with the LED the right way round', () => {
      expect(evaluate(byId('w1-p4').challenge.check, loop(bat(9), led()), healthy)).toBe(false)
    })

    it('a 9 V LED with no resistor fails the w1-p5 challenge after popping', () => {
      const doc = loop(bat(9), led())
      expect(evaluate(byId('w1-p5').challenge.check, doc, poppedHealth('led'))).toBe(false)
      expect(evaluate(lastGuided(byId('w1-p5')), doc, poppedHealth('led'))).toBe(false)
    })

    it('w1-p5 challenge fails with the 330 ohm resistor (too bright)', () => {
      expect(evaluate(byId('w1-p5').challenge.check, loop(bat(9), res(330), led()), healthy)).toBe(false)
    })
  })

  it('CheckSchema rejects malformed checks', () => {
    expect(CheckSchema.safeParse({ type: 'lit', kind: 'battery' }).success).toBe(false)
    expect(CheckSchema.safeParse({ type: 'allOf', checks: [{ type: 'nope' }] }).success).toBe(false)
    expect(CheckSchema.safeParse({ type: 'allOf', checks: [{ type: 'hasPart', kind: 'lamp' }] }).success).toBe(true)
  })

  it('CheckSchema takes the World 2 checks and every output kind', () => {
    const ok = (c: unknown) => CheckSchema.safeParse(c).success
    expect(ok({ type: 'knobControls', kind: 'led', count: 2, spread: 0.3 })).toBe(true)
    expect(ok({ type: 'knobControls', kind: 'motor' })).toBe(true)
    expect(ok({ type: 'knobControls', kind: 'knob' })).toBe(false)
    expect(ok({ type: 'knobControls', kind: 'led', spread: 0 })).toBe(false)
    expect(ok({ type: 'launched' })).toBe(true)
    expect(ok({ type: 'launched', kind: 'motor' })).toBe(false)
    expect(ok({ type: 'spins', direction: 'backward' })).toBe(true)
    expect(ok({ type: 'spins', direction: 'up' })).toBe(false)
    expect(ok({ type: 'controls', control: 'button', kind: 'buzzer' })).toBe(true)
    expect(ok({ type: 'lit', kind: 'motor' })).toBe(true)
    expect(ok({ type: 'hasPart', kind: 'knob' })).toBe(true)
  })

  it('ProjectSchema: a tray knob needs a total resistance, and a position stays in 0..1', () => {
    const p = byId('w1-p1')
    const withTray = (tray: unknown[]) => ProjectSchema.safeParse({ ...p, tray }).success
    expect(withTray([{ kind: 'knob', params: { ohms: 50 } }, { kind: 'buzzer' }, { kind: 'motor' }])).toBe(true)
    expect(withTray([{ kind: 'knob', params: { ohms: 1000, position: 1 } }])).toBe(true)
    expect(withTray([{ kind: 'knob' }])).toBe(false)
    expect(withTray([{ kind: 'knob', params: { ohms: 330 } }])).toBe(false)
    expect(withTray([{ kind: 'knob', params: { ohms: 50, position: 1.5 } }])).toBe(false)
  })

  it('ProjectSchema rejects a project with two hints or an empty translation', () => {
    const p = byId('w1-p1')
    expect(ProjectSchema.safeParse({ ...p, challenge: { ...p.challenge, hints: p.challenge.hints.slice(0, 2) } }).success).toBe(false)
    expect(ProjectSchema.safeParse({ ...p, learned: { es: p.learned.es, en: ' ' } }).success).toBe(false)
  })
})
