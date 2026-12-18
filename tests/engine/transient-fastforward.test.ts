import { describe, expect, it, vi } from 'vitest'
import { Transient } from '../../engine/transient'
import { stepNet } from '../../engine/solve'
import type { NetPart, Netlist, SolveResult } from '../../engine/types'
import { bat, cap, counter, res, timer555 } from './fixtures'

vi.mock('../../engine/solve', async (orig) => {
  const real = await orig<typeof import('../../engine/solve')>()
  return { ...real, stepNet: vi.fn(real.stepNet) }
})

const led = (id: string, a: string, b: string): NetPart => ({ id, kind: 'led', nodes: { a, b }, params: { color: 'red' } })
const rc: Netlist = { parts: [bat(9), res('R', 'p', 'x', 1000), cap('C', 'x', 'n', 1000e-6)] }
/** An LED lit through a resistor, with a big capacitor across it that fills as the LED comes up. */
const ledCap: Netlist = { parts: [bat(9), res('R', 'p', 'x', 1000), led('L', 'x', 'n'), cap('C', 'x', 'n', 1000e-6)] }
const vc = (r: SolveResult): number => (r.ok ? r.parts.C.voltage : NaN)

describe('Transient.fastForward', () => {
  it('jumps an RC to its settled charge without moving t, and is settled after', () => {
    const tr = new Transient(rc)
    tr.advance(0.05)
    const t0 = tr.t
    const out = tr.fastForward()
    expect(out).not.toBeNull()
    expect(Math.abs(vc(out!.result) - 9)).toBeLessThan(1e-6)
    expect(out!.t).toBe(t0)
    expect(tr.t).toBe(t0)
    expect(tr.settled).toBe(true)
    // The jumped state is kept: the next advance starts from it and moves time as usual.
    const next = tr.advance(0.002)
    expect(Math.abs(vc(next.result) - 9)).toBeLessThan(1e-6)
    expect(next.t).toBeCloseTo(t0 + 0.002, 12)
  })

  it('an LED + resistor + capacitor lands where 60 s of advance calls reach, to 3 digits', () => {
    const jump = new Transient(ledCap)
    const out = jump.fastForward()
    expect(out?.result.ok).toBe(true)
    const slow = new Transient(ledCap)
    let r!: SolveResult
    for (let k = 0; k < 1200; k++) r = slow.advance(0.05).result
    expect(r.ok).toBe(true)
    if (!out!.result.ok || !r.ok) return
    expect(out!.result.parts.C.voltage).toBeCloseTo(r.parts.C.voltage, 3)
    expect(out!.result.parts.L.current).toBeCloseTo(r.parts.L.current, 3)
    expect(out!.t).toBe(0)
  })

  it('does nothing with a 555 or a counter on the bench', () => {
    const clock: Netlist = {
      parts: [bat(9), res('R1', 'p', 'd', 1000), res('R2', 'd', 't', 10000), cap('C', 't', 'n', 10e-6),
        timer555('U', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' })],
    }
    const a = new Transient(clock)
    a.advance(0.05)
    const t0 = a.t
    expect(a.fastForward()).toBeNull()
    expect(a.t).toBe(t0)
    const withCounter: Netlist = { parts: [...rc.parts, counter('K', { gnd: 'n', vcc: 'p' })] }
    const b = new Transient(withCounter)
    b.advance(0.05)
    expect(b.fastForward()).toBeNull()
  })

  it('does nothing with no reactive part', () => {
    const tr = new Transient({ parts: [bat(9), res('R', 'p', 'n', 100)] })
    expect(tr.fastForward()).toBeNull()
    expect(tr.t).toBe(0)
  })

  it('does nothing a second time: the circuit is already settled', () => {
    const tr = new Transient(rc)
    expect(tr.fastForward()).not.toBeNull()
    expect(tr.fastForward()).toBeNull()
  })

  it('a failing solve returns null and leaves the state alone', () => {
    const tr = new Transient(rc)
    tr.advance(0.05)
    const before = vc(tr.advance(0).result)
    const t0 = tr.t
    vi.mocked(stepNet).mockImplementationOnce(() => ({ result: { ok: false, reason: 'no-converge' }, state: {} }))
    expect(tr.fastForward()).toBeNull()
    vi.mocked(stepNet).mockImplementationOnce(() => { throw new Error('boom') })
    expect(tr.fastForward()).toBeNull()
    expect(tr.t).toBe(t0)
    expect(tr.settled).toBe(false)
    expect(vc(tr.advance(0).result)).toBe(before)
    // Still charging from where it was, not from a jump.
    const next = tr.advance(0.002)
    expect(vc(next.result)).toBeLessThan(5)
  })
})
