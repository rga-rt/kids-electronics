import { describe, it, expect } from 'vitest'
import { createWorkerLoop, FRAME_MS } from '../../engine/workerLoop'
import type { FromWorker } from '../../engine/protocol'
import type { Netlist } from '../../engine/types'
import { bat, cap, rcNet, res, timer555 } from '../engine/fixtures'

const rc = rcNet()
type Frame = Extract<FromWorker, { type: 'frame' }>

function rig() {
  let ms = 1000
  const jobs = new Set<{ fn: () => void }>() // every live timer, so a leaked chain shows up
  const out: FromWorker[] = []
  const loop = createWorkerLoop({
    post: m => out.push(m),
    now: () => ms,
    schedule: (fn) => { const j = { fn }; jobs.add(j); return () => { jobs.delete(j) } },
  })
  const frames = () => out.filter((m): m is Frame => m.type === 'frame')
  return {
    loop, out, frames,
    /** Moves the clock and fires every live timer once (a duplicate chain posts a duplicate frame). */
    advance(dt: number) { ms += dt; for (const j of [...jobs]) { jobs.delete(j); j.fn() } },
    skip(dt: number) { ms += dt },
    get live() { return jobs.size },
    get running() { return jobs.size > 0 },
  }
}
const vc = (f: Frame) => (f.result.ok ? f.result.parts.C.voltage : NaN)

