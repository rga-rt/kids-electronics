import { describe, expect, it } from 'vitest'
import type { DiscoveryId } from '../../content/discoveries'
import { createDiscoveryTracker, rewireKey, type Observation } from '../../lib/discover'
import { toNetlist, type CircuitDoc } from '../../lib/circuit/doc'
import { solve } from '../../engine/solve'
import { Transient } from '../../engine/transient'
import type { Netlist, NetPart, SolveResult } from '../../engine/types'
import { bat as cellNet, cap, counter, res, timer555 } from '../engine/fixtures'
import type { PartHealth } from '../../engine/health'
import { bat, btn, healthy, lamp, loop, part, poppedHealth } from './fixtures/world1-docs'
import { buzzer, motor, parallel } from './fixtures/world2-docs'
import { countBench } from './fixtures/world4-docs'
import { buttonLed, doorAlarm, lightBuzzer, lightEye, magnetAt, setParams, touchBuzzer, w3 } from './fixtures/world3-docs'

function observe(doc: CircuitDoc, extra: Partial<Observation> = {}, health: Record<string, PartHealth> = healthy): Observation {
  const net = toNetlist(doc, health)
  return { doc, health, net, result: solve(net), launched: false, reading: null, ...extra }
}
const none = new Set<DiscoveryId>()
const empty: CircuitDoc = { parts: [], wires: [] }
const twoLampsDoc = parallel(bat(3), lamp('l1'), lamp('l2'))
const twoLamps = () => twoLampsDoc
/** A tracker opened on `start`, baselined on it, then fed each doc. */
function run(start: CircuitDoc, ...docs: CircuitDoc[]): DiscoveryId[][] {
  const t = createDiscoveryTracker()
  t.open(start)
  t.see(observe(start), none)
  return docs.map((d) => t.see(observe(d), none))
}

describe('rewireKey', () => {
  it('ignores positions, switches and sliders, order and wire direction', () => {
    const a = buttonLed()
    const moved = { parts: [...a.parts].reverse().map((p) => ({ ...p, x: 50, rotation: 90 as const, params: p.kind === 'button' ? { closed: true } : p.params })), wires: a.wires.map((w) => ({ ...w, from: w.to, to: w.from })) }
    expect(rewireKey(moved)).toBe(rewireKey(a))
  })
  it('changes with battery volts, resistor ohms, wires and parts', () => {
    const a = loop(bat(3), lamp('l1'))
    expect(rewireKey(loop(bat(9), lamp('l1')))).not.toBe(rewireKey(a))
    expect(rewireKey(loop(bat(3), lamp('l2')))).not.toBe(rewireKey(a))
    const r1 = loop(bat(3), part('r', 'resistor', { ohms: 100 }))
    expect(rewireKey(loop(bat(3), part('r', 'resistor', { ohms: 220 })))).not.toBe(rewireKey(r1))
    const w = a.wires[0]!
    expect(rewireKey({ ...a, wires: [{ ...w, to: a.wires[1]!.to }, ...a.wires.slice(1)] })).not.toBe(rewireKey(a))
    expect(rewireKey({ ...a, wires: a.wires.slice(1) })).not.toBe(rewireKey(a))
  })
})

