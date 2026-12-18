import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { effectScope } from 'vue'
import { createProjectPlayer, HOLD_MS, type PlayerStore } from '../../composables/useProjectPlayer'
import { evaluate as defaultEvaluate } from '../../lib/checks'
import { WORLD_1 } from '../../content/world-1'
import { Transient } from '../../engine/transient'
import type { Check, Project } from '../../content/schema'
import type { NetPart, Netlist, SolveResult } from '../../engine/types'
import { fakeStore } from './fixtures/fake-player-store'
import { bat, cap, counter, res, timer555 } from '../engine/fixtures'

const p1 = WORLD_1.find((p) => p.id === 'w1-p1')!
const withCheck = (check: Check): Project => ({ ...p1, guided: [{ ...p1.guided[0]!, check }, ...p1.guided.slice(1)] })
const led = (id: string, a: string, b: string): NetPart => ({ id, kind: 'led', nodes: { a, b }, params: { color: 'red' } })
const button = (closed: boolean): NetPart => ({ id: 'S', kind: 'button', nodes: { a: 'trig', b: 'n' }, params: { closed } })

/** A netlist with one LED whose level is scripted through `closed`-like params: a battery, 330 Ω and the LED. */
const ledNet = (tag: number): Netlist => ({
  parts: [bat(3), res('R', 'p', 'x', 330), led('L', 'x', 'n'), res(`tag${tag}`, 'p', 'n', 1e9)],
})
const ok = (net: Netlist, lit: boolean): SolveResult => ({
  ok: true, iterations: 1, nodes: {}, islands: {},
  parts: Object.fromEntries(net.parts.map((p) => [p.id, { current: p.kind === 'led' && lit ? 0.02 : 0, voltage: 0 }])),
}) as unknown as SolveResult

function setup(check: Check, evaluate = defaultEvaluate) {
  const store = fakeStore()
  const seen: boolean[] = []
  const scope = effectScope()
  const player = scope.run(() => createProjectPlayer({
    project: withCheck(check), store: store as PlayerStore, record: vi.fn(), evaluate: (c, d, h, r, rd, time) => {
      const v = evaluate(c, d, h, r, rd, time)
      seen.push(v)
      return v
    },
  }))!
  player.start()
  return { store, player, seen }
}

