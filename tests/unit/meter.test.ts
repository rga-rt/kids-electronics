import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope } from 'vue'
import { solve } from '../../engine/solve'
import { toNetlist } from '../../lib/circuit/doc'
import type { CircuitDoc } from '../../lib/circuit/doc'
import { formatReading, voltsBetween, wireAmps } from '../../lib/meter'
import { evaluate } from '../../lib/checks'
import { CheckSchema } from '../../content/schema'
import type { Check, Project } from '../../content/schema'
import { METER_CARD } from '../../content/components'
import { createProjectPlayer, HOLD_MS } from '../../composables/useProjectPlayer'
import { useMeterStore } from '../../stores/meter'
import { WORLD_1 } from '../../content/world-1'
import { bat, healthy, lamp, loop } from './fixtures/world1-docs'
import { fakeStore } from './fixtures/fake-player-store'
import es from '../../locales/es.json'
import en from '../../locales/en.json'

const solved = (doc: CircuitDoc) => solve(toNetlist(doc, healthy))
const words = (s: string) => s.split(/\s+/).filter(Boolean).length

describe('voltsBetween / wireAmps', () => {
  const lone: CircuitDoc = { parts: [bat(3)], wires: [] }
  it('reads the battery: 3.0, and swapped probes -3.0', () => {
    const r = solved(lone)
    expect(voltsBetween(r, 'bat:a', 'bat:b')).toBeCloseTo(3, 6)
    expect(voltsBetween(r, 'bat:b', 'bat:a')).toBeCloseTo(-3, 6)
  })
  it('is null across separate circuits, with an unknown terminal, and when unsolved', () => {
    const two: CircuitDoc = { parts: [bat(3), bat(9, 'b2')], wires: [] }
    const r = solved(two)
    expect(voltsBetween(r, 'bat:a', 'b2:a')).toBeNull()
    expect(voltsBetween(r, 'bat:a', 'gone:a')).toBeNull()
    expect(voltsBetween(null, 'bat:a', 'bat:b')).toBeNull()
    expect(voltsBetween({ ok: false, reason: 'singular' }, 'bat:a', 'bat:b')).toBeNull()
  })
  it('reads the lamp loop current on a wire, about 273 mA', () => {
    const doc = loop(bat(3), lamp('l1'))
    const r = solved(doc)
    expect(Math.abs(wireAmps(r, doc.wires[0]!.id)!)).toBeCloseTo(0.2727, 3)
    expect(wireAmps(r, 'nope')).toBeNull()
    expect(wireAmps(null, doc.wires[0]!.id)).toBeNull()
  })
})

describe('formatReading', () => {
  it('shows volts with one decimal', () => {
    expect(formatReading({ quantity: 'volts', value: 4.5 }, 'en')).toBe('4.5 V')
    expect(formatReading({ quantity: 'volts', value: -3 }, 'en')).toBe('-3.0 V')
    expect(formatReading({ quantity: 'volts', value: 4.5 }, 'es')).toBe('4,5 V')
  })
  it('shows milliamps whole, one decimal under 10 mA', () => {
    expect(formatReading({ quantity: 'amps', value: 0.2727 }, 'en')).toBe('273 mA')
    expect(formatReading({ quantity: 'amps', value: 0.0042 }, 'en')).toBe('4.2 mA')
    expect(formatReading({ quantity: 'amps', value: 0 }, 'en')).toBe('0.0 mA')
  })
  it('is a dash for null', () => {
    expect(formatReading(null, 'en')).toBe('—')
  })
})