describe('createWorkerLoop', () => {
  it('answers a run at once, then posts a frame per tick with the wall-clock time', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 3, netlist: rc })
    expect(r.frames()).toHaveLength(1)
    expect(r.frames()[0]).toMatchObject({ seq: 3, t: 0 })
    r.advance(FRAME_MS)
    r.advance(FRAME_MS)
    expect(r.frames()).toHaveLength(3)
    expect(r.frames()[2].t).toBeGreaterThan(0.05)
    expect(vc(r.frames()[2])).toBeGreaterThan(vc(r.frames()[1]))
  })

  it('clamps a negative clock delta to zero', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    r.advance(-500)
    expect(r.frames()[1].t).toBe(0)
  })

  it('a stall is capped by the engine, never a burst', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    r.advance(5000)
    expect(r.frames()[1].t).toBeLessThanOrEqual(0.05 + 1e-9)
  })

  it('a new run keeps the charge and carries the new seq', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    for (let i = 0; i < 10; i++) r.advance(FRAME_MS)
    const before = vc(r.frames().at(-1)!)
    r.skip(1)
    r.loop.handle({ type: 'run', seq: 2, netlist: rc })
    const f = r.frames().at(-1)!
    expect(f.seq).toBe(2)
    expect(vc(f)).toBeGreaterThanOrEqual(before)
  })

  it('pause stops frames without losing state; resume restarts the clock with no burst', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    for (let i = 0; i < 10; i++) r.advance(FRAME_MS)
    const n = r.frames().length
    const v = vc(r.frames().at(-1)!)
    r.loop.handle({ type: 'pause' })
    expect(r.running).toBe(false)
    r.skip(60_000)
    r.loop.handle({ type: 'resume' })
    expect(r.running).toBe(true)
    expect(r.frames()).toHaveLength(n)
    r.advance(FRAME_MS)
    const f = r.frames().at(-1)!
    expect(vc(f)).toBeGreaterThanOrEqual(v)
    expect(f.t - r.frames()[n - 1].t).toBeLessThan(0.05)
  })

  it('a run while paused answers once and does not start the loop', () => {
    const r = rig()
    r.loop.handle({ type: 'pause' })
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    expect(r.frames()).toHaveLength(1)
    expect(r.running).toBe(false)
  })

  it('discharge empties the capacitor in the next frame', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    for (let i = 0; i < 30; i++) r.advance(FRAME_MS)
    expect(vc(r.frames().at(-1)!)).toBeGreaterThan(1)
    r.loop.handle({ type: 'discharge', id: 'C' })
    expect(vc(r.frames().at(-1)!)).toBeLessThan(0.5)
  })

  it('stop() (a solve arrived) ends the frames', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    r.loop.stop()
    expect(r.running).toBe(false)
    const n = r.out.length
    r.advance(FRAME_MS)
    expect(r.out).toHaveLength(n)
  })

  it('ignores discharge before any run', () => {
    const r = rig()
    r.loop.handle({ type: 'discharge', id: 'C' })
    expect(r.out).toHaveLength(0)
  })

  it('many runs while running keep exactly one timer chain and one frame per interval', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    for (let i = 2; i <= 6; i++) r.loop.handle({ type: 'run', seq: i, netlist: rc })
    expect(r.live).toBe(1)
    const n = r.frames().length
    r.advance(FRAME_MS)
    r.advance(FRAME_MS)
    expect(r.frames()).toHaveLength(n + 2)
    expect(r.live).toBe(1)
  })

  it('hostile netlists never throw out of the loop', () => {
    for (const bad of [{ parts: null }, { parts: [{ id: 'C', kind: 'capacitor', nodes: null, params: null }] }]) {
      const r = rig()
      expect(() => {
        r.loop.handle({ type: 'run', seq: 4, netlist: bad as unknown as Netlist })
        r.advance(FRAME_MS)
      }).not.toThrow()
      expect(r.frames().every(f => f.seq === 4)).toBe(true)
    }
  })

  it('a netlist that makes Transient throw answers one not-ok frame and stops the loop', () => {
    const r = rig()
    const boom = { get parts(): never { throw new Error('boom') } } as unknown as Netlist
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    r.loop.handle({ type: 'run', seq: 2, netlist: boom })
    expect(r.running).toBe(false)
    expect(r.frames().at(-1)).toEqual({ type: 'frame', seq: 2, result: { ok: false, reason: 'no-converge' }, t: 0 })
    const r2 = rig()
    r2.loop.handle({ type: 'run', seq: 1, netlist: boom })
    // A fresh Transient does not throw on construction: its first frame is the engine's not-ok answer.
    expect(r2.frames()[0].result.ok).toBe(false)
  })

  describe('a settled circuit idles', () => {
    const lone: Netlist = { parts: [{ id: 'C', kind: 'capacitor', nodes: { a: 'x', b: 'n' }, params: { farads: 100e-6 } }] }

    it('keeps ticking while the capacitor is still charging', () => {
      const r = rig()
      r.loop.handle({ type: 'run', seq: 1, netlist: rc })
      for (let i = 0; i < 20; i++) { r.advance(FRAME_MS); expect(r.live).toBe(1) }
    })

    it('posts its last frame and stops scheduling once nothing moves; discharge brings the frames back', () => {
      const r = rig()
      r.loop.handle({ type: 'run', seq: 1, netlist: rc })
      for (let i = 0; i < 400 && r.live > 0; i++) r.advance(FRAME_MS)
      expect(r.live).toBe(0)
      const n = r.frames().length
      expect(vc(r.frames().at(-1)!)).toBeGreaterThan(8.99)
      r.skip(5000)
      expect(r.frames()).toHaveLength(n)
      r.loop.handle({ type: 'discharge', id: 'C' })
      expect(vc(r.frames().at(-1)!)).toBeLessThan(0.5)
      expect(r.live).toBe(1)
      r.advance(FRAME_MS)
      expect(vc(r.frames().at(-1)!)).toBeGreaterThan(vc(r.frames().at(-2)!))
      expect(r.live).toBe(1)
    })

    it('a run (an edit) and a resume wake an idle loop, with one timer chain', () => {
      const r = rig()
      r.loop.handle({ type: 'run', seq: 1, netlist: rc })
      for (let i = 0; i < 400 && r.live > 0; i++) r.advance(FRAME_MS)
      expect(r.live).toBe(0)
      r.loop.handle({ type: 'run', seq: 2, netlist: { parts: [...rc.parts.slice(0, 2), { ...rc.parts[2], params: { farads: 470e-6 } }] } })
      expect(r.live).toBe(1)
      for (let i = 0; i < 400 && r.live > 0; i++) r.advance(FRAME_MS)
      expect(r.live).toBe(0)
      r.loop.handle({ type: 'pause' })
      r.loop.handle({ type: 'resume' })
      expect(r.live).toBe(1)
    })

    it('a lone unwired capacitor idles after a couple of frames', () => {
      const r = rig()
      r.loop.handle({ type: 'run', seq: 1, netlist: lone })
      for (let i = 0; i < 5; i++) r.advance(FRAME_MS)
      expect(r.live).toBe(0)
    })

    it('a paused loop stays stopped, and an idle one does not wake by itself', () => {
      const r = rig()
      r.loop.handle({ type: 'run', seq: 1, netlist: rc })
      r.loop.handle({ type: 'pause' })
      expect(r.live).toBe(0)
      r.loop.handle({ type: 'discharge', id: 'C' })
      expect(r.live).toBe(0)
    })
  })
})