describe('time checks in the player', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  /** Feeds a 2 Hz blink of the LED for `seconds` (every 10 ms), for one netlist. */
  const blink = (player: ReturnType<typeof setup>['player'], net: Netlist, seconds: number, from = 0) => {
    for (let k = Math.round(from * 100); k <= Math.round(seconds * 100); k++) {
      const t = k / 100
      player.onResult(ok(net, Math.floor(t * 4) % 2 === 0), net, t)
    }
  }

  it('feeds the watches with t, and passes a blinking LED', () => {
    const { player, seen } = setup({ type: 'blinks', kind: 'led', min: 1.6, max: 2.6 })
    blink(player, ledNet(0), 3)
    expect(seen.at(-1)).toBe(true)
  })

  it('without t nothing is fed', () => {
    const { player, seen } = setup({ type: 'blinks', kind: 'led' })
    const net = ledNet(0)
    for (let k = 0; k < 300; k++) player.onResult(ok(net, Math.floor(k / 25) % 2 === 0), net)
    expect(seen.at(-1)).toBe(false)
  })

  it('a netlist change resets the count', () => {
    const { player, seen } = setup({ type: 'blinks', kind: 'led' })
    blink(player, ledNet(0), 1.8) // 3 rising edges: not yet
    blink(player, ledNet(1), 2.2, 1.81) // a knob-nudge-like change: starts over
    expect(seen.at(-1)).toBe(false)
    blink(player, ledNet(1), 4, 2.21)
    expect(seen.at(-1)).toBe(true)
  })

  it('allOf[lit, blinks] is met only when both hold', async () => {
    const { player, store, seen } = setup({ type: 'allOf', checks: [{ type: 'hasPart', kind: 'battery' }, { type: 'blinks', kind: 'led' }] })
    blink(player, ledNet(0), 3)
    expect(seen.at(-1)).toBe(false) // no battery on the bench
    store.loadDoc({ parts: [{ id: 'b', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } }], wires: [] })
    // the bench doc changed but the results still answer the same netlist, so the blinking is kept and both parts hold
    player.onResult(ok(ledNet(0), true), ledNet(0), 3.01)
    expect(seen.at(-1)).toBe(true)
    await vi.advanceTimersByTimeAsync(HOLD_MS + 10)
    expect(player.step.value).toBe(1)
  })

  it('keys a netlist once per object, and a content change still resets', () => {
    const { player, seen } = setup({ type: 'blinks', kind: 'led' })
    const net = ledNet(0)
    const spy = vi.spyOn(JSON, 'stringify')
    blink(player, net, 1)
    const same = spy.mock.calls.filter(([v]) => v === net).length
    spy.mockRestore()
    expect(same).toBe(1) // 101 frames, one key
    // a new object with the same content does not reset: blinking carries on to a pass
    blink(player, structuredClone(net), 3, 1.01)
    expect(seen.at(-1)).toBe(true)
    // different content does
    const other = ledNet(1)
    blink(player, other, 3.6, 3.01)
    expect(seen.at(-1)).toBe(false)
  })

  it('a button held longer than the timeout is measured from the release', () => {
    const { player, seen } = setup({ type: 'holds', kind: 'led', min: 2, max: 3 })
    const pressed = ledNet(0)
    const released = ledNet(1)
    // LED on from t=0..1 while held, then (netlist change at release) on until 2.5 s after the release
    for (let k = 0; k <= 100; k++) player.onResult(ok(pressed, true), pressed, k / 100)
    for (let k = 0; k <= 400; k++) player.onResult(ok(released, k / 100 < 2.5), released, 1 + k / 100)
    expect(seen.at(-1)).toBe(true)
  })
})

describe('a fast-forward jump resets the time watches', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  /** LED on from 0 to 1.4 s (10 ms frames), a frame at 1.4 s that may be a jump, then on until 1.6 s and off. */
  const hold = (jump: boolean) => {
    const { player, seen } = setup({ type: 'holds', kind: 'led', min: 1.5, max: 3 })
    const net = ledNet(0)
    for (let k = 0; k <= 140; k++) player.onResult(ok(net, true), net, k / 100)
    player.onResult(ok(net, true), net, 1.4, false, jump)
    for (let k = 141; k <= 170; k++) player.onResult(ok(net, k <= 160), net, k / 100)
    return seen.at(-1)
  }
  it('a holds check 1.4 s into 1.5 s does not pass through a jump', () => {
    expect(hold(false)).toBe(true)
    expect(hold(true)).toBe(false)
  })

  // In the player a sequence needs a counter that steps (its `out`, the tick): the scripted counter follows the lit LED.
  const leds3 = (): Netlist => ({
    parts: [bat(3), res('R', 'p', 'x', 330), led('L0', 'x', 'n'), led('L1', 'x', 'n'), led('L2', 'x', 'n'), counter('N', {})],
  })
  const only = (net: Netlist, lit: number): SolveResult => ({
    ok: true, iterations: 1, nodes: {}, islands: {},
    parts: { ...Object.fromEntries(net.parts.map((p) => [p.id, { current: p.id === `L${lit}` ? 0.02 : 0, voltage: 0 }])), N: { current: 0, voltage: 3, out: lit } },
  }) as unknown as SolveResult
  /** The LEDs light in turn 0,1,2,0,1 (a frame each, 0.1 s apart), then a frame that may be a jump, then LED 2. */
  const chase = (jump: boolean) => {
    const { player, seen } = setup({ type: 'sequence', kind: 'led', min: 3 })
    const net = leds3()
    const order = [0, 1, 2, 0, 1]
    order.forEach((i, k) => player.onResult(only(net, i), net, k / 10))
    player.onResult(only(net, 1), net, 0.4, false, jump)
    player.onResult(only(net, 2), net, 0.5)
    return seen.at(-1)
  }
  it('a sequence watch forgets its laps on a jump', () => {
    expect(chase(false)).toBe(true)
    expect(chase(true)).toBe(false)
  })
  it('in the player, LEDs taking turns with no counter stepping are no sequence', () => {
    const { player, seen } = setup({ type: 'sequence', kind: 'led', min: 3 })
    const net: Netlist = { parts: leds3().parts.filter((p) => p.id !== 'N') }
    for (let k = 0; k < 12; k++) player.onResult(only(net, k % 3), net, k / 10)
    expect(seen.at(-1)).toBe(false)
  })
})

