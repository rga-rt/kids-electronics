import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DISCOVERIES, DISCOVERY_IDS, type DiscoveryId } from '../../content/discoveries'
import { holding, type Observation, type PairMemo } from '../../lib/discover'
import { toNetlist, type CircuitDoc, type PlacedPart } from '../../lib/circuit/doc'
import { solve } from '../../engine/solve'
import type { PartHealth } from '../../engine/health'
import { bat, healthy, lamp, led, loop, part, poppedHealth, res } from './fixtures/world1-docs'
import { buzzer, motor, parallel } from './fixtures/world2-docs'
import { bat15, ohms, setParams, w3 } from './fixtures/world3-docs'

// The real solver, wrapped so that the tests can count the extra solves `holding` makes.
vi.mock('../../engine/solve', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../engine/solve')>()
  return { ...real, solve: vi.fn(real.solve) }
})

/** What the bench sees for this doc: its netlist and that netlist's solve. */
function observe(doc: CircuitDoc, health: Record<string, PartHealth> = healthy, launched = false): Observation {
  const net = toNetlist(doc, health)
  return { doc, health, net, result: solve(net), launched, reading: null }
}

const found = (doc: CircuitDoc, health?: Record<string, PartHealth>, launched?: boolean) =>
  holding(observe(doc, health, launched), new Set())

const oneLamp = () => loop(bat(3), lamp('l1'))
const seriesLamps = () => loop(bat(3), lamp('l1'), lamp('l2'))
const parallelLamps = () => parallel(bat(3), lamp('l1'), lamp('l2'))

describe('holding: pop', () => {
  it('holds when any part is popped', () => {
    expect(found(loop(bat(9), led()), poppedHealth('led')).has('pop')).toBe(true)
  })

  it('does not hold for a part that is only overloading', () => {
    expect(found(loop(bat(9), led()), { led: { popped: false, overloadedMs: 500 } }).has('pop')).toBe(false)
  })
})

describe('holding: reversed', () => {
  const backwards = (): CircuitDoc =>
    w3([bat(3), res(330), led()], [['bat:a', 'r:a'], ['r:b', 'led:b'], ['led:a', 'bat:b']])

  it('holds for an LED backwards in a closed loop', () => {
    expect(found(backwards()).has('reversed')).toBe(true)
  })

  it('does not hold for a loose LED', () => {
    const loose = w3([bat(3), res(330), led()], [['bat:a', 'r:a'], ['r:b', 'led:b']])
    expect(found(loose).has('reversed')).toBe(false)
  })
})

describe('holding: liftoff', () => {
  it('holds when a propeller has launched', () => {
    expect(found(loop(bat(9), motor()), healthy, true).has('liftoff')).toBe(true)
  })

  it('does not hold for a motor that has not launched', () => {
    expect(found(loop(bat(9), motor())).has('liftoff')).toBe(false)
  })
})

describe('holding: series and parallel', () => {
  it('finds series in two lamps in one row, and not parallel', () => {
    const got = found(seriesLamps())
    expect(got.has('series')).toBe(true)
    expect(got.has('parallel')).toBe(false)
  })

  it('finds parallel in two lamps side by side, and not series', () => {
    const got = found(parallelLamps())
    expect(got.has('parallel')).toBe(true)
    expect(got.has('series')).toBe(false)
  })

  it('needs two lit lamps', () => {
    const secondLoose = w3([bat(3), lamp('l1'), lamp('l2')], [['bat:a', 'l1:a'], ['l1:b', 'bat:b'], ['bat:a', 'l2:a']])
    for (const doc of [oneLamp(), secondLoose]) {
      const got = found(doc)
      expect(got.has('series')).toBe(false)
      expect(got.has('parallel')).toBe(false)
    }
  })

  it('ignores a lamp behind an open switch', () => {
    const doc = w3(
      [bat(3), lamp('l1'), lamp('l2'), part('sw', 'switch', { closed: false })],
      [['bat:a', 'l1:a'], ['l1:b', 'bat:b'], ['bat:a', 'sw:a'], ['sw:b', 'l2:a'], ['l2:b', 'bat:b']],
    )
    const got = found(doc)
    expect(got.has('series')).toBe(false)
    expect(got.has('parallel')).toBe(false)
  })

  it('ignores a popped lamp and a lamp shorted by a wire', () => {
    const shorted = seriesLamps()
    shorted.wires.push({ id: 'short', from: 'l2:a', to: 'l2:b' })
    for (const got of [found(parallelLamps(), poppedHealth('l2')), found(shorted)]) {
      expect(got.has('series')).toBe(false)
      expect(got.has('parallel')).toBe(false)
    }
  })

  it('wants it both ways round: a lamp feeding two others is not in series with either', () => {
    const doc = w3(
      [bat(9), lamp('l1'), lamp('l2'), lamp('l3')],
      [['bat:a', 'l1:a'], ['l1:b', 'l2:a'], ['l1:b', 'l3:a'], ['l2:b', 'bat:b'], ['l3:b', 'bat:b']],
    )
    const got = found(doc)
    expect(got.has('series')).toBe(false)
    expect(got.has('parallel')).toBe(true)
  })

  it('can hold both at once: two rows of two lamps', () => {
    const doc = w3(
      [bat(9), lamp('l1'), lamp('l2'), lamp('l3'), lamp('l4')],
      [
        ['bat:a', 'l1:a'], ['l1:b', 'l2:a'], ['l2:b', 'bat:b'],
        ['bat:a', 'l3:a'], ['l3:b', 'l4:a'], ['l4:b', 'bat:b'],
      ],
    )
    const got = found(doc)
    expect(got.has('series')).toBe(true)
    expect(got.has('parallel')).toBe(true)
  })
})