describe('tracker: edited and baseline', () => {
  it('returns nothing for a working circuit seen again', () => {
    expect(run(twoLamps(), twoLamps(), twoLamps())).toEqual([[], []])
  })
  it('returns nothing for presses and slides only', () => {
    expect(run(lightBuzzer(), setParams(lightBuzzer(), 's', { light: 0.9 }), setParams(lightBuzzer(), 's', { light: 0.1 }))).toEqual([[], []])
    expect(run(buttonLed(), setParams(buttonLed(), 'bt', { closed: true }))).toEqual([[]])
  })
  it('awards parallel once when built from an empty bench', () => {
    expect(run(empty, twoLamps(), twoLamps())).toEqual([['parallel'], []])
  })
  it('awards a stale fact after it was seen false and rebuilt', () => {
    const series = loop(bat(3), lamp('l1'), lamp('l2'))
    const broken = { ...series, wires: series.wires.slice(1) }
    expect(run(series, broken, series)).toEqual([[], ['series']])
  })
  it('does not award a part popped at open', () => {
    const t = createDiscoveryTracker()
    const doc = loop(bat(9), part('led', 'led', { color: 'red' }))
    const h = poppedHealth('led')
    t.open(doc)
    t.see(observe(doc, {}, h), none)
    expect(t.see(observe(loop(bat(9), part('led', 'led', { color: 'red' }), lamp('l1')), {}, h), none)).toEqual([])
  })
  it('never returns an id in found', () => {
    const t = createDiscoveryTracker()
    t.open(empty); t.see(observe(empty), none)
    expect(t.see(observe(twoLamps()), new Set<DiscoveryId>(['parallel']))).toEqual([])
  })
  it('open forgets everything', () => {
    const t = createDiscoveryTracker()
    const spin = (flip: boolean) => w3([bat(3), motor()], flip ? [['bat:a', 'm:b'], ['m:a', 'bat:b']] : [['bat:a', 'm:a'], ['m:b', 'bat:b']])
    const fwd = spin(false), back = spin(true)
    t.open(empty); t.see(observe(empty), none)
    t.see(observe(fwd), none)
    t.open(empty); t.see(observe(empty), none)
    expect(t.see(observe(back), none)).toEqual([])
  })
})

describe('tracker: presses and order of calls', () => {
  it('a fact made by a press is not earned by an unrelated edit, only after break and rebuild', () => {
    const t = createDiscoveryTracker()
    const lamps = w3([bat(3), btn('bt'), lamp('l1'), lamp('l2')], [['bat:a', 'bt:a'], ['bt:b', 'l1:a'], ['bt:b', 'l2:a'], ['l1:b', 'bat:b'], ['l2:b', 'bat:b']])
    const pressed = setParams(lamps, 'bt', { closed: true })
    t.open(lamps); t.see(observe(lamps), none)
    expect(t.see(observe(pressed), none)).toEqual([])
    const extra = { ...pressed, parts: [...pressed.parts, part('r9', 'resistor', { ohms: 10 })] }
    expect(t.see(observe(extra), none)).toEqual([])
    expect(t.see(observe({ ...extra, wires: extra.wires.slice(1) }), none)).toEqual([])
    expect(t.see(observe(extra), none)).toEqual(['parallel'])
  })
  it('a see before open acts as the open: it is the baseline and returns nothing', () => {
    const t = createDiscoveryTracker()
    expect(t.see(observe(twoLamps()), none)).toEqual([])
    expect(t.see(observe(twoLamps()), none)).toEqual([])
  })
})

describe('tracker: backwards', () => {
  it('does not award two motors spinning opposite ways', () => {
    const two = w3([bat(3), motor('m1'), motor('m2')], [['bat:a', 'm1:a'], ['m1:b', 'bat:b'], ['bat:a', 'm2:b'], ['m2:a', 'bat:b']])
    expect(run(empty, two, two)).toEqual([[], []])
  })
  const spin = (flip: boolean) => w3([bat(3), motor()], flip ? [['bat:a', 'm:b'], ['m:a', 'bat:b']] : [['bat:a', 'm:a'], ['m:b', 'bat:b']])
  it('awards a motor seen spinning both ways', () => {
    expect(run(empty, spin(false), spin(true))).toEqual([[], ['backwards']])
  })
  it('does not award one direction only', () => {
    expect(run(empty, spin(false), spin(false))).toEqual([[], []])
  })
  it('ignores spins made before the first rewiring', () => {
    const t = createDiscoveryTracker()
    t.open(spin(false)); t.see(observe(spin(false)), none)
    t.see(observe(spin(true)), none)
    const edited = { ...spin(true), parts: [...spin(true).parts, part('r', 'resistor', { ohms: 100 })] }
    expect(t.see(observe(edited), none)).toEqual([])
  })
})