describe('evaluate: measured', () => {
  const doc = loop(bat(3), lamp('l1'))
  const check: Check = { type: 'measured', quantity: 'volts', min: 2.5, max: 3.5 }
  it('passes only after a matching reading, by absolute value', () => {
    expect(evaluate(check, doc, healthy)).toBe(false)
    expect(evaluate(check, doc, healthy, null, [])).toBe(false)
    expect(evaluate(check, doc, healthy, null, [{ quantity: 'amps', value: 3 }])).toBe(false)
    expect(evaluate(check, doc, healthy, null, [{ quantity: 'volts', value: 9 }])).toBe(false)
    expect(evaluate(check, doc, healthy, null, [{ quantity: 'volts', value: 3 }])).toBe(true)
    expect(evaluate(check, doc, healthy, null, [{ quantity: 'volts', value: -3 }])).toBe(true)
  })
  it('works inside allOf', () => {
    const all: Check = { type: 'allOf', checks: [{ type: 'hasPart', kind: 'lamp' }, check] }
    expect(evaluate(all, doc, healthy, null, [{ quantity: 'volts', value: 3 }])).toBe(true)
    expect(evaluate(all, doc, healthy)).toBe(false)
  })
  it('is accepted by the schema', () => {
    expect(CheckSchema.safeParse(check).success).toBe(true)
    expect(CheckSchema.safeParse({ type: 'measured', quantity: 'ohms', min: 0, max: 1 }).success).toBe(false)
  })
})

describe('player readings', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  const volts: Check = { type: 'measured', quantity: 'volts', min: 2.5, max: 3.5 }
  const project: Project = {
    ...WORLD_1[0]!,
    guided: [{ text: { es: 'a', en: 'a' }, check: volts }, { text: { es: 'b', en: 'b' }, check: volts }],
  }
  function setup() {
    const store = fakeStore()
    const events: string[] = []
    const scope = effectScope()
    const player = scope.run(() => createProjectPlayer({ project, store, record: vi.fn(), onEvent: (e) => events.push(e.type)}))!
    return { player, events }
  }
  it('meets a measured goal only after a matching reading, and the next goal starts clean', async () => {
    const { player } = setup()
    player.start()
    await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
    expect(player.step.value).toBe(0)
    player.onReading({ quantity: 'volts', value: 9 })
    player.onReading(null)
    await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
    expect(player.step.value).toBe(0)
    player.onReading({ quantity: 'volts', value: 3 })
    await vi.advanceTimersByTimeAsync(HOLD_MS + 10)
    expect(player.step.value).toBe(1)
    await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
    expect(player.step.value).toBe(1) // the old reading does not count for the new goal
    player.onReading({ quantity: 'volts', value: -3 })
    await vi.advanceTimersByTimeAsync(HOLD_MS + 10)
    expect(player.phase.value).toBe('challenge')
  })
})

describe('meter store', () => {
  beforeEach(() => { setActivePinia(createPinia()) })
  it('places probes, taps wires (one at a time with probes) and prunes what is gone', () => {
    const m = useMeterStore()
    m.on = true
    m.place('red', 'a:a')
    m.place('black', 'b:a')
    expect(m.wireId).toBeNull()
    m.tapWire('w1')
    expect(m.wireId).toBe('w1')
    m.place('red', 'a:b') // placing a probe goes back to volts
    expect(m.wireId).toBeNull()
    m.tapWire('w1')
    m.prune((tid) => tid !== 'a:b', (id) => id !== 'w1')
    expect(m.red).toBeNull()
    expect(m.black).toBe('b:a')
    expect(m.wireId).toBeNull()
  })
  it('reset turns it off and clears everything', () => {
    const m = useMeterStore()
    m.on = true
    m.place('red', 'a:a')
    m.reset()
    expect(m.on).toBe(false)
    expect(m.red).toBeNull()
  })
})

describe('METER_CARD and strings', () => {
  it('has at most 25 words per section in both languages', () => {
    for (const lang of ['es', 'en'] as const) {
      for (const f of ['name', 'what', 'does', 'try', 'unitsNote'] as const) {
        const t = METER_CARD[f]?.[lang]
        if (!t) { expect(f).toBe('unitsNote'); continue }
        expect(words(t)).toBeLessThanOrEqual(25)
      }
      expect(METER_CARD.try[lang]).toMatch(lang === 'es' ? /^Prueba:/ : /^Try:/)
    }
  })
  it('has the same meter keys in es and en', () => {
    expect(Object.keys(es.meter).sort()).toEqual(Object.keys((en as typeof es).meter).sort())
  })
})