describe('time checks against the real engine', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('the 555 astable with an LED on OUT passes blinks after a few simulated seconds', () => {
    const net: Netlist = {
      parts: [
        bat(9), res('R1', 'p', 'd', 10000), res('R2', 'd', 't', 100000), cap('C', 't', 'n', 10e-6),
        timer555('U', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
        res('RL', 'o', 'l', 470), led('L', 'l', 'n'),
      ],
    }
    const { player, seen } = setup({ type: 'blinks', kind: 'led', min: 0.5, max: 0.9 })
    const tr = new Transient(net)
    let t = 0
    for (let k = 0; k < 3000 && !seen.at(-1); k++) {
      const r = tr.advance(0.002)
      t = r.t
      player.onResult(r.result, net, t)
    }
    expect(seen.at(-1)).toBe(true)
    expect(t).toBeLessThan(8)
    console.log(`astable blinks passed at ${t.toFixed(2)} s`)
  })

  it('a 555 with no capacitor (it flips every step) does not pass blinks, with or without bounds', () => {
    const net: Netlist = {
      parts: [
        bat(9), res('R1', 'p', 'd', 1000), res('R2', 'd', 't', 10000),
        timer555('U', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
        res('RL', 'o', 'l', 470), led('L', 'l', 'n'),
      ],
    }
    for (const check of [{ type: 'blinks', kind: 'led' }, { type: 'blinks', kind: 'led', min: 3 }] as Check[]) {
      const { player, seen } = setup(check)
      const tr = new Transient(net)
      for (let k = 0; k < 600; k++) {
        const r = tr.advance(0.033)
        player.onResult(r.result, net, r.t, r.flicker)
      }
      expect(seen.at(-1)).toBe(false)
      // The same frames without the flag are the aliasing ghost the flag exists for.
      const ghost = setup(check)
      const tr2 = new Transient(net)
      for (let k = 0; k < 600; k++) { const r = tr2.advance(0.033); ghost.player.onResult(r.result, net, r.t) }
      expect(ghost.seen.at(-1)).toBe(true)
    }
  })

  /** A 555 at about 3.4 Hz (1 kΩ, 20 kΩ, 10 µF) clocking a counter, LEDs on Q0 to Q2 sharing one 330 Ω, Q3 tied to RST. */
  const chaser3: Netlist = {
    parts: [
      bat(9), res('R1', 'p', 'd', 1000), res('R2', 'd', 't', 20000), cap('C', 't', 'n', 10e-6),
      timer555('U', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
      counter('N', { gnd: 'n', vcc: 'p', clk: 'o', rst: 'q3', q0: 'q0', q1: 'q1', q2: 'q2', q3: 'q3' }),
      led('L0', 'q0', 'k'), led('L1', 'q1', 'k'), led('L2', 'q2', 'k'), res('RL', 'k', 'n', 330),
    ],
  }

  it('a 555 clocking a counter passes sequence through the player, and a jump every second keeps it from passing', () => {
    const run = (jumpEvery: number | null) => {
      const { player, seen } = setup({ type: 'sequence', kind: 'led', min: 3 })
      const tr = new Transient(chaser3)
      let passedAt: number | null = null
      for (let k = 0; k < 360 && passedAt === null; k++) {
        const r = tr.advance(0.033)
        player.onResult(r.result, chaser3, r.t, r.flicker)
        if (jumpEvery !== null && k % jumpEvery === jumpEvery - 1) player.onResult(r.result, chaser3, r.t, false, true)
        if (seen.at(-1)) passedAt = r.t
      }
      return passedAt
    }
    const at = run(null)
    expect(at).not.toBeNull()
    expect(at!).toBeLessThan(5) // the 555's first cycle is the long one
    expect(run(30)).toBeNull() // 12 s with a jump every 30 frames (about 1 s): two laps of three never fit
  })

  it('presses of a button that clocks a counter do not restart a sequence watch', () => {
    const counted = (closed: boolean, rst: string | undefined = undefined): Netlist => ({
      parts: [
        bat(9), { id: 'S', kind: 'button', nodes: { a: 'p', b: 'c' }, params: { closed } },
        counter('N', { gnd: 'n', vcc: 'p', clk: 'c', q0: 'q0', q1: 'q1', q2: 'q2', ...(rst ? { rst } : {}) }),
        led('L0', 'q0', 'k'), led('L1', 'q1', 'k'), led('L2', 'q2', 'k'), res('RL', 'k', 'n', 330),
      ],
    })
    const play = (rst?: string) => {
      const { player, seen } = setup({ type: 'sequence', kind: 'led', min: 3 })
      const tr = new Transient(counted(false, rst))
      const show = (net: Netlist, seconds: number) => {
        tr.setNetlist(net)
        for (let k = 0; k < Math.round(seconds / 0.033); k++) { const r = tr.advance(0.033); player.onResult(r.result, net, r.t, r.flicker) }
      }
      show(counted(false, rst), 0.5)
      for (let n = 0; n < 8; n++) { show(counted(true, rst), 0.3); show(counted(false, rst), 0.5) }
      return seen.at(-1)
    }
    expect(play()).toBe(true) // eight presses: Q0, Q1, Q2 each lit alone twice
    expect(play('p')).toBe(false) // RST tied to VCC: it never leaves Q0
  })

  it('three buttons each lighting its own LED, pressed in turn, never pass a sequence, even with a counter on the bench', () => {
    const buttons = (pressed: number | null): Netlist => ({
      parts: [
        bat(9), counter('N', { gnd: 'n', vcc: 'p' }),
        ...[0, 1, 2].flatMap((i): NetPart[] => [
          { id: `S${i}`, kind: 'button', nodes: { a: 'p', b: `s${i}` }, params: { closed: pressed === i } },
          res(`R${i}`, `s${i}`, `l${i}`, 330), led(`L${i}`, `l${i}`, 'n'),
        ]),
      ],
    })
    const { player, seen } = setup({ type: 'sequence', kind: 'led', min: 3 })
    const tr = new Transient(buttons(null))
    const show = (net: Netlist, seconds: number) => {
      tr.setNetlist(net)
      for (let k = 0; k < Math.round(seconds / 0.033); k++) { const r = tr.advance(0.033); player.onResult(r.result, net, r.t, r.flicker) }
    }
    for (let lap = 0; lap < 4; lap++) for (const i of [0, 1, 2]) { show(buttons(i), 0.3); show(buttons(null), 0.3) }
    expect(seen.at(-1)).toBe(false)
  })

  it('the released 555 monostable passes holds 4..6', () => {
    const mono = (pressed: boolean): Netlist => ({
      parts: [
        bat(9), res('RT', 'p', 'trig', 10000), button(pressed), res('R', 'p', 'x', 10000), cap('C', 'x', 'n', 470e-6),
        timer555('U', { gnd: 'n', trig: 'trig', out: 'o', thr: 'x', dis: 'x', vcc: 'p' }),
        res('RL', 'o', 'l', 470), led('L', 'l', 'n'),
      ],
    })
    const { player, seen } = setup({ type: 'holds', kind: 'led', min: 4, max: 6 })
    const tr = new Transient(mono(false))
    const feed = (net: Netlist, seconds: number) => {
      for (let k = 0; k < Math.round(seconds / 0.002); k++) {
        const r = tr.advance(0.002)
        player.onResult(r.result, net, r.t)
      }
    }
    feed(mono(false), 0.2)
    tr.setNetlist(mono(true))
    feed(mono(true), 0.1)
    tr.setNetlist(mono(false))
    feed(mono(false), 10)
    expect(seen.at(-1)).toBe(true)
  })
})
