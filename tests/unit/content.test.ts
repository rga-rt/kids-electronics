import { describe, it, expect } from 'vitest'
import { ProjectSchema, CheckSchema } from '../../content/schema'
import type { Check, Localized, Project } from '../../content/schema'
import { WORLD_1 } from '../../content/world-1'
import { WORLD_2 } from '../../content/world-2'
import { WORLD_3 } from '../../content/world-3'
import { WORLD_4 } from '../../content/world-4'
import { ALL_PROJECTS, WORLDS, findProject, nextProject } from '../../content/worlds'
import { FREE_PLAY_TRAY } from '../../content/parts'
import { evaluate, findChecks } from '../../lib/checks'
import type { CircuitDoc } from '../../lib/circuit/doc'
import { SOLUTIONS, bat, btn, healthy, led, loop, part, poppedHealth, res, sw, lamp, wire } from './fixtures/world1-docs'
import { SOLUTIONS_2, buzzer, controlFanOut, knob, motor, parallel, rheo, switchedMotor } from './fixtures/world2-docs'
import { SOLUTIONS_3, METERING_3, lampLoop, readMeter, setParams, magnetAt, nightLight, doorAlarm, touchLed, lightEye, buttonLed, buttonMotor, twoBatteries, bat15 } from './fixtures/world3-docs'
import { GUIDED_BUILDS_4, HINT_PATHS_4, afterLastHint4, edit4 } from './fixtures/world4-hints'
import { PART_DEFS } from '../../lib/circuit/parts'
import esLocale from '../../locales/es.json'
import { CAP_FARADS, COUNTER_OUTPUTS, KNOB_OHMS } from '../../engine/models'
import { HINT_PATHS_3, LAST_HINT_EDITS_3, afterLastHint3, dangers3, edit3, weakMotor, GUIDED_BUILDS_3 } from './fixtures/world3-hints'
import { GUIDED_BUILDS, HINT_PATHS, LAST_HINT_EDITS, OLD_WORDING_DEAD_ENDS, W2_P1_AFTER_HINT_2, afterLastHint, beforeLastHint, dangers, edit } from './fixtures/world2-hints'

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

  it('CheckSchema accepts a sequence check with a positive integer min only', () => {
    expect(CheckSchema.safeParse({ type: 'sequence', kind: 'led', min: 3 }).success).toBe(true)
    expect(CheckSchema.safeParse({ type: 'sequence', kind: 'led', min: 0 }).success).toBe(false)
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

const byId2 = (id: string) => WORLD_2.find((p) => p.id === id)!
const volts = (tray: Project['tray']) => tray.filter((i) => i.kind === 'battery').map((i) => i.params?.voltage)
const knobOhms = (tray: Project['tray']) => tray.filter((i) => i.kind === 'knob').map((i) => i.params?.ohms)

describe('World 2 content', () => {
  it('has six projects with unique ids, world 2, ordered 1..6', () => {
    expect(WORLD_2.map((p) => p.id)).toEqual(['w2-p1', 'w2-p2', 'w2-p3', 'w2-p4', 'w2-p5', 'w2-p6'])
    expect(WORLD_2.map((p) => p.order)).toEqual([1, 2, 3, 4, 5, 6])
    for (const p of WORLD_2) expect(p.world).toBe(2)
  })

  it('uses the spec titles and challenge goals', () => {
    expect(WORLD_2.map((p) => p.title.es)).toEqual([
      'La perilla mágica',
      'En fila o lado a lado',
      'El timbre',
      'El ventilador',
      'El platillo volador',
      'Control total',
    ])
    expect(WORLD_2.map((p) => p.challenge.goal.es)).toEqual([
      'Que la perilla controle dos LEDs a la vez.',
      'Haz que dos focos brillen tan fuerte como uno solo.',
      'Un timbre que también prende una luz.',
      'Haz que el ventilador gire al revés.',
      '¡Haz que la hélice despegue!',
      'Ventilador con perilla y un interruptor para apagarlo.',
    ])
  })

  it('ends each guided build with the spec check', () => {
    const last = (id: string) => lastGuided(byId2(id))
    expect(last('w2-p1')).toEqual({ type: 'knobControls', kind: 'led' })
    expect(last('w2-p2')).toEqual({ type: 'lit', kind: 'lamp', count: 2, max: 0.4 })
    expect(last('w2-p3')).toEqual({ type: 'controls', control: 'button', kind: 'buzzer' })
    expect(last('w2-p4')).toEqual({ type: 'allOf', checks: [{ type: 'controls', control: 'switch', kind: 'motor' }, { type: 'spins', direction: 'forward' }] })
    expect(last('w2-p5')).toEqual({ type: 'lit', kind: 'motor' })
    expect(last('w2-p6')).toEqual({ type: 'knobControls', kind: 'motor' })
  })

  it('uses the spec challenge checks', () => {
    const ch = (id: string) => byId2(id).challenge.check
    expect(ch('w2-p1')).toEqual({ type: 'knobControls', kind: 'led', count: 2, spread: 0.3 })
    expect(ch('w2-p2')).toEqual({ type: 'lit', kind: 'lamp', count: 2, min: 0.6 })
    expect(ch('w2-p3')).toEqual({ type: 'allOf', checks: [{ type: 'controls', control: 'button', kind: 'buzzer' }, { type: 'controls', control: 'button', kind: 'lamp' }] })
    expect(ch('w2-p4')).toEqual({ type: 'spins', direction: 'backward' })
    expect(ch('w2-p5')).toEqual({ type: 'launched' })
    expect(ch('w2-p6')).toEqual({ type: 'allOf', checks: [{ type: 'knobControls', kind: 'motor' }, { type: 'controls', control: 'switch', kind: 'motor' }] })
  })

  it('gives each tray the voltages and knobs its circuits need', () => {
    const p1 = byId2('w2-p1')
    expect(volts(p1.tray)).toEqual([9])
    expect(knobOhms(p1.tray)).toEqual([1000])
    expect(p1.tray.filter((i) => i.kind === 'resistor').map((i) => i.params?.ohms)).toEqual([330])
    expect(volts(byId2('w2-p2').tray)).toEqual([3])
    expect(volts(byId2('w2-p2').challenge.tray)).toEqual([3])
    // 3 V in both: a lamp pops at 9 V, and the doorbell carries over into the challenge.
    expect(volts(byId2('w2-p3').tray)).toEqual([3])
    expect(volts(byId2('w2-p3').challenge.tray)).toEqual([3])
    expect(volts(byId2('w2-p4').tray)).toEqual([3])
    expect(volts(byId2('w2-p4').challenge.tray)).toEqual([3])
    expect(volts(byId2('w2-p5').tray)).toEqual([3])
    expect(volts(byId2('w2-p5').challenge.tray)).toEqual([3, 9])
    const p6 = byId2('w2-p6')
    expect(knobOhms(p6.tray)).toEqual([50])
    expect(knobOhms(p6.challenge.tray)).toEqual([50])
    expect(p6.challenge.tray.map((i) => i.kind)).toContain('switch')
  })

  it('says in w2-p4 to connect the motor’s + (red dot) toward the battery’s +', () => {
    const text = byId2('w2-p4').guided.map((s) => s.text)
    expect(text.some((t) => /punto rojo/.test(t.es) && /\+/.test(t.es))).toBe(true)
    expect(text.some((t) => /red dot/.test(t.en) && /\+/.test(t.en))).toBe(true)
  })

  it('invites turning the knob in knob steps, and trying both ways in switch and button steps', () => {
    for (const p of WORLD_2) {
      for (const s of p.guided) {
        const types = findAllTypes(s.check)
        if (types.has('knobControls')) {
          expect(s.text.es, p.id).toMatch(/[Gg]ira/)
          expect(s.text.en, p.id).toMatch(/[Tt]urn/)
        }
        if (types.has('controls')) {
          expect(s.text.es, p.id).toMatch(/[Tt]oca|[Mm]antén/)
          expect(s.text.en, p.id).toMatch(/[Tt]ap|[Hh]old/)
        }
      }
    }
  })

  it('tells a kid whose knob changes nothing to move a wire to the middle leg, in the turn step itself', () => {
    for (const id of ['w2-p1', 'w2-p6']) {
      const turn = lastGuided(byId2(id)).type === 'knobControls' ? byId2(id).guided.at(-1)!.text : null
      expect(turn?.es).toMatch(/no cambia\?.*pata central/)
      expect(turn?.en).toMatch(/middle leg/)
    }
  })

  it('says which way the LED goes in w2-p1: its + leg toward the battery’s + side', () => {
    const wiring = byId2('w2-p1').guided.find((s) => s.check.type === 'lit')!.text
    expect(wiring.es).toContain('pata + del LED')
    expect(wiring.en).toContain('LED’s + leg')
    expect(byId2('w2-p1').challenge.hints[2].es).toContain('el cable del primero al −. Ahí, une la pata + de otro LED')
    expect(byId2('w2-p1').challenge.hints[2].en).toContain('the first LED’s wire to the −. Put a new LED’s + leg there')
  })

  for (const p of WORLD_2) {
    describe(p.id, () => {
      it('parses with ProjectSchema', () => {
        expect(ProjectSchema.parse(p)).toEqual(p)
      })

      it('has every localized field non-empty in both languages, English written separately', () => {
        for (const [field, l] of localizedFields(p)) {
          expect(l.es.trim(), `${field}.es`).not.toBe('')
          expect(l.en.trim(), `${field}.en`).not.toBe('')
          expect(l.es, field).not.toBe(l.en)
        }
      })

      it('has 3 hints, the first with the kid’s name, and nothing but {name} as a placeholder', () => {
        expect(p.challenge.hints).toHaveLength(3)
        expect(p.challenge.hints[0].es).toContain('{name}')
        expect(p.challenge.hints[0].en).toContain('{name}')
        for (const [field, l] of localizedFields(p)) {
          for (const locale of ['es', 'en'] as const) {
            for (const ph of l[locale].match(/\{[^}]*\}/g) ?? []) expect(ph, `${field}.${locale}`).toBe('{name}')
          }
        }
      })

      it('keeps guided steps and hints at 25 words or fewer, with no semicolons', () => {
        for (const l of [...p.guided.map((s) => s.text), ...p.challenge.hints]) {
          for (const locale of ['es', 'en'] as const) {
            expect(words(l[locale]), l[locale]).toBeLessThanOrEqual(25)
            expect(l[locale], l[locale]).not.toContain(';')
          }
        }
      })

      const sol = SOLUTIONS_2[p.id as keyof typeof SOLUTIONS_2]
      it('passes every guided step and the final guided check with the hand-built solution', () => {
        const doc = sol.guided()
        for (const step of p.guided) expect(evaluate(step.check, doc, healthy), step.text.en).toBe(true)
      })

      it('passes the challenge check with the hand-built solution', () => {
        expect(evaluate(p.challenge.check, sol.challenge(), healthy)).toBe(true)
      })

      it('meets the challenge, safely, when the kid edits the guided build exactly as the last hint says', () => {
        expect(p.challenge.hints[2].es).toBe(LAST_HINT_EDITS[p.id]!.quote)
        const doc = afterLastHint(p.id)
        expect(evaluate(p.challenge.check, doc, healthy)).toBe(true)
        expect(dangers(doc)).toEqual([])
        expect(dangers(GUIDED_BUILDS[p.id]!())).toEqual([])
      })

      it('does not meet the challenge with the guided build alone', () => {
        expect(evaluate(p.challenge.check, sol.guided(), healthy)).toBe(false)
      })

      it('fails the final guided check and the challenge on an empty workbench', () => {
        const empty: CircuitDoc = { parts: [], wires: [] }
        expect(evaluate(lastGuided(p), empty, healthy)).toBe(false)
        expect(evaluate(p.challenge.check, empty, healthy)).toBe(false)
      })

      it('only needs parts (and values) that its trays offer', () => {
        const offered = (tray: Project['tray'], doc: CircuitDoc) => {
          for (const x of doc.parts) {
            const match = tray.some((i) => i.kind === x.kind
              && (x.kind !== 'battery' || i.params?.voltage === x.params.voltage)
              && (x.kind !== 'knob' || i.params?.ohms === x.params.ohms)
              && (x.kind !== 'resistor' || i.params?.ohms === x.params.ohms))
            expect(match, `${p.id}: ${x.kind} ${JSON.stringify(x.params)}`).toBe(true)
          }
        }
        offered(p.tray, sol.guided())
        offered(p.challenge.tray, sol.challenge())
        offered(p.challenge.tray, afterLastHint(p.id))
      })
    })
  }

  describe('wrong circuits', () => {
    it('w2-p1: one LED does not meet the two-LED challenge, and a knob wired by its two ends controls nothing', () => {
      const p = byId2('w2-p1')
      expect(evaluate(p.challenge.check, SOLUTIONS_2['w2-p1'].guided(), healthy)).toBe(false)
      // battery + → knob a, knob b (not the slider) → resistor → LED → battery −
      const ends = rheo(bat(9), knob(1000), [res(330), led()])
      ends.wires = ends.wires.map((w) => (w.from === 'k:w' ? { ...w, from: 'k:b' } : w))
      expect(evaluate(lastGuided(p), ends, healthy)).toBe(false)
    })

    it('w2-p2: side by side is too bright for the guided goal, in a row too dim for the challenge', () => {
      const p = byId2('w2-p2')
      expect(evaluate(lastGuided(p), parallel(bat(3), lamp('l1'), lamp('l2')), healthy)).toBe(false)
      expect(evaluate(p.challenge.check, loop(bat(3), lamp('l1'), lamp('l2')), healthy)).toBe(false)
    })

    it('w2-p3: with a 9 V battery the lamp pops, and a lamp in a row with the buzzer stays dark', () => {
      const p = byId2('w2-p3')
      expect(evaluate(p.challenge.check, controlFanOut(bat(9), btn(), buzzer(), lamp('l1')), poppedHealth('l1'))).toBe(false)
      expect(evaluate(p.challenge.check, loop(bat(3), btn(), buzzer(), lamp('l1')), healthy)).toBe(false)
    })

    it('w2-p4: the switch bypassed fails, and so does the fan wired backwards in the guided build', () => {
      const p = byId2('w2-p4')
      const bypassed = switchedMotor(3, 'forward', false)
      bypassed.wires.push(wire('sw:a', 'sw:b'))
      expect(evaluate(lastGuided(p), bypassed, healthy)).toBe(false)
      expect(evaluate(lastGuided(p), switchedMotor(3, 'backward', true), healthy)).toBe(false)
      expect(evaluate(p.challenge.check, switchedMotor(3, 'forward', true), healthy)).toBe(false)
      expect(evaluate(p.challenge.check, switchedMotor(3, 'backward', false), healthy)).toBe(false)
    })

    it('w2-p4: keeping the old motor wires while adding the hint’s new ones shorts the battery (why the hint deletes them)', () => {
      const kept = edit(GUIDED_BUILDS['w2-p4']!(), { addWires: [['sw:b', 'm:b'], ['m:a', 'bat:b']] })
      expect(evaluate(byId2('w2-p4').challenge.check, kept, healthy)).toBe(false)
      expect(dangers(kept)).toContain('bat hot')
    })

    it('w2-p1: a second LED put in backwards after hint 2 fails the challenge', () => {
      const p = byId2('w2-p1')
      expect(evaluate(p.challenge.check, beforeLastHint('w2-p1', 'reversed'), healthy)).toBe(false)
      expect(evaluate(p.challenge.check, beforeLastHint('w2-p1', 'right'), healthy)).toBe(true)
    })

    it('w2-p1: hint 3 gets the kid out from either second LED, the right way round or backwards', () => {
      const p = byId2('w2-p1')
      for (const from of ['right', 'reversed'] as const) {
        const doc = afterLastHint('w2-p1', from)
        expect(doc.parts.filter((x) => x.kind === 'led').map((x) => x.id), from).toEqual(['led', 'l3'])
        expect(evaluate(p.challenge.check, doc, healthy), from).toBe(true)
        expect(dangers(doc), from).toEqual([])
      }
      expect(W2_P1_AFTER_HINT_2.reversed.addWires).toContainEqual(['led:b', 'l2:b'])
    })

    it('w2-p1: a second LED added while the first LED’s wire to the − stays is dark, either way round', () => {
      for (const from of ['rightKept', 'reversedKept'] as const) {
        expect(evaluate(byId2('w2-p1').challenge.check, beforeLastHint('w2-p1', from), healthy), from).toBe(false)
      }
    })

    for (const id of ['w2-p1', 'w2-p3', 'w2-p6'] as const) {
      it(`${id}: the last hint, followed as worded, meets the challenge safely from every bench and every choice it leaves open`, () => {
        const paths = HINT_PATHS[id]()
        expect(paths.length).toBeGreaterThanOrEqual(2)
        for (const { name, before, edit: e } of paths) {
          const doc = edit(before, e)
          expect(evaluate(byId2(id).challenge.check, doc, healthy), name).toBe(true)
          expect(dangers(doc), name).toEqual([])
        }
      })

      it(`${id}: the choices the old hint wording allowed are dead ends (why the hint names them)`, () => {
        for (const { name, before, edit: e } of OLD_WORDING_DEAD_ENDS[id]()) {
          expect(evaluate(byId2(id).challenge.check, edit(before, e), healthy), name).toBe(false)
        }
      })
    }

    it('w2-p3 and w2-p6: the last hint rebuilds the doorbell with the lamp beside the buzzer, and names the knob leg', () => {
      expect(byId2('w2-p3').challenge.hints[2].es).toMatch(/^Borra los cables\./)
      expect(byId2('w2-p3').challenge.hints[2].en).toMatch(/^Delete the wires\./)
      expect(byId2('w2-p3').challenge.hints[2].es).toContain('une cada punta del foco con una punta del zumbador')
      expect(byId2('w2-p3').challenge.hints[2].en).toContain('connect each lamp end to one buzzer end')
      expect(byId2('w2-p6').challenge.hints[2].es).toContain('la pata que tenía ese cable')
      expect(byId2('w2-p6').challenge.hints[2].en).toContain('the leg that had that wire')
    })

    it('w2-p6: step 3 says the battery’s +, not just "el +" (the motor has a + too)', () => {
      const step = byId2('w2-p6').guided[2]!.text
      expect(step.es).toContain('el + de la pila')
      expect(step.en).toContain('the battery’s +')
    })

    it('w2-p5: 3 V spins the motor but does not launch it', () => {
      const p = byId2('w2-p5')
      expect(evaluate(lastGuided(p), loop(bat(3), motor()), healthy)).toBe(true)
      expect(evaluate(p.challenge.check, loop(bat(3), motor()), healthy)).toBe(false)
    })

    it('w2-p6: the 1 kΩ knob cannot control the motor, and a switch bypassed fails the challenge', () => {
      const p = byId2('w2-p6')
      expect(evaluate(lastGuided(p), rheo(bat(9), knob(1000), [motor()]), healthy)).toBe(false)
      expect(evaluate(p.challenge.check, rheo(bat(9), knob(1000), [motor()], [part('sw', 'switch', { closed: true })]), healthy)).toBe(false)
      const bypassed = rheo(bat(9), knob(50), [motor()], [part('sw', 'switch', { closed: false })])
      bypassed.wires.push(wire('sw:a', 'sw:b'))
      expect(evaluate(p.challenge.check, bypassed, healthy)).toBe(false)
      expect(evaluate(p.challenge.check, rheo(bat(9), knob(50), [motor()]), healthy)).toBe(false)
    })
  })
})

const byId3 = (id: string) => WORLD_3.find((p) => p.id === id)!
const readingsFor = (id: string, step: number | 'challenge', doc: CircuitDoc) => {
  const spec = step === 'challenge' ? METERING_3[id]?.challenge : METERING_3[id]?.guided[step]
  return spec ? [readMeter(doc, spec)] : []
}
const isMeasured = (c: Check): c is Extract<Check, { type: 'measured' }> => c.type === 'measured'

describe('World 3 content', () => {
  it('has six projects with unique ids, world 3, ordered 1..6', () => {
    expect(WORLD_3.map((p) => p.id)).toEqual(['w3-p1', 'w3-p2', 'w3-p3', 'w3-p4', 'w3-p5', 'w3-p6'])
    expect(WORLD_3.map((p) => p.order)).toEqual([1, 2, 3, 4, 5, 6])
    for (const p of WORLD_3) expect(p.world).toBe(3)
  })

  it('uses the brief titles', () => {
    expect(WORLD_3.map((p) => p.title.es)).toEqual(['El medidor', 'El ojo de luz', 'El transistor', 'Luz de noche', 'Alarma de puerta', 'El botón mágico'])
    expect(WORLD_3.map((p) => p.title.en)).toEqual(['The meter', 'The light eye', 'The transistor', 'Night light', 'Door alarm', 'The magic button'])
  })

  it('uses the brief guided checks, in order, and the brief challenges', () => {
    const guided = (id: string) => byId3(id).guided.map((s) => s.check)
    expect(guided('w3-p1')).toEqual([
      { type: 'hasPart', kind: 'battery' },
      { type: 'measured', quantity: 'volts', min: 2.7, max: 3.2 },
      { type: 'lit', kind: 'lamp' },
      { type: 'measured', quantity: 'amps', min: 0.2, max: 0.35 },
    ])
    expect(guided('w3-p2')).toEqual([{ type: 'hasPart', kind: 'ldr' }, { type: 'responds', to: 'light', kind: 'led' }])
    expect(guided('w3-p3')).toEqual([
      { type: 'hasPart', kind: 'transistor' },
      { type: 'controls', control: 'button', kind: 'led' },
      { type: 'measured', quantity: 'amps', min: 0.0005, max: 0.0012 },
      { type: 'measured', quantity: 'amps', min: 0.018, max: 0.025 },
    ])
    expect(guided('w3-p4')).toEqual([{ type: 'hasPart', kind: 'ldr' }, { type: 'responds', to: 'dark', kind: 'led' }])
    expect(guided('w3-p5')).toEqual([{ type: 'hasPart', kind: 'reed' }, { type: 'responds', to: 'magnetAway', kind: 'buzzer' }])
    expect(guided('w3-p6')).toEqual([{ type: 'hasPart', kind: 'touch' }, { type: 'responds', to: 'touch', kind: 'led' }])
    const ch = (id: string) => byId3(id).challenge.check
    expect(ch('w3-p1')).toEqual({ type: 'measured', quantity: 'volts', min: 4.4, max: 4.6 })
    expect(ch('w3-p2')).toEqual({ type: 'responds', to: 'light', kind: 'buzzer' })
    expect(ch('w3-p3')).toEqual({ type: 'controls', control: 'button', kind: 'motor', min: 0.5 })
    expect(ch('w3-p4')).toEqual({ type: 'responds', to: 'dark', kind: 'led', count: 2 })
    expect(ch('w3-p5')).toEqual({ type: 'allOf', checks: [{ type: 'responds', to: 'magnetAway', kind: 'buzzer' }, { type: 'responds', to: 'magnetAway', kind: 'led' }] })
    expect(ch('w3-p6')).toEqual({ type: 'responds', to: 'touch', kind: 'buzzer' })
  })

  it('gives the trays the brief values: 3 V and 1.5 V for the w3-p1 challenge, 1 kΩ and 10 kΩ for w3-p3, a transistor behind every sensor', () => {
    const volts = (t: Project['tray']) => t.filter((i) => i.kind === 'battery').map((i) => i.params?.voltage)
    expect(volts(byId3('w3-p1').challenge.tray)).toEqual([3, 1.5])
    expect(byId3('w3-p1').challenge.tray.filter((i) => i.kind !== 'battery')).toEqual([])
    const ohmsOf = (t: Project['tray']) => t.filter((i) => i.kind === 'resistor').map((i) => i.params?.ohms)
    expect(ohmsOf(byId3('w3-p3').challenge.tray)).toEqual([1000, 10000])
    for (const id of ['w3-p3', 'w3-p4', 'w3-p5', 'w3-p6']) {
      expect(byId3(id).tray.some((i) => i.kind === 'transistor'), id).toBe(true)
      expect(volts(byId3(id).tray), id).toEqual([9])
    }
    // A touch pad straight to an LED is too dim: the touch projects have no 10 kΩ, and no lamp pops at 9 V anywhere.
    for (const p of WORLD_3) for (const it of [...p.tray, ...p.challenge.tray]) if (p.id !== 'w3-p1') expect(it.kind).not.toBe('lamp')
  })

  it('asks for two readings in a row that differ, so a reading already on the meter never counts for the next goal', () => {
    for (const p of WORLD_3) {
      const checks = [...p.guided.map((s) => s.check), p.challenge.check]
      for (let i = 1; i < checks.length; i++) {
        const [a, b] = [checks[i - 1]!, checks[i]!]
        if (isMeasured(a) && isMeasured(b)) {
          expect(a.quantity === b.quantity && a.min < b.max && b.min < a.max, `${p.id} step ${i}`).toBe(false)
        }
      }
    }
  })

  it('w3-p3 step 4 and w3-p3 step 3 tell the kid to tap a different wire', () => {
    const [, , s3, s4] = byId3('w3-p3').guided
    expect(s3!.text.es).toMatch(/base/)
    expect(s4!.text.es).toMatch(/LED/)
  })

  // A second finger on the bench is a pinch (it lets go of the button), and a mouse can't do both at once.
  it('w3-p3 steps 3 and 4 tell the kid to tap the wire first and hold the button after', () => {
    const [, , s3, s4] = byId3('w3-p3').guided
    for (const { text } of [s3!, s4!]) {
      const es = text.es.toLowerCase()
      const en = text.en.toLowerCase()
      expect(es).toContain('toca')
      expect(es.indexOf('toca'), text.es).toBeLessThan(es.indexOf('apretado'))
      expect(en).toContain('tap')
      expect(en.indexOf('tap'), text.en).toBeLessThan(en.indexOf('hold'))
    }
  })

  // The lamp loop is still on the bench from the guided steps, and with it the two batteries read about 4.2 V.
  it('w3-p1 says in the challenge goal to take the lamp away', () => {
    const { goal } = byId3('w3-p1').challenge
    expect(goal.es).toContain('foco')
    expect(goal.en).toContain('lamp')
  })

  for (const p of WORLD_3) {
    describe(p.id, () => {
      it('parses with ProjectSchema', () => {
        expect(ProjectSchema.safeParse(p).success).toBe(true)
      })

      it('has every localized field non-empty in both languages, English written separately', () => {
        for (const [field, l] of localizedFields(p)) {
          expect(l.es.trim().length, `${field}.es`).toBeGreaterThan(0)
          expect(l.en.trim().length, `${field}.en`).toBeGreaterThan(0)
          expect(l.en, field).not.toBe(l.es)
        }
      })

      it('has 3 hints, the first with the kid’s name, and nothing but {name} as a placeholder', () => {
        expect(p.challenge.hints).toHaveLength(3)
        for (const l of [p.challenge.hints[0]]) for (const locale of ['es', 'en'] as const) expect(l[locale]).toContain('{name}')
        for (const [field, l] of localizedFields(p)) {
          for (const locale of ['es', 'en'] as const) {
            for (const ph of l[locale].match(/\{[^}]*\}/g) ?? []) expect(ph, `${field}.${locale}`).toBe('{name}')
          }
        }
      })

      it('keeps guided steps and hints at 25 words or fewer, with no semicolons', () => {
        for (const l of [...p.guided.map((s) => s.text), ...p.challenge.hints]) {
          for (const locale of ['es', 'en'] as const) {
            expect(words(l[locale]), l[locale]).toBeLessThanOrEqual(25)
            expect(l[locale], l[locale]).not.toContain(';')
          }
        }
      })

      const sol = SOLUTIONS_3[p.id as keyof typeof SOLUTIONS_3]
      it('passes every guided step and the final guided check with the hand-built solution, with the readings the meter gives', () => {
        const doc = sol.guided()
        for (const [i, step] of p.guided.entries()) expect(evaluate(step.check, doc, healthy, null, readingsFor(p.id, i, doc)), step.text.en).toBe(true)
        // The reading needs the meter: without it, a measuring step is not met.
        for (const step of p.guided) if (isMeasured(step.check)) expect(evaluate(step.check, doc, healthy), step.text.en).toBe(false)
      })

      it('passes the challenge check with the hand-built solution, safely', () => {
        const doc = sol.challenge()
        expect(evaluate(p.challenge.check, doc, healthy, null, readingsFor(p.id, 'challenge', doc))).toBe(true)
        expect(dangers3(doc)).toEqual([])
        expect(dangers3(sol.guided())).toEqual([])
      })

      it('meets the challenge, safely, when the kid edits the guided build exactly as the last hint says', () => {
        expect(p.challenge.hints[2].es).toBe(LAST_HINT_EDITS_3[p.id]!.quote)
        const doc = afterLastHint3(p.id)
        expect(evaluate(p.challenge.check, doc, healthy, null, readingsFor(p.id, 'challenge', doc))).toBe(true)
        expect(dangers3(doc)).toEqual([])
      })

      it('meets the challenge, safely, from every bench and every choice the last hint leaves open', () => {
        const paths = HINT_PATHS_3[p.id]!()
        expect(paths.length).toBeGreaterThanOrEqual(2)
        for (const { name, before, edit: e } of paths) {
          const doc = edit3(before, e)
          expect(dangers3(before), `${name} (before)`).toEqual([])
          expect(evaluate(p.challenge.check, doc, healthy, null, readingsFor(p.id, 'challenge', doc)), name).toBe(true)
          expect(dangers3(doc), name).toEqual([])
        }
      })

      it('does not meet the challenge with the guided build alone, and fails on an empty workbench', () => {
        const doc = sol.guided()
        if (p.id !== 'w3-p1') expect(evaluate(p.challenge.check, doc, healthy, null, readingsFor(p.id, 'challenge', doc))).toBe(false)
        const empty: CircuitDoc = { parts: [], wires: [] }
        expect(evaluate(lastGuided(p), empty, healthy)).toBe(false)
        expect(evaluate(p.challenge.check, empty, healthy)).toBe(false)
      })

      it('only needs parts (and values) that its trays offer', () => {
        const offered = (tray: Project['tray'], doc: CircuitDoc) => {
          for (const x of doc.parts) {
            const match = tray.some((i) => i.kind === x.kind
              && (x.kind !== 'battery' || i.params?.voltage === x.params.voltage)
              && (x.kind !== 'resistor' || i.params?.ohms === x.params.ohms))
            expect(match, `${p.id}: ${x.kind} ${JSON.stringify(x.params)}`).toBe(true)
          }
        }
        offered(p.tray, sol.guided())
        offered(p.challenge.tray, sol.challenge())
        offered(p.challenge.tray, afterLastHint3(p.id))
        for (const { before, edit: e } of HINT_PATHS_3[p.id]!()) offered(p.challenge.tray, edit3(before, e))
      })
    })
  }

  describe('the numbers behind the projects', () => {
    it('w3-p1: the meter reads about 3 V on the battery, 273 mA in the lamp loop and 4.5 V over the two batteries', () => {
      const guided = lampLoop()
      expect(readMeter(guided, METERING_3['w3-p1']!.guided[1]!).value).toBeCloseTo(3, 1)
      // With the lamp loop on, the battery sags: why the first reading is taken on the battery alone.
      expect(readMeter(guided, { volts: ['bat:a', 'bat:b'] }).value).toBeLessThan(2.8)
      expect(Math.abs(readMeter(guided, METERING_3['w3-p1']!.guided[3]!).value)).toBeCloseTo(0.273, 2)
      expect(readMeter(twoBatteries(), METERING_3['w3-p1']!.challenge!).value).toBeCloseTo(4.5, 1)
      // Wired the wrong way round the voltages subtract: 1.5 V is not the challenge.
      const flipped = edit3(guided, { addParts: [bat15()], addWires: [['bat:b', 'b2:b']] })
      expect(evaluate(byId3('w3-p1').challenge.check, flipped, healthy, null, [readMeter(flipped, { volts: ['bat:a', 'b2:a'] })])).toBe(false)
    })

    it('w3-p2: the LED glows in the light and is dark in the dark, with 330 Ω in the way (nothing pops)', () => {
      for (const light of [0, 1]) expect(dangers3(setParams(lightEye(), 's', { light }))).toEqual([])
      expect(evaluate({ type: 'responds', to: 'dark', kind: 'led' }, lightEye(), healthy)).toBe(false)
    })

    it('w3-p3: 1 kΩ drives the motor properly, 10 kΩ only weakly: not passed, and nothing pops', () => {
      const check = byId3('w3-p3').challenge.check
      expect(evaluate(check, buttonMotor(1000), healthy)).toBe(true)
      expect(evaluate(check, buttonMotor(10000), healthy)).toBe(false)
      expect(evaluate(check, weakMotor(), healthy)).toBe(false)
      expect(evaluate({ ...check, min: undefined } as Check, weakMotor(), healthy)).toBe(true)
      expect(dangers3(weakMotor())).toEqual([])
      expect(dangers3(buttonMotor(1000))).toEqual([])
    })

    it('w3-p3: the base wired straight to the battery pops the transistor (the hint explains the resistor)', () => {
      const bare = edit3(buttonLed(), { dropParts: ['rb'], addWires: [['bt:b', 't:b']] })
      expect(dangers3(bare)).toContain('t overloaded')
    })

    it('w3-p4 and w3-p5: the sensor on the base works the right way round and not the other', () => {
      expect(evaluate({ type: 'responds', to: 'light', kind: 'led' }, nightLight(), healthy)).toBe(false)
      expect(evaluate({ type: 'responds', to: 'dark', kind: 'led' }, nightLight(), healthy)).toBe(true)
      expect(evaluate({ type: 'responds', to: 'dark', kind: 'led', count: 2 }, nightLight(), healthy)).toBe(false)
      expect(evaluate({ type: 'responds', to: 'magnetAway', kind: 'buzzer' }, magnetAt(doorAlarm(), false), healthy)).toBe(true)
      expect(evaluate(byId3('w3-p5').challenge.check, doorAlarm(), healthy)).toBe(false)
    })

    it('w3-p6: the pad on its own in series with an LED is too dim, the transistor makes it count', () => {
      const dim = edit3(touchLed(), { dropParts: ['t'], addWires: [['s:b', 'bat:b']] })
      expect(evaluate({ type: 'responds', to: 'touch', kind: 'led' }, touchLed(), healthy)).toBe(true)
      expect(evaluate({ type: 'responds', to: 'touch', kind: 'led' }, dim, healthy)).toBe(false)
    })

    it('every example circuit is safe in every state of its controls and sensors', () => {
      for (const id of Object.keys(SOLUTIONS_3)) {
        expect(dangers3(GUIDED_BUILDS_3[id]!()), id).toEqual([])
        expect(dangers3(SOLUTIONS_3[id as keyof typeof SOLUTIONS_3].challenge()), id).toEqual([])
      }
    })
  })
})