describe('tracker: lightSound', () => {
  const base = lightBuzzer(), eye = lightEye()
  const bright = () => setParams(base, 's', { light: 1 })
  const dark = () => setParams(base, 's', { light: 0 })
  const edit = (d: CircuitDoc) => ({ ...d, parts: d.parts.map((p) => (p.kind === 'resistor' ? { ...p, params: { ohms: 470 } } : p)) })
  it('awards a buzzer that goes on or off with the light', () => {
    const t = createDiscoveryTracker()
    t.open(empty); t.see(observe(empty), none)
    t.see(observe(bright()), none)
    expect(t.see(observe(dark()), none)).toEqual(['lightSound'])
  })
  it('awards nothing when an LED, not a buzzer, changes', () => {
    const t = createDiscoveryTracker()
    t.open(empty); t.see(observe(empty), none)
    t.see(observe(setParams(eye, 's', { light: 1 })), none)
    expect(t.see(observe(setParams(eye, 's', { light: 0 })), none)).not.toContain('lightSound')
  })
  it('awards nothing when two params differ', () => {
    const t = createDiscoveryTracker()
    t.open(empty); t.see(observe(empty), none)
    t.see(observe(bright()), none)
    expect(t.see(observe(edit(dark())), none)).toEqual([])
  })
})

describe('tracker: touch', () => {
  const held = (d: CircuitDoc, closed: boolean) => setParams(d, 's', { closed })
  const tb = touchBuzzer()
  it('awards an output active only while the pad is closed', () => {
    const t = createDiscoveryTracker()
    t.open(empty); t.see(observe(empty), none)
    t.see(observe(held(tb, false)), none)
    expect(t.see(observe(held(tb, true)), none)).toEqual(['touch'])
  })
  it('awards nothing for a pad that only turns something off', () => {
    // a buzzer fed straight from the battery is on regardless; the pad adds nothing, closed or not
    const t = createDiscoveryTracker()
    t.open(empty); t.see(observe(empty), none)
    const doc = w3([bat(9), part('s', 'touch', { closed: false }), buzzer()], [['bat:a', 'bz:a'], ['bz:b', 's:a'], ['s:b', 'bat:b']])
    t.see(observe(held(doc, true)), none)
    expect(t.see(observe(held(doc, false)), none)).toEqual([])
  })
})

describe('tracker: magnet', () => {
  const door = doorAlarm()
  it('awards a reed whose outputs change with the magnet', () => {
    const t = createDiscoveryTracker()
    t.open(empty); t.see(observe(empty), none)
    t.see(observe(magnetAt(door, false)), none)
    expect(t.see(observe(magnetAt(door, true)), none)).toEqual(['magnet'])
  })
  it('awards nothing when both params change', () => {
    const t = createDiscoveryTracker()
    t.open(empty); t.see(observe(empty), none)
    t.see(observe(magnetAt(door, false)), none)
    const other = setParams(magnetAt(door, true), 'bat', { voltage: 3 })
    expect(t.see(observe(other), none)).toEqual([])
  })
})

describe('tracker: meter', () => {
  const rd = (quantity: 'volts' | 'amps', value: number) => observe(twoLamps(), { reading: { quantity, value } })
  const start = () => { const t = createDiscoveryTracker(); t.open(empty); t.see(observe(empty), none); return t }
  it('awards after a volts and an amps reading', () => {
    const t = start()
    expect(t.see(rd('volts', 2), none)).not.toContain('meter')
    expect(t.see(rd('amps', 0.01), none)).toContain('meter')
  })
  it('awards nothing for volts only, or for tiny readings', () => {
    const t = start()
    t.see(rd('volts', 2), none); t.see(rd('volts', 3), none)
    expect(t.see(rd('amps', 0.0001), none)).not.toContain('meter')
  })
  it('ignores readings taken before the first rewiring', () => {
    const t = start()
    t.see(rd('volts', 2), none); t.see(rd('amps', 0.01), none)
    const edited = { ...twoLampsDoc, parts: [...twoLampsDoc.parts, part('r', 'resistor', { ohms: 100 })] }
    expect(t.see(observe(edited), none)).toEqual([])
  })
  it('ignores the baseline reading', () => {
    const t = createDiscoveryTracker()
    t.open(empty)
    t.see(rd('volts', 2), none)
    expect(t.see(rd('amps', 0.01), none)).not.toContain('meter')
  })
})