describe('flicker on the frames', () => {
  const clock = (farads: number): Netlist => ({
    parts: [bat(9), res('R1', 'p', 'd', 1000), res('R2', 'd', 't', 10000), ...(farads ? [cap('C', 't', 'n', farads)] : []),
      timer555('U', { gnd: 'n', trig: 't', out: 'o', thr: 't', dis: 'd', vcc: 'p' })],
  })
  it('posts flicker: true for a 555 flipping every step, and nothing for a clean frame', () => {
    const bad = rig()
    bad.loop.handle({ type: 'run', seq: 1, netlist: clock(0) })
    bad.advance(FRAME_MS)
    expect(bad.frames().at(-1)!.flicker).toBe(true)
    const ok = rig()
    ok.loop.handle({ type: 'run', seq: 1, netlist: clock(10e-6) })
    ok.advance(FRAME_MS)
    expect(ok.frames().at(-1)!.flicker).toBeUndefined()
    const rcOnly = rig()
    rcOnly.loop.handle({ type: 'run', seq: 1, netlist: rc })
    rcOnly.advance(FRAME_MS)
    expect(rcOnly.frames().every((f) => f.flicker === undefined)).toBe(true)
  })
})

describe('fast-forward', () => {
  it('answers with one frame marked jumped, on the live run seq, without moving t', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    r.loop.handle({ type: 'run', seq: 2, netlist: rcNet(2000) })
    r.advance(FRAME_MS)
    const before = r.frames().length
    const t0 = r.frames().at(-1)!.t
    r.loop.handle({ type: 'fastForward' })
    expect(r.frames()).toHaveLength(before + 1)
    const f = r.frames().at(-1)!
    expect(f).toMatchObject({ seq: 2, jumped: true, t: t0 })
    expect(f.flicker).toBeUndefined()
    expect(Math.abs(vc(f) - 9)).toBeLessThan(1e-6)
    // The clock carries on from the jumped state, which is settled: one more frame and the loop idles.
    r.advance(FRAME_MS)
    expect(r.frames().at(-1)!.jumped).toBeUndefined()
    expect(r.live).toBe(0)
  })

  it('posts nothing with no run, with a 555, or once settled', () => {
    const none = rig()
    none.loop.handle({ type: 'fastForward' })
    expect(none.out).toEqual([])
    const chip = rig()
    chip.loop.handle({ type: 'run', seq: 1, netlist: { parts: [...rc.parts, timer555('U', { gnd: 'n', vcc: 'p' })] } })
    const n = chip.out.length
    chip.loop.handle({ type: 'fastForward' })
    expect(chip.out).toHaveLength(n)
    const twice = rig()
    twice.loop.handle({ type: 'run', seq: 1, netlist: rc })
    twice.loop.handle({ type: 'fastForward' })
    const m = twice.out.length
    twice.loop.handle({ type: 'fastForward' })
    expect(twice.out).toHaveLength(m)
  })

  it('a stopped loop (a plain solve arrived) posts nothing', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    r.loop.stop()
    const n = r.out.length
    r.loop.handle({ type: 'fastForward' })
    expect(r.out).toHaveLength(n)
  })

  it('a paused loop still answers the jump once and stays stopped', () => {
    const r = rig()
    r.loop.handle({ type: 'run', seq: 1, netlist: rc })
    r.loop.handle({ type: 'pause' })
    r.loop.handle({ type: 'fastForward' })
    expect(r.frames().at(-1)!.jumped).toBe(true)
    expect(r.running).toBe(false)
  })
})