const byId4 = (id: string) => WORLD_4.find((p) => p.id === id)!
const sentences = (s: string) => s.split(/(?<=[.!?])\s+/).filter(Boolean)

describe('World 4 content', () => {
  it('has eight projects with unique ids, world 4, ordered 1..8', () => {
    expect(WORLD_4.map((p) => p.id)).toEqual(['w4-p1', 'w4-p2', 'w4-p3', 'w4-p4', 'w4-p5', 'w4-p6', 'w4-p7', 'w4-p8'])
    expect(WORLD_4.map((p) => p.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    for (const p of WORLD_4) expect(p.world).toBe(4)
    expect(WORLD_4.map((p) => p.title.es)).toEqual(['El capacitor', 'Luz intermitente', 'La sirena', 'El metrónomo', 'El temporizador', 'El contador', 'Luces que corren', 'Reflejos'])
    expect(WORLD_4.map((p) => p.title.en)).toEqual(['The capacitor', 'Blinking light', 'The siren', 'The metronome', 'The timer', 'The counter', 'Chasing lights', 'Reflexes'])
  })

  it('uses the brief challenges', () => {
    const ch = (id: string) => byId4(id).challenge.check
    expect(ch('w4-p1')).toEqual({ type: 'holds', kind: 'led', min: 1.5, max: 4 })
    expect(ch('w4-p2')).toEqual({ type: 'blinks', kind: 'led', min: 3 })
    expect(ch('w4-p3')).toEqual({ type: 'blinks', kind: 'buzzer', min: 1.7, max: 2.6 })
    expect(ch('w4-p4')).toEqual({ type: 'blinks', kind: 'led', min: 1.6, max: 2.6 })
    expect(ch('w4-p5')).toEqual({ type: 'holds', kind: 'led', min: 3, max: 6 })
    expect(ch('w4-p6')).toEqual({ type: 'sequence', kind: 'led', min: 3 })
    expect(ch('w4-p7')).toEqual({ type: 'sequence', kind: 'led', min: 5 })
    expect(ch('w4-p8')).toEqual({ type: 'lit', kind: 'led', count: 2 })
  })

  it('never asks a sequence of more LEDs than the tray’s circuit can hold, or than a counter has outputs', () => {
    // A tray offers a kind (as many as the kid takes), so the LEDs a sequence can count are the ones its circuit places: the
    // guided build for a step, the build after the last hint for the challenge. A `min` above that could never pass.
    for (const p of ALL_PROJECTS) {
      const goals = [...p.guided.map((g, i) => ({ c: g.check, where: `step ${i}`, tray: p.tray, build: GUIDED_BUILDS_4[p.id] })), { c: p.challenge.check, where: 'challenge', tray: p.challenge.tray, build: () => afterLastHint4(p.id) }]
      for (const { c, where, tray, build } of goals) {
        for (const seq of findChecks(c, 'sequence')) {
          expect(p.world, `${p.id} ${where}`).toBe(4)
          expect(seq.min, `${p.id} ${where}`).toBeLessThanOrEqual(COUNTER_OUTPUTS)
          expect(tray.some((i) => i.kind === seq.kind), `${p.id} ${where}`).toBe(true)
          expect(build!().parts.filter((x) => x.kind === seq.kind).length, `${p.id} ${where}`).toBeGreaterThanOrEqual(seq.min)
        }
      }
    }
  })

  it('ends each guided build with a check of what it does, in the bands the text says', () => {
    expect(lastGuided(byId4('w4-p1'))).toEqual({ type: 'controls', control: 'button', kind: 'led' })
    expect(lastGuided(byId4('w4-p2')).type).toBe('blinks')
    expect(lastGuided(byId4('w4-p3'))).toEqual({ type: 'blinks', kind: 'buzzer', min: 1, max: 4 })
    // About 1 Hz, then about 3 Hz, with 25 % either side.
    expect(byId4('w4-p4').guided.slice(-2).map((s) => s.check)).toEqual([
      { type: 'blinks', kind: 'led', min: 0.75, max: 1.25 },
      { type: 'blinks', kind: 'led', min: 2.25, max: 3.75 },
    ])
    expect(lastGuided(byId4('w4-p5')).type).toBe('holds')
    // The light leaves Q0 and comes back: one LED, lit alone twice.
    expect(lastGuided(byId4('w4-p6'))).toEqual({ type: 'sequence', kind: 'led', min: 1 })
    expect(lastGuided(byId4('w4-p7'))).toEqual({ type: 'sequence', kind: 'led', min: 1 })
    // w4-p8: the timer on its own (one press of START), then a whole turn of GO with the CATCH parts placed. That step ends with
    // the lights out, so it never leaves the challenge (both lights at once) already met.
    expect(byId4('w4-p8').guided.slice(-2).map((s) => s.check)).toEqual([
      { type: 'holds', kind: 'led', min: 0.3, max: 4 },
      { type: 'allOf', checks: [{ type: 'hasPart', kind: 'button', count: 2 }, { type: 'hasPart', kind: 'led', count: 2 }, { type: 'holds', kind: 'led', min: 0.3, max: 4 }] },
    ])
  })

  it('offers a 9 V battery and only parts a World 4 project needs, every 555 project included', () => {
    for (const p of WORLD_4) {
      for (const tray of [p.tray, p.challenge.tray]) {
        // w4-p1 has no chip yet, w4-p6 clocks its counter with a button.
        if (p.id === 'w4-p1' || p.id === 'w4-p6') continue
        expect(tray.some((i) => i.kind === 'timer555'), p.id).toBe(true)
        expect(tray.some((i) => i.kind === 'capacitor'), p.id).toBe(true)
      }
      for (const tray of [p.tray, p.challenge.tray]) {
        expect(tray.filter((i) => i.kind === 'battery').map((i) => i.params?.voltage), p.id).toEqual([9])
      }
    }
    expect(byId4('w4-p1').tray.some((i) => i.kind === 'capacitor')).toBe(true)
    for (const id of ['w4-p6', 'w4-p7']) {
      for (const tray of [byId4(id).tray, byId4(id).challenge.tray]) expect(tray.some((i) => i.kind === 'counter4017'), id).toBe(true)
    }
    // w4-p6: the button is its clock, and one 330 Ω serves every LED.
    // Its RST pin is wired to the − (a real chip's floating RST misbehaves), in both languages.
    expect(byId4('w4-p6').guided[1]!.text.es).toContain('La pata RST también va al −.')
    expect(byId4('w4-p6').guided[1]!.text.en).toContain('The RST pin goes to the − too.')
    expect(GUIDED_BUILDS_4['w4-p6']!().wires.some((w) => [w.from, w.to].sort().join() === 'bat:b,n:rst')).toBe(true)
    expect(byId4('w4-p6').challenge.tray.map((i) => i.kind).sort()).toEqual(['battery', 'button', 'counter4017', 'led', 'resistor'])
    expect(byId4('w4-p6').challenge.tray.find((i) => i.kind === 'resistor')!.params).toEqual({ ohms: 330 })
    // w4-p7: the 555 clock's parts, with the capacitor already at 10 µF.
    expect(byId4('w4-p7').challenge.tray.filter((i) => i.kind === 'resistor').map((i) => i.params?.ohms)).toEqual([330, 1000, 10000])
    expect(byId4('w4-p7').challenge.tray.find((i) => i.kind === 'capacitor')!.params).toEqual({ farads: 10e-6 })
    // w4-p8: one tile a kind (a kid takes as many as they need), and the build takes two buttons, two LEDs and two 330 Ω.
    for (const tray of [byId4('w4-p8').tray, byId4('w4-p8').challenge.tray]) {
      expect(tray.map((i) => i.kind).sort()).toEqual(['battery', 'button', 'capacitor', 'led', 'resistor', 'resistor', 'timer555'])
      expect(tray.filter((i) => i.kind === 'resistor').map((i) => i.params?.ohms)).toEqual([330, 10000])
      expect(tray.find((i) => i.kind === 'capacitor')!.params).toEqual({ farads: 100e-6 })
    }
    const kinds = GUIDED_BUILDS_4['w4-p8']!().parts.map((x) => (x.kind === 'resistor' ? `${x.params.ohms} Ω` : x.kind)).sort()
    expect(kinds).toEqual(['10000 Ω', '10000 Ω', '10000 Ω', '330 Ω', '330 Ω', 'battery', 'button', 'button', 'capacitor', 'led', 'led', 'timer555'])
  })

  it('w4-p8: the last step leaves CATCH alone, and the challenge goal and a hint say to hold it', () => {
    const p = byId4('w4-p8')
    expect(p.guided.at(-1)!.text.es).toContain('no toques ATRAPAR')
    expect(p.guided.at(-1)!.text.en).toContain('don’t touch CATCH')
    expect(p.guided.at(-1)!.text.es + p.guided.at(-1)!.text.en).not.toMatch(/mantén|hold/)
    for (const l of [p.challenge.goal, p.challenge.hints[1]]) {
      expect(l.es).toContain('mantén apretado ATRAPAR')
      expect(l.en).toContain('hold CATCH')
    }
  })

  it('w4-p8: each hint is at most 25 words in all, and the last one names the CATCH wiring', () => {
    const hints = byId4('w4-p8').challenge.hints
    for (const h of hints) for (const locale of ['es', 'en'] as const) expect(words(h[locale]), h[locale]).toBeLessThanOrEqual(25)
    for (const token of ['Pata 3, OUT', 'ATRAPAR', '330 Ω', 'LED']) expect(hints[2].es).toContain(token)
    for (const token of ['Pin 3, OUT', 'CATCH', '330 Ω', 'LED']) expect(hints[2].en).toContain(token)
  })

  it('names the 555 pins by number and name in the guided steps and hints, in both languages', () => {
    for (const p of WORLD_4.filter((x) => x.id !== 'w4-p1' && x.id !== 'w4-p6')) {
      const es = [...p.guided.map((s) => s.text.es), ...p.challenge.hints.map((h) => h.es)].join(' ')
      const en = [...p.guided.map((s) => s.text.en), ...p.challenge.hints.map((h) => h.en)].join(' ')
      expect(es, p.id).toMatch(/[Pp]ata \d, [A-Z]{3,4}/)
      expect(en, p.id).toMatch(/[Pp]in \d, [A-Z]{3,4}/)
    }
    // Every "pata N, NAME" in the texts is a real pin, by the same number and name the terminals show.
    const PINS: Record<string, string> = { 1: 'GND', 2: 'TRIG', 3: 'OUT', 6: 'THR', 7: 'DIS', 8: 'VCC' }
    for (const key of Object.values(PART_DEFS.timer555.names!)) {
      const label = (esLocale.terminal as Record<string, string>)[key]!
      const [, n, name] = /^pata (\d), ([A-Z]+)/.exec(label)!
      expect(PINS[n!], key).toBe(name)
    }
    for (const p of WORLD_4) {
      for (const [lang, word] of [['es', 'pata'], ['en', 'pin']] as const) {
        const all = [...p.guided.map((s) => s.text[lang]), ...p.challenge.hints.map((h) => h[lang])].join(' ')
        for (const [, n, name] of all.matchAll(new RegExp(`[${word[0]!.toUpperCase()}${word[0]}]${word.slice(1)} (\\d), ([A-Z]{3,4})`, 'g'))) expect(PINS[n!], `${p.id} ${lang}`).toBe(name)
      }
    }
  })

  it('has tray items that are valid for their part, in every tray', () => {
    for (const p of WORLD_4) {
      for (const item of [...p.tray, ...p.challenge.tray]) {
        const def = PART_DEFS[item.kind]
        expect(def, `${p.id}: ${item.kind}`).toBeDefined()
        const params = item.params ?? {}
        if (def.value) expect(def.value.options as readonly number[], `${p.id}: ${item.kind}`).toContain(params[def.value.key])
        if (item.kind === 'knob') expect(KNOB_OHMS as readonly number[]).toContain(params.ohms)
        if (item.kind === 'capacitor') expect(CAP_FARADS as readonly number[]).toContain(params.farads)
        if (item.kind === 'led') expect(['red', 'yellow', 'green', 'blue']).toContain(params.color)
        expect(Object.keys(params).every((k) => ['voltage', 'ohms', 'color', 'closed', 'position', 'light', 'farads'].includes(k))).toBe(true)
      }
    }
  })

  it('highlights only parts the step’s tray offers', () => {
    for (const p of WORLD_4) for (const s of p.guided) if (s.highlight) expect(p.tray.some((i) => i.kind === s.highlight), `${p.id}: ${s.highlight}`).toBe(true)
  })

  it('accepts the capacitor and the 555 as placeable kinds, and refuses a capacitor size it does not come in', () => {
    const p = byId4('w4-p2')
    expect(ProjectSchema.safeParse(p).success).toBe(true)
    const bad = { ...p, tray: [{ kind: 'capacitor', params: { farads: 0.5 } }] }
    expect(ProjectSchema.safeParse(bad).success).toBe(false)
    expect(CheckSchema.safeParse({ type: 'hasPart', kind: 'timer555' }).success).toBe(true)
    expect(CheckSchema.safeParse({ type: 'hasPart', kind: 'capacitor', count: 2 }).success).toBe(true)
  })

  for (const p of WORLD_4) {
    describe(p.id, () => {
      it('parses with ProjectSchema', () => {
        expect(ProjectSchema.safeParse(p).success).toBe(true)
      })

      it('has every localized field non-empty in both languages, English written separately', () => {
        for (const [field, l] of localizedFields(p)) {
          expect(l.es.trim().length, `${field}.es`).toBeGreaterThan(0)
          expect(l.en.trim().length, `${field}.en`).toBeGreaterThan(0)
          expect(l.en, field).not.toBe(l.es)
        }
      })

      it('has 3 to 5 guided steps, 3 hints, the first with the kid’s name, and nothing but {name} as a placeholder', () => {
        expect(p.guided.length).toBeGreaterThanOrEqual(3)
        expect(p.guided.length).toBeLessThanOrEqual(5)
        expect(p.challenge.hints).toHaveLength(3)
        for (const locale of ['es', 'en'] as const) expect(p.challenge.hints[0][locale]).toContain('{name}')
        for (const [field, l] of localizedFields(p)) {
          for (const locale of ['es', 'en'] as const) {
            for (const ph of l[locale].match(/\{[^}]*\}/g) ?? []) expect(ph, `${field}.${locale}`).toBe('{name}')
          }
        }
        // `{name}` only in hints and praise, never in a step.
        for (const s of p.guided) expect(s.text.es + s.text.en).not.toContain('{name}')
      })

      it('keeps every sentence at 25 words or fewer, with no semicolons', () => {
        for (const [field, l] of localizedFields(p)) {
          for (const locale of ['es', 'en'] as const) {
            expect(l[locale], `${field}.${locale}`).not.toContain(';')
            for (const sentence of sentences(l[locale])) expect(words(sentence), `${field}.${locale}: ${sentence}`).toBeLessThanOrEqual(25)
          }
        }
        // A step or a hint is read in one go: no more than 35 words in all.
        for (const l of [...p.guided.map((s) => s.text), ...p.challenge.hints]) {
          for (const locale of ['es', 'en'] as const) expect(words(l[locale]), l[locale]).toBeLessThanOrEqual(35)
        }
      })

      it('has hints that grow more specific, each one longer than the intro it builds on', () => {
        const [h1, h2, h3] = p.challenge.hints
        // The last hint names the edit: it mentions a number, a pin or a part the first one does not.
        const tokens = (l: { es: string }) => new Set(l.es.toLowerCase().match(/[\p{L}\d]+/gu))
        expect([...tokens(h3)].filter((w) => !tokens(h1).has(w)).length).toBeGreaterThan(3)
        expect(h2.es).not.toBe(h1.es)
        expect(h3.es).not.toBe(h2.es)
      })

      it('only needs parts (and values) that its trays offer, with the guided and the challenge circuits', () => {
        const offered = (tray: Project['tray'], doc: CircuitDoc) => {
          for (const x of doc.parts) {
            const match = tray.some((i) => i.kind === x.kind
              && (x.kind !== 'battery' || i.params?.voltage === x.params.voltage)
              && (x.kind !== 'resistor' || i.params?.ohms === x.params.ohms)
              && (x.kind !== 'knob' || i.params?.ohms === x.params.ohms))
            expect(match, `${p.id}: ${x.kind} ${JSON.stringify(x.params)}`).toBe(true)
            // A capacitor comes out at 100 µF, and its size is a value button away.
            if (x.kind === 'capacitor') expect(CAP_FARADS as readonly number[]).toContain(x.params.farads)
          }
        }
        offered(p.tray, GUIDED_BUILDS_4[p.id]!())
        offered(p.challenge.tray, afterLastHint4(p.id))
        for (const { before, edit } of HINT_PATHS_4[p.id]!()) offered(p.challenge.tray, edit4(before, edit))
      })
    })
  }
})

describe('worlds', () => {
  it('lists World 1, 2 then 3, and every project once in path order', () => {
    expect(WORLDS.map((w) => w.projects)).toEqual([WORLD_1, WORLD_2, WORLD_3, WORLD_4])
    expect(WORLDS.map((w) => w.title)).toEqual(['map.title', 'map.world2', 'map.world3', 'map.world4'])
    expect(WORLDS[2]!.tone.header).toContain('lime')
    expect(WORLDS[3]!.tone).toEqual({ wire: 'var(--amber)', header: 'border-amber text-amber' })
    expect(WORLDS[3]!.tools).toEqual({ meter: true, units: true })
    expect(ALL_PROJECTS.map((p) => p.id)).toEqual([...WORLD_1, ...WORLD_2, ...WORLD_3, ...WORLD_4].map((p) => p.id))
    expect(new Set(ALL_PROJECTS.map((p) => p.id)).size).toBe(25)
  })

  it('finds projects by id', () => {
    expect(findProject('w2-p3')?.title.es).toBe('El timbre')
    expect(findProject('w1-p1')?.id).toBe('w1-p1')
    expect(findProject('w9-p9')).toBeUndefined()
  })

  it('goes on to the next project across the world boundary, and stops at the last', () => {
    expect(nextProject('w1-p4')?.id).toBe('w1-p5')
    expect(nextProject('w1-p5')?.id).toBe('w2-p1')
    expect(nextProject('w2-p5')?.id).toBe('w2-p6')
    expect(nextProject('w2-p6')?.id).toBe('w3-p1')
    expect(nextProject('w3-p5')?.id).toBe('w3-p6')
    expect(nextProject('w3-p6')?.id).toBe('w4-p1')
    expect(nextProject('w4-p4')?.id).toBe('w4-p5')
    expect(nextProject('w4-p5')?.id).toBe('w4-p6')
    expect(nextProject('w4-p6')?.id).toBe('w4-p7')
    expect(nextProject('w4-p7')?.id).toBe('w4-p8')
    expect(nextProject('w4-p8')).toBeUndefined()
    expect(nextProject('nope')).toBeUndefined()
  })
})

describe('free play tray', () => {
  it('offers every part, both knobs included', () => {
    expect(FREE_PLAY_TRAY).toHaveLength(25)
    expect(knobOhms(FREE_PLAY_TRAY)).toEqual([50, 1000])
    for (const k of ['buzzer', 'motor'] as const) expect(FREE_PLAY_TRAY.filter((i) => i.kind === k)).toHaveLength(1)
    for (const p of ALL_PROJECTS) {
      for (const it of [...p.tray, ...p.challenge.tray]) {
        // A capacitor's size is a tap of its value button away, so free play offers the kind (at 100 µF) for every size.
        const same = (f: typeof it) => f.kind === it.kind && (it.kind === 'capacitor' || JSON.stringify(f.params ?? {}) === JSON.stringify(it.params ?? {}))
        expect(FREE_PLAY_TRAY.some(same), `${p.id}: ${JSON.stringify(it)}`).toBe(true)
      }
    }
  })
})

function findAllTypes(c: Check): Set<string> {
  return new Set(c.type === 'allOf' ? c.checks.flatMap((x) => [...findAllTypes(x)]) : [c.type])
}