describe('holding: stacked', () => {
  /** 3 V and 1.5 V in a row, with a lamp and a resistor of `r` ohms side by side across the pair. */
  const rowLoad = (r: number): CircuitDoc =>
    w3(
      [bat(3), bat15(), lamp('l1'), ohms(r, 'r')],
      [['bat:b', 'b2:a'], ['bat:a', 'l1:a'], ['bat:a', 'r:a'], ['l1:b', 'b2:b'], ['r:b', 'b2:b']],
    )
  const throughLed = (closed: boolean): CircuitDoc =>
    w3(
      [bat(3), bat(3, 'b2'), res(330), led()],
      [['bat:b', 'b2:a'], ['bat:a', 'r:a'], ['r:b', 'led:a'], ...(closed ? [['led:b', 'b2:b'] as [`${string}:${string}`, `${string}:${string}`]] : [])],
    )

  it('holds when two batteries in a row give a lamp more than either one', () => {
    const doc = w3([bat(3), bat15(), lamp('l1')], [['bat:b', 'b2:a'], ['bat:a', 'l1:a'], ['l1:b', 'b2:b']])
    expect(found(doc).has('stacked')).toBe(true)
  })

  it('holds for 3 V and 3 V in a row through a resistor and an LED, though the LED gets only its own 1.8 V', () => {
    expect(found(throughLed(true)).has('stacked')).toBe(true)
  })

  it('does not hold for the same circuit with the loop open', () => {
    expect(found(throughLed(false)).has('stacked')).toBe(false)
  })

  it('needs the volts to beat the largest battery by more than 0.1 V', () => {
    expect(found(rowLoad(4.7)).has('stacked')).toBe(false) // the pair gives the load about 3.06 V
    expect(found(rowLoad(5.5)).has('stacked')).toBe(true) // and about 3.16 V
  })

  it('does not hold for batteries side by side, equal or not', () => {
    const side = (b2: PlacedPart) => w3(
      [bat(3), b2, lamp('l1')],
      [['bat:a', 'b2:a'], ['bat:b', 'b2:b'], ['bat:a', 'l1:a'], ['l1:b', 'bat:b']],
    )
    expect(found(side(bat(3, 'b2'))).has('stacked')).toBe(false)
    expect(found(side(bat(9, 'b2'))).has('stacked')).toBe(false)
  })

  it('does not hold for two batteries against each other', () => {
    const doc = w3(
      [bat(9), bat(3, 'b2'), lamp('l1')],
      [['bat:a', 'b2:a'], ['bat:b', 'l1:a'], ['l1:b', 'b2:b']],
    )
    expect(found(doc).has('stacked')).toBe(false)
  })

  it('does not hold for a lone battery', () => {
    expect(found(oneLamp()).has('stacked')).toBe(false)
  })

  it('does not hold for the volts a dangling LED seems to have', () => {
    // An LED hanging by one leg from a tall stack reads over 13 V, with no current and nothing to see.
    const doc = w3(
      [bat(9, 'b1'), bat(9, 'b2'), bat(9, 'b3'), bat(9, 'b4'), led()],
      [['b1:a', 'b2:b'], ['b2:a', 'b3:b'], ['b3:a', 'b4:b'], ['b4:a', 'led:b']],
    )
    expect(found(doc).has('stacked')).toBe(false)
  })
})

describe('holding: band', () => {
  const trio = () => parallel(bat(3), lamp('l1'), buzzer(), motor())

  it('holds with a lamp, a buzzer and a motor all on', () => {
    expect(found(trio()).has('band')).toBe(true)
  })

  it('takes an LED as the light', () => {
    const doc = w3(
      [bat(9), res(330), led(), buzzer(), motor(), part('r2', 'resistor', { ohms: 10 })],
      [['bat:a', 'r:a'], ['r:b', 'led:a'], ['led:b', 'bat:b'], ['bat:a', 'bz:a'], ['bz:b', 'bat:b'], ['bat:a', 'r2:a'], ['r2:b', 'm:a'], ['m:b', 'bat:b']],
    )
    expect(found(doc).has('band')).toBe(true)
  })

  it('does not hold with the motor still', () => {
    const doc = trio()
    doc.wires = doc.wires.filter((w) => w.to !== 'm:a')
    expect(found(doc).has('band')).toBe(false)
  })
})

