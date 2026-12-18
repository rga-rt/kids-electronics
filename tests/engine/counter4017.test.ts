import { describe, expect, it } from 'vitest'
import { Transient } from '../../engine/transient'
import { counter4017 } from '../../engine/parts/counter4017'
import { stepNet } from '../../engine/solve'
import type { NetPart, Netlist } from '../../engine/types'
import { bat, cap, counter, res, timer555 } from './fixtures'

const H = 0.002
const button = (closed: boolean): NetPart => ({ id: 'S', kind: 'button', nodes: { a: 'p', b: 'c' }, params: { closed } })
const rstButton = (closed: boolean): NetPart => ({ id: 'R', kind: 'button', nodes: { a: 'p', b: 'r' }, params: { closed } })

/** 9 V, CLK joined to VCC by a button (pressed = clock high, open = the bias pulls it low). */
const rig = (clockHigh: boolean, extra: NetPart[] = [], pins: Partial<Parameters<typeof counter>[1]> = {}, volts: 1.5 | 3 | 9 = 9): Netlist => ({
  parts: [bat(volts), button(clockHigh), counter('U', { gnd: 'n', vcc: 'p', clk: 'c', ...pins }), ...extra],
})

const countOf = (tr: Transient): number => {
  const r = tr.advance(H).result
  if (!r.ok) throw new Error(`step failed: ${r.reason}`)
  return r.parts.U.out as number
}

/** One step with the clock low, then one with it high, `n` times; returns the count seen after each rising step. */
function pulses(n: number, extra: (high: boolean) => NetPart[] = () => [], pins: Partial<Parameters<typeof counter>[1]> = {}, volts: 1.5 | 3 | 9 = 9): number[] {
  const tr = new Transient(rig(false, extra(false), pins, volts))
  const seen: number[] = []
  countOf(tr)
  for (let k = 0; k < n; k++) {
    tr.setNetlist(rig(true, extra(true), pins, volts))
    countOf(tr) // the step in which the chip sees the rising edge
    seen.push(countOf(tr)) // the count it now shows
    tr.setNetlist(rig(false, extra(false), pins, volts))
    countOf(tr)
  }
  return seen
}

