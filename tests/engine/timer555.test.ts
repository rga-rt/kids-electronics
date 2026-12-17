import { describe, expect, it } from 'vitest'
import { Transient } from '../../engine/transient'
import { solve } from '../../engine/solve'
import type { NetPart, Netlist, SolveResult } from '../../engine/types'
import { bat, cap, res, timer555 } from './fixtures'

const H = 0.002
const button = (closed: boolean): NetPart => ({ id: 'S', kind: 'button', nodes: { a: 'trig', b: 'n' }, params: { closed } })

/** 9 V astable: R1 (p to dis), R2 (dis to thr), C (thr to −), trig tied to thr. */
const astable = (): Netlist => ({
  parts: [
    bat(9),
    res('R1', 'p', 'd', 10000),
    res('R2', 'd', 't', 100000),
    cap('C', 't', 'n', 10e-6),
    timer555('U', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
  ],
})

/** Steps one 555 netlist frame by frame and reports `out` and the time of each step. */
function run(net: Netlist, seconds: number, each?: (k: number, out: number, tr: Transient) => void): void {
  const tr = new Transient(net)
  for (let k = 1; k <= Math.round(seconds / H); k++) {
    const r = tr.advance(H).result
    if (!r.ok) throw new Error(`step ${k} failed: ${r.reason}`)
    each?.(k, r.parts.U.out as number, tr)
  }
}

const outOf = (r: SolveResult): number => (r.ok ? (r.parts.U.out as number) : NaN)

describe('555 astable', () => {
  it('has period ln2·(R1+2R2)·C within 3%, high time ln2·(R1+R2)·C', () => {
    const rising: number[] = []
    const falling: number[] = []
    let prev = 0
    run(astable(), 10, (k, out) => {
      if (out === 1 && prev === 0) rising.push(k * H)
      if (out === 0 && prev === 1) falling.push(k * H)
      prev = out
    })
    expect(rising.length).toBeGreaterThanOrEqual(5)
    const period = rising[rising.length - 1] - rising[rising.length - 2]
    const want = Math.LN2 * (10000 + 2 * 100000) * 10e-6
    expect(Math.abs(period - want)).toBeLessThan(0.03 * want)
    const start = rising[rising.length - 2]
    const high = falling.find((t) => t > start)! - start
    const wantHigh = Math.LN2 * (10000 + 100000) * 10e-6
    expect(Math.abs(high - wantHigh)).toBeLessThan(0.03 * wantHigh)
    console.log(`astable period ${period.toFixed(3)} s (formula ${want.toFixed(3)}), high ${high.toFixed(3)} s (formula ${wantHigh.toFixed(3)})`)
  })

  it('does not settle while it runs', () => {
    const tr = new Transient(astable())
    let settled = false
    for (let k = 0; k < 1000; k++) {
      tr.advance(0.05)
      settled ||= tr.settled
    }
    expect(settled).toBe(false)
  })
})

describe('555 monostable', () => {
  const mono = (pressed: boolean): Netlist => ({
    parts: [
      bat(9),
      res('RT', 'p', 'trig', 10000),
      button(pressed),
      res('R', 'p', 'x', 10000),
      cap('C', 'x', 'n', 470e-6),
      timer555('U', { gnd: 'n', trig: 'trig', out: 'o', thr: 'x', dis: 'x', vcc: 'p' }),
    ],
  })

  it('a press then release holds OUT high ln(3)·R·C within 5%, then OUT goes low and stays low', () => {
    const tr = new Transient(mono(false))
    const outs: number[] = []
    const frame = (n: number) => {
      for (let k = 0; k < n; k++) outs.push(outOf(tr.advance(H).result))
    }
    frame(100) // idle: low
    expect(outs.every((o) => o === 0)).toBe(true)
    tr.setNetlist(mono(true))
    const pressedAt = outs.length
    frame(50) // a 0.1 s press
    tr.setNetlist(mono(false))
    frame(Math.round(10 / H))
    const first = outs.indexOf(1, pressedAt)
    const last = outs.lastIndexOf(1)
    expect(first).toBeGreaterThanOrEqual(pressedAt)
    const hold = (last + 1 - first) * H
    const want = Math.log(3) * 10000 * 470e-6
    expect(Math.abs(hold - want)).toBeLessThan(0.05 * want)
    console.log(`monostable hold ${hold.toFixed(3)} s (formula ${want.toFixed(3)})`)
    expect(outs.slice(last + 1).every((o) => o === 0)).toBe(true)
    expect(outs.slice(last + 1).length).toBeGreaterThan(100)
  })
})

describe('555 bad wiring', () => {
  const nets: Record<string, Netlist> = {
    'unwired trig and thr': { parts: [bat(9), timer555('U', { gnd: 'n', out: 'o', dis: 'd', vcc: 'p' })] },
    'supply 3 V': { parts: [bat(3), timer555('U', { gnd: 'n', trig: 'n', out: 'o', thr: 'p', dis: 'd', vcc: 'p' })] },
    'supply reversed': { parts: [bat(9), timer555('U', { gnd: 'p', trig: 'p', out: 'o', thr: 'n', dis: 'd', vcc: 'n' })] },
    'vcc wired to gnd': { parts: [bat(9), timer555('U', { gnd: 'n', trig: 'p', out: 'o', thr: 'p', dis: 'd', vcc: 'n' })] },
  }
  for (const [name, net] of Object.entries(nets)) {
    it(`${name}: every frame is ok or a soft failure, no NaN, OUT low`, () => {
      const tr = new Transient(net)
      for (let k = 0; k < 20; k++) {
        const r = tr.advance(0.05).result
        if (!r.ok) continue
        const u = r.parts.U
        for (const x of [u.current, u.voltage, u.power]) expect(Number.isNaN(x)).toBe(false)
        expect(u.out).toBe(0)
      }
    })
  }

  it('a pin missing from the netlist fails soft', () => {
    const net: Netlist = { parts: [bat(9), { id: 'U', kind: 'timer555', nodes: { gnd: 'n', vcc: 'p' }, params: {} }] }
    const tr = new Transient(net)
    const r = tr.advance(0.05).result
    expect(r.ok).toBe(false)
  })

  it('a stored state that is not 0 or 1 counts as 0', () => {
    // Unwired inputs: the set condition is false and the reset one is too, so the chip keeps what it had. A raw 7
    // would be truthy and read as high; it must come out as a low latch, in the step's result and in the next one.
    const tr = new Transient({ parts: [bat(9), timer555('U', { gnd: 'n', out: 'o', dis: 'd', vcc: 'p' })] }, { U: 7 })
    expect(outOf(tr.advance(H).result)).toBe(0)
    expect(outOf(tr.advance(H).result)).toBe(0)
  })

  it('a stored state that is not 0 or 1 counts as 0 with TRIG wired high: the raw 7 would read as set', () => {
    // TRIG tied to VCC (never below a third) and THR tied to GND (never above two thirds): neither rule fires, so the chip keeps
    // what it had, and only latch() makes a hostile 7 a low latch. OUT must be low, and DIS (open only while the latch is high) pulled down.
    const tr = new Transient({ parts: [bat(9), timer555('U', { gnd: 'n', trig: 'p', out: 'o', thr: 'n', dis: 'd', vcc: 'p' }), res('RD', 'p', 'd', 1000)] }, { U: 7 })
    for (let k = 0; k < 3; k++) {
      const r = tr.advance(H).result
      expect(outOf(r)).toBe(0)
      expect(r.ok && r.nodes.d).toBeLessThan(0.5) // DIS to GND: the low latch, not an open pin lifted by RD
    }
  })

  it('is settled for unwired inputs after one frame', () => {
    const tr = new Transient({ parts: [bat(9), timer555('U', { gnd: 'n', out: 'o', dis: 'd', vcc: 'p' })] })
    tr.advance(0.05) // the first frame still goes from no state at all to the idle latch
    tr.advance(0.05)
    expect(tr.settled).toBe(true)
  })
})

describe('555 latch rules', () => {
  // `out` reports the latch used in that step, so each rule shows one step after the condition appears (hence two advances).
  const chip = (volts: 3 | 9, trig: string, thr: string): Netlist => ({ parts: [bat(volts), timer555('U', { gnd: 'n', trig, out: 'o', thr, dis: 'd', vcc: 'p' })] })
  const after = (net: Netlist): number => {
    const tr = new Transient(net)
    tr.advance(H)
    return outOf(tr.advance(H).result)
  }
  it('sets when TRIG is below a third of the supply', () => expect(after(chip(9, 'n', 'n'))).toBe(1))
  it('set wins when TRIG is low and THR is high together', () => expect(after(chip(9, 'n', 'p'))).toBe(1))
  it('stays low with TRIG high', () => expect(after(chip(9, 'p', 'n'))).toBe(0))
  it('does nothing under 4.5 V of supply, even with TRIG low', () => expect(after(chip(3, 'n', 'n'))).toBe(0))
})

describe('555 in plain DC', () => {
  it('does not throw and treats the chip as q = 0: OUT low, DIS shorted', () => {
    const net: Netlist = {
      parts: [bat(9), res('RO', 'p', 'o', 1000), res('RD', 'p', 'd', 1000), timer555('U', { gnd: 'n', trig: 'p', out: 'o', thr: 'n', dis: 'd', vcc: 'p' })],
    }
    const r = solve(net)
    if (!r.ok) throw new Error(r.reason)
    expect(r.nodes.o - r.nodes.n).toBeLessThan(0.1)
    expect(r.nodes.d - r.nodes.n).toBeLessThan(0.1)
    expect(r.parts.U.out).toBe(0)
  })
})

describe('555 result', () => {
  it('reports the supply as voltage and the drain in the current', () => {
    const tr = new Transient({ parts: [bat(9), timer555('U', { gnd: 'n', trig: 'p', out: 'o', thr: 'n', dis: 'd', vcc: 'p' })] })
    const r = tr.advance(H).result
    if (!r.ok) throw new Error(r.reason)
    const u = r.parts.U
    expect(u.voltage).toBeGreaterThan(8.9)
    expect(u.voltage).toBeLessThan(9)
    expect(u.current).toBeCloseTo(u.voltage / 1000, 6) // OUT is open, so only the 1 kΩ drain
    expect(u.power).toBeCloseTo(Math.abs(u.voltage * u.current), 12)
  })
})

describe('flicker: a 555 flipping too fast for a 33 ms frame to show a blink', () => {
  /** An astable with R1, R2 (or a knob 1 kΩ at `position` for R2) and C (none when `farads` is 0), an LED-less OUT. */
  const clock = (r1: number, r2: number | { position: number }, farads: number): Netlist => ({
    parts: [
      bat(9),
      res('R1', 'p', 'd', r1),
      typeof r2 === 'number' ? res('R2', 'd', 't', r2) : ({ id: 'R2', kind: 'knob', nodes: { a: 'd', w: 't', b: 'x' }, params: { ohms: 1000, position: r2.position } } as NetPart),
      ...(farads > 0 ? [cap('C', 't', 'n', farads)] : []),
      timer555('U', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
    ],
  })
  /** How many of `seconds` worth of 33 ms frames report flicker, and how many frames. */
  function frames(net: Netlist, seconds = 20): { flicker: number; n: number } {
    const tr = new Transient(net)
    let flicker = 0
    let n = 0
    for (let k = 0; k < seconds / 0.033; k++) {
      n++
      if (tr.advance(0.033).flicker) flicker++
    }
    return { flicker, n }
  }

  it('is false for the slow astable (1.46 s period) and for a 10 µF one at 6.5 Hz', () => {
    expect(frames(astable()).flicker).toBe(0)
    expect(frames(clock(1000, 10000, 10e-6)).flicker).toBe(0)
  })
  it('is on (nearly) every frame with no capacitor, with a 1 nF one, and for 1 kΩ, 330 Ω and 10 µF (87 Hz)', () => {
    for (const net of [clock(1000, 10000, 0), clock(1000, 10000, 1e-9), clock(1000, 330, 10e-6)]) {
      const { flicker, n } = frames(net)
      expect(flicker).toBeGreaterThan(n * 0.95)
    }
  })
  it('is never on for the 3.14 Hz metronome (R1 330 Ω, knob 1 kΩ at 0.05, 1000 µF) over 20 s', () => {
    expect(frames(clock(330, { position: 0.05 }, 1000e-6)).flicker).toBe(0)
  })
  it('is never on for the legitimate siren, the 1 Hz metronome and the 330 Ω / 470 µF warble', () => {
    expect(frames(clock(330, { position: 0.5 }, 1000e-6)).flicker).toBe(0)
    expect(frames(clock(330, 330, 470e-6)).flicker).toBe(0)
    expect(frames(clock(1000, 330, 470e-6)).flicker).toBe(0)
  })
  it('is never on for a capacitor charging fast (10 µF through 330 Ω): its volts are not a latch', () => {
    const net: Netlist = { parts: [bat(9), res('R', 'p', 'x', 330), cap('C', 'x', 'n', 10e-6)] }
    expect(frames(net, 5).flicker).toBe(0)
  })
  it('is false when no whole step fits, and after a failed step', () => {
    const tr = new Transient(clock(1000, 10000, 0))
    expect(tr.advance(0.001).flicker).toBe(false)
    const bad = new Transient({ parts: [{ id: 'X', kind: 'nope' as never, nodes: {}, params: {} }] })
    expect(bad.advance(0.033).flicker).toBe(false)
  })
})