describe('holding: unsolved and skipped', () => {
  beforeEach(() => vi.mocked(solve).mockClear())

  it('returns only pop when there is no solved result', () => {
    const doc = parallel(bat(3), lamp('l1'), lamp('l2'), led())
    const o = observe(doc, poppedHealth('led'), true)
    expect([...holding({ ...o, result: null }, new Set())]).toEqual(['pop'])
    expect([...holding({ ...o, result: { ok: false, reason: 'no-converge' } }, new Set())]).toEqual(['pop'])
  })

  it('returns nothing and solves nothing when every id is skipped', () => {
    const o = observe(parallelLamps(), poppedHealth('none'), true)
    vi.mocked(solve).mockClear()
    expect(holding(o, new Set<DiscoveryId>(DISCOVERY_IDS)).size).toBe(0)
    expect(solve).not.toHaveBeenCalled()
  })

  it('runs no extra solve with one lit lamp', () => {
    const o = observe(oneLamp())
    vi.mocked(solve).mockClear()
    holding(o, new Set())
    expect(solve).not.toHaveBeenCalled()
  })

  it('runs no extra solve once series and parallel are skipped', () => {
    const o = observe(parallelLamps())
    vi.mocked(solve).mockClear()
    holding(o, new Set<DiscoveryId>(['series', 'parallel']))
    expect(solve).not.toHaveBeenCalled()
  })
})

describe('holding: lamp pair memo', () => {
  const probe = (): CircuitDoc => ({ ...parallelLamps(), parts: [...parallelLamps().parts, part('s', 'ldr', { light: 0.5 }), part('k', 'knob', { ohms: 1000, position: 0.5 })] })
  const none = new Set<DiscoveryId>()
  const memoed = (doc: CircuitDoc, memo: PairMemo) => {
    const o = observe(doc)
    vi.mocked(solve).mockClear()
    const got = holding(o, none, memo)
    return { got, extra: vi.mocked(solve).mock.calls.length }
  }
  const fresh = (): PairMemo => ({ key: '', verdict: new Set() })

  it('probes once, then reuses the verdict while only the light or a slider moves', () => {
    const memo = fresh(), base = probe()
    const first = memoed(base, memo)
    expect(first.extra).toBeGreaterThan(0)
    for (const doc of [setParams(base, 's', { light: 0.1 }), setParams(base, 'k', { position: 0.9 })]) {
      const next = memoed(doc, memo)
      expect(next.extra).toBe(0)
      expect([...next.got].sort()).toEqual([...first.got].sort())
    }
    expect(first.got.has('parallel')).toBe(true)
  })

  it('probes again when a different lamp set is lit, or the circuit is rewired', () => {
    const memo = fresh(), base = probe()
    memoed(base, memo)
    const opened = w3(
      [bat(3), lamp('l1'), lamp('l2'), part('sw', 'switch', { closed: true })],
      [['bat:a', 'l1:a'], ['l1:b', 'bat:b'], ['bat:a', 'sw:a'], ['sw:b', 'l2:a'], ['l2:b', 'bat:b']],
    )
    const m2 = fresh()
    expect(memoed(opened, m2).got.has('parallel')).toBe(true)
    const cut = memoed(setParams(opened, 'sw', { closed: false }), m2)
    expect(cut.got.has('parallel')).toBe(false)
    const rewired = { ...base, wires: [...base.wires, { id: 'x', from: 'k:a' as const, to: 's:a' as const }] }
    const again = memoed(rewired, memo)
    expect(again.extra).toBeGreaterThan(0)
    expect(again.got.has('parallel')).toBe(true)
  })
})

describe('discovery content', () => {
  const words = (s: string) => s.split(/\s+/).filter(Boolean).length

  it('has the twelve discoveries in the order of their ids', () => {
    expect(DISCOVERY_IDS).toHaveLength(12)
    expect(DISCOVERIES.map((d) => d.id)).toEqual([...DISCOVERY_IDS])
  })

  it('uses the brief Spanish names', () => {
    expect(DISCOVERIES.map((d) => d.name.es)).toEqual([
      '¡Pum!', 'Al revés', 'Marcha atrás', '¡Despegue!', 'En fila', 'Cada uno su camino',
      'Doble fuerza', 'Orquesta', 'Luz que suena', 'Dedo mágico', 'Imán secreto', 'Medidor',
    ])
  })

  it('writes every text in both languages, short and with no semicolons', () => {
    for (const d of DISCOVERIES) {
      for (const field of ['name', 'found', 'riddle'] as const) {
        for (const lang of ['es', 'en'] as const) {
          const text = d[field][lang]
          const where = `${d.id}.${field}.${lang}`
          expect(text.trim(), where).not.toBe('')
          expect(words(text), where).toBeLessThanOrEqual(25)
          expect(text, where).not.toContain(';')
        }
      }
    }
  })
})