describe('the clock discovery', () => {
  const astable = (kind: 'led' | 'lamp' | 'buzzer' = 'led', extra: NetPart[] = []): Netlist => ({
    parts: [
      cellNet(9), res('R1', 'p', 'd', 10000), res('R2', 'd', 't', 100000), cap('C', 't', 'n', 10e-6),
      timer555('U', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
      res('RL', 'o', 'l', kind === 'lamp' ? 5 : 470), { id: 'L', kind, nodes: { a: 'l', b: 'n' }, params: kind === 'led' ? { color: 'red' } : {} },
      ...extra,
    ],
  })
  const noDoc: CircuitDoc = { parts: [], wires: [] }
  // The kid has rewired (a part added) before the frames: `clock` counts only after an edit, like the other discoveries.
  const editedDoc: CircuitDoc = { parts: [part('x', 'resistor', { ohms: 100 })], wires: [] }
  const frame = (net: Netlist, result: SolveResult, t?: number, health: Record<string, PartHealth> = {}, doc: CircuitDoc = editedDoc): Observation =>
    ({ doc, health, net, result, launched: false, reading: null, t })
  const fresh = () => { const t = createDiscoveryTracker(); t.open(noDoc); return t }
  /** Runs the real astable for `seconds`; returns what was earned (all frames). */
  function runReal(t: ReturnType<typeof createDiscoveryTracker>, net: Netlist, seconds: number, found: ReadonlySet<DiscoveryId> = none): DiscoveryId[] {
    const tr = new Transient(net)
    const out: DiscoveryId[] = []
    for (let k = 0; k < Math.round(seconds / 0.002); k++) { const r = tr.advance(0.002); out.push(...t.see(frame(net, r.result, r.t), found)) }
    return out
  }

  it.each(['led', 'lamp', 'buzzer'] as const)('is earned once by a real astable with a %s on OUT', (kind) => {
    const earned = runReal(fresh(), astable(kind), 6)
    expect(earned.filter((id) => id === 'clock')).toEqual(['clock'])
    expect(earned.filter((id) => id !== 'clock')).toEqual([])
  })

  it('is earned once even if it keeps blinking, and not when already found', () => {
    const t = fresh()
    const net = astable()
    expect(runReal(t, net, 12)).toEqual(['clock'])
    expect(runReal(fresh(), net, 6, new Set<DiscoveryId>(['clock']))).toEqual([])
  })

  it('a loaded blinking circuit the kid never edits does not earn it; after an edit it earns about five seconds later', () => {
    const t = fresh()
    const net = astable()
    const tr = new Transient(net)
    const out: DiscoveryId[] = []
    for (let k = 0; k < 4000; k++) { const r = tr.advance(0.002); out.push(...t.see(frame(net, r.result, r.t, {}, noDoc), none)) } // 8 s untouched
    expect(out).toEqual([])
    const edited = astable('led', [res('tag', 'p', 'n', 1e9)]) // the kid adds a part: a new circuit, the count restarts
    let earnedAt = 0
    for (let k = 0; k < 4000 && !earnedAt; k++) { const r = tr.advance(0.002); if (t.see(frame(edited, r.result, r.t), none).includes('clock')) earnedAt = r.t - 8 }
    expect(earnedAt).toBeGreaterThan(3)
    expect(earnedAt).toBeLessThan(6.5)
  })

  it('is not earned by a 555 with no capacitor, which flips every step (33 ms frames, flagged as the engine flags them)', () => {
    const net = astable()
    const noCap: Netlist = { parts: net.parts.filter((p) => p.id !== 'C') }
    const t = fresh()
    const tr = new Transient(noCap)
    const out: DiscoveryId[] = []
    for (let k = 0; k < 600; k++) { const r = tr.advance(0.033); out.push(...t.see({ ...frame(noCap, r.result, r.t), flicker: r.flicker }, none)) }
    expect(out).toEqual([])
  })

  it('a jump every second (fast-forward) restarts the count, so it is never earned', () => {
    const t = fresh()
    const net = astable()
    const tr = new Transient(net)
    const out: DiscoveryId[] = []
    for (let k = 0; k < 4000; k++) {
      const r = tr.advance(0.002)
      out.push(...t.see(frame(net, r.result, r.t), none))
      if (k % 500 === 499) out.push(...t.see({ ...frame(net, r.result, r.t), jumped: true }, none))
    }
    expect(out).toEqual([])
  })

  it('does not fire before enough time has passed', () => {
    expect(runReal(fresh(), astable(), 1.5)).toEqual([])
  })

  it('never fires in a DC circuit, however a result blinks', () => {
    const net: Netlist = { parts: [cellNet(3), { id: 'L', kind: 'lamp', nodes: { a: 'p', b: 'n' }, params: {} }] }
    const t = fresh()
    const on = solve(net)
    const out: DiscoveryId[] = []
    for (let k = 0; k <= 1000; k++) {
      const r = (Math.floor(k / 50) % 2 === 0 ? on : { ...on, parts: { L: { current: 0, voltage: 0 } } }) as SolveResult
      out.push(...t.see(frame(net, r, k * 0.01), none))
    }
    expect(out).toEqual([])
  })

  it('a netlist change every half second (a switch flipped fast) never earns it', () => {
    const t = fresh()
    const tr = new Transient(astable())
    const out: DiscoveryId[] = []
    for (let k = 0; k < 4000; k++) {
      const r = tr.advance(0.002)
      const net = astable('led', [res(`tag${Math.floor(k / 200)}`, 'p', 'n', 1e9)]) // new reference and key every 0.4 s
      out.push(...t.see(frame(net, r.result, r.t), none))
    }
    expect(out).toEqual([])
  })

  it('a change midway restarts the count', () => {
    const t = fresh()
    const a = astable()
    const tr = new Transient(a)
    const out: DiscoveryId[] = []
    let r = tr.advance(0.002)
    out.push(...t.see(frame(a, r.result, r.t), none))
    for (let k = 0; k < 2000; k++) { r = tr.advance(0.002); out.push(...t.see(frame(a, r.result, r.t), none)) } // 4 s: not yet three cycles
    expect(out).toEqual([])
    const changed = astable('led', [res('tag', 'p', 'n', 1e9)])
    for (let k = 0; k < 1000; k++) { r = tr.advance(0.002); out.push(...t.see(frame(changed, r.result, r.t), none)) } // 2 s more: would have passed without the reset
    expect(out).toEqual([])
  })

  it('ignores ok:false frames and a backwards t', () => {
    const net = astable()
    const t = fresh()
    const bad: SolveResult = { ok: false, reason: 'no-converge' }
    const out: DiscoveryId[] = []
    for (let k = 0; k < 3000; k++) out.push(...t.see(frame(net, bad, k * 0.002), none))
    expect(out).toEqual([])
    const tr = new Transient(net)
    for (let k = 0; k < 3000; k++) { const r = tr.advance(0.002); out.push(...t.see(frame(net, r.result, 6 - r.t), none)) }
    expect(out).toEqual([])
  })

  it('without t nothing is fed', () => {
    const net = astable()
    const tr = new Transient(net)
    const t = fresh()
    const out: DiscoveryId[] = []
    for (let k = 0; k < 3000; k++) { const r = tr.advance(0.002); out.push(...t.see(frame(net, r.result, undefined), none)) }
    expect(out).toEqual([])
  })

  it('does not change what series, parallel and stacked do in time circuits', () => {
    const t = fresh()
    const net = astable()
    const tr = new Transient(net)
    const all: DiscoveryId[] = []
    for (let k = 0; k < 3000; k++) { const r = tr.advance(0.002); all.push(...t.see(frame(net, r.result, r.t), none)) }
    expect(all).not.toContain('series'); expect(all).not.toContain('parallel'); expect(all).not.toContain('stacked')
  })
})

describe('the count discovery', () => {
  /** A 555 at about 3.4 Hz clocking a counter: `leds` LEDs on Q0 up, sharing one 330 Ω, Q`leds` tied to RST when `loop`. */
  const chaser = (leds = 3, loop = true, extra: NetPart[] = []): Netlist => ({
    parts: [
      cellNet(9), res('R1', 'p', 'd', 1000), res('R2', 'd', 't', 20000), cap('C', 't', 'n', 10e-6),
      timer555('U', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
      counter('N', { gnd: 'n', vcc: 'p', clk: 'o', ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`q${i}`, `q${i}`])), ...(loop ? { rst: `q${leds}` } : {}) }),
      ...Array.from({ length: leds }, (_, i): NetPart => ({ id: `L${i}`, kind: 'led', nodes: { a: `q${i}`, b: 'k' }, params: { color: 'red' } })),
      res('RL', 'k', 'n', 330),
      ...extra,
    ],
  })
  const editedDoc: CircuitDoc = { parts: [part('x', 'resistor', { ohms: 100 })], wires: [] }
  const frame = (net: Netlist, result: SolveResult, t: number, doc: CircuitDoc = editedDoc): Observation =>
    ({ doc, health: {}, net, result, launched: false, reading: null, t })
  const fresh = () => { const t = createDiscoveryTracker(); t.open({ parts: [], wires: [] }); return t }
  function runReal(t: ReturnType<typeof createDiscoveryTracker>, net: Netlist, seconds: number, opts: { found?: ReadonlySet<DiscoveryId>; doc?: CircuitDoc; jumpEvery?: number } = {}): DiscoveryId[] {
    const tr = new Transient(net)
    const out: DiscoveryId[] = []
    for (let k = 0; k < Math.round(seconds / 0.033); k++) {
      const r = tr.advance(0.033)
      out.push(...t.see({ ...frame(net, r.result, r.t, opts.doc), flicker: r.flicker }, opts.found ?? none))
      if (opts.jumpEvery && k % opts.jumpEvery === opts.jumpEvery - 1) out.push(...t.see({ ...frame(net, r.result, r.t, opts.doc), jumped: true }, opts.found ?? none))
    }
    return out
  }

  it('is earned once when three LEDs on a counter each light alone twice', () => {
    const earned = runReal(fresh(), chaser(3), 8)
    expect(earned.filter((id) => id === 'count')).toEqual(['count'])
  })

  it('is earned by the w4-p7 chaser too (five LEDs, Q5 to RST)', () => {
    expect(runReal(fresh(), chaser(5), 10)).toContain('count')
  })

  it('is not earned with only two LEDs, when already found, or with RST held high', () => {
    expect(runReal(fresh(), chaser(2), 10)).not.toContain('count')
    expect(runReal(fresh(), chaser(3), 10, { found: new Set<DiscoveryId>(['count']) })).not.toContain('count')
    const held: Netlist = { parts: chaser(3, false).parts.map((p) => (p.id === 'N' ? { ...p, nodes: { ...p.nodes, rst: 'p' } } : p)) }
    expect(runReal(fresh(), held, 10)).not.toContain('count')
  })

  it('needs an edit: a loaded chaser the kid never touched does not earn it', () => {
    expect(runReal(fresh(), chaser(3), 10, { doc: { parts: [], wires: [] } })).not.toContain('count')
  })

  it('a jump every second (fast-forward) restarts it, so it is never earned', () => {
    expect(runReal(fresh(), chaser(3), 12, { jumpEvery: 30 })).not.toContain('count')
  })

  it('a button that clocks a counter earns it: presses are not a new circuit', () => {
    const counted = (closed: boolean): Netlist => ({
      parts: [
        cellNet(9), { id: 'S', kind: 'button', nodes: { a: 'p', b: 'c' }, params: { closed } },
        counter('N', { gnd: 'n', vcc: 'p', clk: 'c', q0: 'q0', q1: 'q1', q2: 'q2' }),
        ...[0, 1, 2].map((i): NetPart => ({ id: `L${i}`, kind: 'led', nodes: { a: `q${i}`, b: 'k' }, params: { color: 'red' } })),
        res('RL', 'k', 'n', 330),
      ],
    })
    const t = fresh()
    const tr = new Transient(counted(false))
    const out: DiscoveryId[] = []
    const show = (net: Netlist, seconds: number) => {
      tr.setNetlist(net)
      for (let k = 0; k < Math.round(seconds / 0.033); k++) { const r = tr.advance(0.033); out.push(...t.see({ ...frame(net, r.result, r.t), flicker: r.flicker }, none)) }
    }
    show(counted(false), 0.5)
    for (let n = 0; n < 8; n++) { show(counted(true), 0.3); show(counted(false), 0.5) }
    expect(out).toContain('count')
  })

  it('is not earned by three buttons each lighting its own LED in turn, beside a counter that is unwired or powered', () => {
    for (const pins of [{}, { gnd: 'n', vcc: 'p' }]) {
      const buttons = (pressed: number | null): Netlist => ({
        parts: [
          cellNet(9), counter('N', pins),
          ...[0, 1, 2].flatMap((i): NetPart[] => [
            { id: `S${i}`, kind: 'button', nodes: { a: 'p', b: `s${i}` }, params: { closed: pressed === i } },
            res(`R${i}`, `s${i}`, `l${i}`, 330), { id: `L${i}`, kind: 'led', nodes: { a: `l${i}`, b: 'n' }, params: { color: 'red' } },
          ]),
        ],
      })
      const t = fresh()
      const tr = new Transient(buttons(null))
      const out: DiscoveryId[] = []
      const show = (net: Netlist, seconds: number) => {
        tr.setNetlist(net)
        for (let k = 0; k < Math.round(seconds / 0.033); k++) { const r = tr.advance(0.033); out.push(...t.see({ ...frame(net, r.result, r.t), flicker: r.flicker }, none)) }
      }
      for (let lap = 0; lap < 4; lap++) for (const i of [0, 1, 2]) { show(buttons(i), 0.3); show(buttons(null), 0.3) }
      expect(out, JSON.stringify(pins)).not.toContain('count')
    }
  })

  it('is not earned by LEDs taking turns with no counter', () => {
    // Scripted results: three LEDs (beside a capacitor, so the circuit is a time circuit) light alone in turn, three laps.
    const net: Netlist = {
      parts: [cellNet(9), cap('C', 'p', 'n', 10e-6), ...[0, 1, 2].map((i): NetPart => ({ id: `L${i}`, kind: 'led', nodes: { a: 'p', b: 'n' }, params: { color: 'red' } }))],
    }
    // The counter's count (its `out`) follows the lit LED, as a real chaser's does.
    const only = (lit: number): SolveResult => ({
      ok: true, iterations: 1, nodes: {}, islands: {},
      parts: { ...Object.fromEntries(net.parts.map((p) => [p.id, { current: p.id === `L${lit}` ? 0.02 : 0, voltage: 0 }])), N: { current: 0, voltage: 9, out: lit } },
    }) as unknown as SolveResult
    const t = fresh()
    const out: DiscoveryId[] = []
    for (let k = 0; k < 90; k++) out.push(...t.see(frame(net, only(Math.floor(k / 10) % 3), k * 0.033), none))
    expect(out).not.toContain('count')
    // The same frames with a counter in the netlist, stepping with the lights, do earn it: the counter is the only difference.
    const withChip: Netlist = { parts: [...net.parts, counter('N', { gnd: 'n', vcc: 'p' })] }
    const t2 = fresh()
    const out2: DiscoveryId[] = []
    for (let k = 0; k < 90; k++) out2.push(...t2.see(frame(withChip, only(Math.floor(k / 10) % 3), k * 0.033), none))
    expect(out2).toContain('count')
  })
})

describe('reversed beside a counter', () => {
  it('LEDs on Q pins sharing one resistor (an off LED reads reversed volts) do not earn reversed', () => {
    for (const leds of [2, 3]) expect(run(empty, countBench(leds)).flat(), `${leds} LEDs`).not.toContain('reversed')
  })
  it('an LED really backwards on a Q pin (its cathode on the lit Q0) still earns it', () => {
    const backwards = w3(
      [bat(9), part('n', 'counter4017'), part('l', 'led', { color: 'red' }), part('rl', 'resistor', { ohms: 330 })],
      [['bat:a', 'n:vcc'], ['bat:b', 'n:gnd'], ['n:rst', 'bat:b'], ['n:q0', 'l:b'], ['l:a', 'rl:a'], ['rl:b', 'bat:b']],
    )
    expect(run(empty, backwards).flat()).toContain('reversed')
  })
})