describe('4017 counter', () => {
  it('counts 0..5 and wraps over rising edges, out equals the count', () => {
    expect(pulses(6)).toEqual([1, 2, 3, 4, 5, 0])
  })

  it('holds count 0 while RST is high, and reset beats a simultaneous clock', () => {
    expect(pulses(4, () => [rstButton(true)], { rst: 'r' })).toEqual([0, 0, 0, 0])
  })

  it('Q5 tied to RST gives the cycle 0,1,2,3,4,0 and Q5 is high for exactly one step', () => {
    const pins = { rst: 'q5', q5: 'q5' }
    const tr = new Transient(rig(false, [], pins))
    const seen: number[] = [countOf(tr)]
    for (let k = 0; k < 11; k++) {
      tr.setNetlist(rig(true, [], pins))
      for (let j = 0; j < 3; j++) seen.push(countOf(tr))
      tr.setNetlist(rig(false, [], pins))
      seen.push(countOf(tr))
    }
    const runs = seen.filter((c, i) => i === 0 || c !== seen[i - 1])
    expect(runs).toEqual([0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5, 0, 1])
    // each time the count reaches 5 it shows for exactly one step, then the high Q5 resets the chip
    expect(seen.join('')).toBe('001111222233334444500011112222333344445000111')
    expect(seen.filter((c) => c === 5).length).toBe(2)
  })

  it('does nothing on a 3 V supply or a reversed supply', () => {
    expect(pulses(3, () => [], {}, 3)).toEqual([0, 0, 0])
    const rev: Netlist = { parts: [bat(9), button(true), counter('U', { gnd: 'p', vcc: 'n', clk: 'c' })] }
    const tr = new Transient(rev)
    for (let k = 0; k < 4; k++) expect(countOf(tr)).toBe(0)
  })

  it('counts no edge for a CLK tied to VCC from power-up', () => {
    const tr = new Transient({ parts: [bat(9), counter('U', { gnd: 'n', vcc: 'p', clk: 'p' })] })
    for (let k = 0; k < 5; k++) expect(countOf(tr)).toBe(0)
  })

  it('an unwired CLK never counts, an unwired RST still counts', () => {
    const tr = new Transient({ parts: [bat(9), counter('U', { gnd: 'n', vcc: 'p' })] })
    for (let k = 0; k < 5; k++) expect(countOf(tr)).toBe(0)
    expect(pulses(2)).toEqual([1, 2]) // rig leaves RST unwired
  })

  it.each([['x'], [NaN], [99], [-3], [1.5]])('a corrupt state %s acts as count 0', (bad) => {
    const net = rig(true)
    const r = stepNet(net, H, { U: bad }).result
    expect(r.ok && r.parts.U.out).toBe(0)
    // CLK is high: a corrupt state must not count a phantom edge on the steps that follow
    let state = { U: bad } as Record<string, unknown>
    for (let k = 0; k < 3; k++) {
      const step = stepNet(net, H, state)
      expect(step.result.ok && step.result.parts.U.out).toBe(0)
      state = step.state
    }
    if (typeof bad === 'number') {
      const tr = new Transient(net, { U: bad })
      for (let k = 0; k < 3; k++) expect(countOf(tr)).toBe(0)
    }
  })

  it('a count change is a flip, a clock memory change alone is not', () => {
    // The flip test itself: a clock-memory change alone (0 -> 1) is no flip, a count change is, and so is leaving UNARMED for a count.
    const discrete = counter4017.reactive!.discrete as (a: unknown, b: unknown) => boolean
    expect(discrete(0, 1)).toBe(false)
    expect(discrete(0, 2)).toBe(true)
    expect(discrete(-1, 0)).toBe(false)
    expect(discrete(-1, 3)).toBe(true)
    // A steady high clock: the clock memory changes once, the count never.
    const steady = new Transient(rig(true))
    steady.advance(H)
    expect(steady.advance(0.033).flicker).toBe(false)
    // A cap-less 555 flips OUT every step (a 250 Hz square) and clocks the counter every other step.
    const fast = new Transient({
      parts: [
        bat(9),
        res('R1', 'p', 'd', 1000),
        res('R2', 'd', 't', 10000),
        timer555('T', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
        counter('U', { gnd: 'n', vcc: 'p', clk: 'o' }),
      ],
    })
    let flicker = 0
    for (let k = 0; k < 10; k++) if (fast.advance(0.033).flicker) flicker++
    expect(flicker).toBeGreaterThan(8)
  })

  it('any return to 0 is no flip, so a chaser reset from Q3, Q4 or Q5 on a slow clock never reads as flicker', () => {
    const discrete = counter4017.reactive!.discrete as (a: unknown, b: unknown) => boolean
    expect(discrete(5 * 2, 0)).toBe(false)
    expect(discrete(5 * 2 + 1, 1)).toBe(false)
    expect(discrete(3 * 2, 0)).toBe(false)
    expect(discrete(4 * 2 + 1, 1)).toBe(false)
    expect(discrete(4 * 2, 5 * 2)).toBe(true)
    expect(discrete(0, 2)).toBe(true)
    // The w4-p7 clock (1 kΩ, three 10 kΩ in a row, 10 µF, about 2.3 Hz) on a counter whose Qn resets it: each lap goes n-1 -> n -> 0
    // in two steps, in the same frame as the 555's own flip. That is three changes, but only two can be seen.
    for (const rst of ['q3', 'q4', 'q5', undefined]) {
      const tr = new Transient({
        parts: [
          bat(9),
          res('R1', 'p', 'd', 1000),
          res('R2', 'd', 't', 30000),
          cap('C', 't', 'n', 10e-6),
          timer555('T', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
          counter('U', { gnd: 'n', vcc: 'p', clk: 'o', ...(rst ? { rst } : {}) }),
        ],
      })
      let flicker = 0
      for (let k = 0; k < 300; k++) if (tr.advance(0.033).flicker) flicker++
      expect(flicker, `RST on ${rst ?? 'nothing'}`).toBe(0)
    }
  })

  it('a too-fast clock on a counter that a reset wraps still flickers', () => {
    // A cap-less 555 flips OUT every step; Q3 on RST wraps the count 0 -> 1 -> 2 -> 3 -> 0 many times a frame.
    const fast = new Transient({
      parts: [
        bat(9),
        res('R1', 'p', 'd', 1000),
        res('R2', 'd', 't', 10000),
        timer555('T', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' }),
        counter('U', { gnd: 'n', vcc: 'p', clk: 'o', rst: 'q3' }),
      ],
    })
    let flicker = 0
    for (let k = 0; k < 10; k++) if (fast.advance(0.033).flicker) flicker++
    expect(flicker).toBeGreaterThan(8)
  })

  it('stepNet is bit-stable: the same state twice gives identical results', () => {
    const net = rig(true)
    const state = { U: 2 * 3 }
    const a = stepNet(net, H, state)
    const b = stepNet(net, H, state)
    expect(b).toEqual(a)
  })
})
