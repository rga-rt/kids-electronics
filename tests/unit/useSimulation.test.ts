import { describe, it, expect, vi } from 'vitest'
import { reactive } from 'vue'
import { createSimulation } from '../../composables/useSimulation'
import type { ToWorker } from '../../engine/protocol'
import type { Netlist, SolveResult } from '../../engine/types'
import { rcNet } from '../engine/fixtures'

// The requests that carry a netlist and a seq (solve and run); the old tests only look at those.
type Req = Extract<ToWorker, { seq: number }>
const rec = (sent: Req[]) => (m: ToWorker) => { if ('seq' in m) sent.push(m) }
const mk = (id: string): Netlist => ({ parts: [{ id, kind: 'wire', nodes: { a: 'x', b: 'y' }, params: {} }] })
const netA = mk('A'), netB = mk('B'), netC = mk('C')
const res = (n: number): SolveResult => ({ ok: true, parts: { p: { current: n, voltage: n, power: n } }, iterations: n, nodes: {}, islands: {} })
const rA = res(1), rC = res(3)

describe('useSimulation bridge', () => {
  it('sends at most one in-flight request and keeps only the newest pending', () => {
    const sent: Req[] = []
    const sim = createSimulation(rec(sent))
    sim.request(netA); sim.request(netB); sim.request(netC)
    expect(sent.map(s => s.netlist)).toEqual([netA])
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sent.map(s => s.netlist)).toEqual([netA, netC])
  })

  it('ignores stale results', () => {
    const sent: Req[] = []
    const sim = createSimulation(rec(sent))
    sim.request(netA)
    sim.request(netB)
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    sim.receive({ type: 'result', seq: sent[1].seq, result: rC })
    expect(sim.result.value).toEqual(rC)
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sim.result.value).toEqual(rC)
  })

  it('applies a result whose newer request was coalesced, then sends the pending', () => {
    const sent: Req[] = []
    const sim = createSimulation(rec(sent))
    sim.request(netA); sim.request(netB)
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sim.result.value).toEqual(rA)
    expect(sent).toHaveLength(2)
    expect(sent[1].netlist).toEqual(netB)
  })

  it('a stale message does not wedge the in-flight state', () => {
    const sent: Req[] = []
    const sim = createSimulation(rec(sent))
    sim.request(netA)
    sim.receive({ type: 'result', seq: 99, result: rC })
    sim.request(netB)
    expect(sent).toHaveLength(1)
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sent).toHaveLength(2)
  })

  it('posts plain data, not Vue proxies', () => {
    const sent: Req[] = []
    const sim = createSimulation(rec(sent))
    const net = reactive(mk('R'))
    sim.request(net)
    expect(() => structuredClone(sent[0])).not.toThrow()
    expect(sent[0].netlist).not.toBe(net)
    expect(sent[0].netlist).toEqual(mk('R'))
  })

  it('ignores a result for a seq that was never sent', () => {
    const sent: Req[] = []
    const sim = createSimulation(rec(sent))
    sim.request(netA)
    sim.receive({ type: 'result', seq: 50, result: rC })
    expect(sim.result.value).toBeNull()
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sim.result.value).toEqual(rA)
  })

  it('fail() reports a not-ok result and un-wedges the in-flight state', () => {
    const sent: Req[] = []
    const sim = createSimulation(rec(sent))
    sim.request(netA)
    sim.request(netB)
    sim.fail()
    expect(sim.result.value).toEqual({ ok: false, reason: 'no-converge' })
    sim.request(netC)
    expect(sent).toHaveLength(2)
    expect(sent[1].netlist).toEqual(netC)
    // the dead request's late reply must not overwrite the failure
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sim.result.value).toEqual({ ok: false, reason: 'no-converge' })
    sim.receive({ type: 'result', seq: sent[1].seq, result: rC })
    expect(sim.result.value).toEqual(rC)
  })
})

describe('main-thread fallback after a worker failure', () => {
  const bad: SolveResult = { ok: false, reason: 'no-converge' }

  it('solves the newest circuit at once, and every later request, without the worker', () => {
    const sent: Req[] = []
    const solved: Netlist[] = []
    const sim = createSimulation(rec(sent), (n) => { solved.push(n); return n.parts[0]!.id === 'A' ? rA : rC })
    sim.request(netA)
    sim.request(netB)
    sim.fail()
    expect(solved).toEqual([netB])
    sim.request(netA)
    expect(sim.result.value).toEqual(rA)
    sim.request(netC)
    expect(sim.result.value).toEqual(rC)
    expect(sent).toHaveLength(1)
    // a late reply from the dead worker never overwrites the main-thread answer
    sim.receive({ type: 'result', seq: sent[0].seq, result: bad })
    expect(sim.result.value).toEqual(rC)
    expect(sim.confused.value).toBe(false)
  })

  it('flags "confused" once when even the fallback has no answer (not-ok or a throw)', () => {
    let mode: 'ok' | 'bad' | 'throw' = 'ok'
    const sim = createSimulation(() => {}, () => {
      if (mode === 'throw') throw new Error('boom')
      return mode === 'ok' ? rA : bad
    })
    sim.fail()
    expect(sim.result.value).toEqual({ ok: false, reason: 'no-converge' })
    expect(sim.confused.value).toBe(false)
    sim.request(netA)
    expect(sim.confused.value).toBe(false)
    mode = 'throw'
    sim.request(netB)
    expect(sim.result.value).toEqual(bad)
    expect(sim.confused.value).toBe(true)
  })

  it('a worker-side not-ok result does not count as confused', () => {
    const sent: Req[] = []
    const sim = createSimulation(rec(sent), () => rA)
    sim.request(netA)
    sim.receive({ type: 'result', seq: sent[0].seq, result: bad })
    expect(sim.confused.value).toBe(false)
  })
})

describe('useSimulation: solvedNet', () => {
  it('names the netlist the current result answers', () => {
    const sent: Req[] = []
    const sim = createSimulation(rec(sent))
    expect(sim.solvedNet()).toBeNull()
    sim.request(netA); sim.request(netB)
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sim.solvedNet()).toBe(netA)
    sim.receive({ type: 'result', seq: sent[1].seq, result: rC })
    expect(sim.solvedNet()).toBe(netB)
  })

  it('after a worker failure, the fallback answers the newest netlist', () => {
    const sim = createSimulation(() => {}, () => rA)
    sim.request(netA)
    sim.fail()
    expect(sim.solvedNet()).toBe(netA)
    expect(createSimulation(() => {}).solvedNet()).toBeNull()
  })
})

// ---- time mode (circuits with a capacitor) ----
const volts = (r: SolveResult | null): number => (r && r.ok ? r.parts.C.voltage : NaN)

function manual() {
  let ms = 0
  let cb: (() => void) | null = null
  return {
    raf: (f: () => void) => { cb = f; return 1 },
    caf: () => { cb = null },
    now: () => ms,
    frame: (dt: number) => { ms += dt; const f = cb; cb = null; f?.() },
    get scheduled() { return cb !== null },
  }
}

describe('time mode through the worker', () => {
  it('a DC netlist sends only solve, never run', () => {
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m))
    sim.request(netA)
    expect(all).toEqual([{ type: 'solve', seq: 1, netlist: netA }])
  })

  it('a netlist with a capacitor sends run; frames update result, time and solvedNet', () => {
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m))
    const net = rcNet()
    sim.request(net)
    expect(all).toEqual([{ type: 'run', seq: 1, netlist: net }])
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.04 })
    expect(sim.result.value).toEqual(rA)
    expect(sim.time.value).toBe(0.04)
    expect(sim.solvedNet()).toBe(net)
    sim.receive({ type: 'frame', seq: 1, result: rC, t: 0.08 })
    expect(sim.result.value).toEqual(rC)
    expect(sim.time.value).toBe(0.08)
  })

  it('keeps a flicker flag next to time: set by a frame that says so, cleared by one that does not and by a plain result', () => {
    const sim = createSimulation(() => {})
    expect(sim.flicker.value).toBe(false)
    sim.request(rcNet())
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.04, flicker: true })
    expect(sim.flicker.value).toBe(true)
    sim.receive({ type: 'frame', seq: 1, result: rC, t: 0.08 })
    expect(sim.flicker.value).toBe(false)
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.12, flicker: true })
    sim.request(netA)
    sim.receive({ type: 'result', seq: 2, result: rA })
    expect(sim.flicker.value).toBe(false)
    expect(sim.time.value).toBe(0)
  })

  it('ignores a frame older than the newest applied, and one for a seq never sent', () => {
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m))
    sim.request(rcNet(1000))
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.04 })
    sim.request(rcNet(2000))
    sim.receive({ type: 'frame', seq: 2, result: rC, t: 0.08 })
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.12 })
    expect(sim.result.value).toEqual(rC)
    expect(sim.time.value).toBe(0.08)
    sim.receive({ type: 'frame', seq: 77, result: rA, t: 9 })
    expect(sim.result.value).toEqual(rC)
  })

  it('coalesces rapid edits: one run in flight, the newest pending replaces older ones', () => {
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m))
    const n1 = rcNet(1000), n2 = rcNet(2000), n3 = rcNet(3000), n4 = rcNet(4000)
    sim.request(n1); sim.request(n2); sim.request(n3); sim.request(n4)
    expect(all).toHaveLength(1)
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.04 }) // the first frame of seq 1 acknowledges it
    expect(all).toHaveLength(2)
    expect(all[1]).toEqual({ type: 'run', seq: 2, netlist: n4 })
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.08 }) // more frames of the old run: no new send
    expect(all).toHaveLength(2)
    sim.receive({ type: 'frame', seq: 2, result: rC, t: 0.1 })
    expect(sim.solvedNet()).toBe(n4)
    expect(all).toHaveLength(2)
  })

  it('a DC netlist after a run goes back to solve and answers with a result', () => {
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m))
    sim.request(rcNet())
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.04 })
    sim.request(netB)
    expect(all[1]).toEqual({ type: 'solve', seq: 2, netlist: netB })
    sim.receive({ type: 'result', seq: 2, result: rC })
    expect(sim.result.value).toEqual(rC)
    expect(sim.solvedNet()).toBe(netB)
  })

  it('discharge, pause and resume reach the worker', () => {
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m))
    sim.discharge('C'); sim.pause(); sim.resume()
    expect(all).toEqual([{ type: 'discharge', id: 'C' }, { type: 'pause' }, { type: 'resume' }])
  })

  it('posts plain data for run', () => {
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m))
    sim.request(reactive(rcNet()))
    expect(() => structuredClone(all[0])).not.toThrow()
  })
})

describe('time mode on the main thread after fail()', () => {
  it('steps a fresh Transient from the scheduler; charge resets, confused stays false', () => {
    const clock = manual()
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m), undefined, clock)
    const net = rcNet()
    sim.request(net)
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 1 })
    sim.fail()
    // The worker's charge is gone: the local Transient starts empty at t = 0.
    expect(sim.time.value).toBe(0)
    expect(sim.solvedNet()).toBe(net)
    expect(clock.scheduled).toBe(true)
    let prev = volts(sim.result.value)
    for (let i = 0; i < 10; i++) {
      clock.frame(33)
      const v = volts(sim.result.value)
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
    expect(prev).toBeGreaterThan(0.5)
    expect(sim.time.value).toBeGreaterThan(0.2)
    expect(sim.confused.value).toBe(false)
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 5 }) // the dead worker is ignored
    expect(sim.time.value).toBeLessThan(1)
  })

  it('pause stops the loop and resume restarts it with no catch-up burst', () => {
    const clock = manual()
    const sim = createSimulation(() => {}, undefined, clock)
    sim.fail()
    sim.request(rcNet())
    clock.frame(33)
    const t0 = sim.time.value
    sim.pause()
    expect(clock.scheduled).toBe(false)
    clock.now() // time passes while hidden
    clock.frame(10_000)
    expect(sim.time.value).toBe(t0)
    sim.resume()
    expect(clock.scheduled).toBe(true)
    clock.frame(33)
    expect(sim.time.value - t0).toBeLessThan(0.05)
  })

  it('discharge empties the local capacitor at once; a DC netlist stops the loop', () => {
    const clock = manual()
    const sim = createSimulation(() => {}, () => rA, clock)
    sim.fail()
    sim.request(rcNet())
    for (let i = 0; i < 20; i++) clock.frame(33)
    expect(volts(sim.result.value)).toBeGreaterThan(1)
    sim.discharge('C')
    expect(volts(sim.result.value)).toBeLessThan(0.5)
    sim.request(netA)
    expect(clock.scheduled).toBe(false)
    expect(sim.result.value).toEqual(rA)
  })

  it('a fallback that cannot converge sets confused', () => {
    const clock = manual()
    const sim = createSimulation(() => {}, undefined, clock)
    sim.fail()
    sim.request({ parts: [{ id: 'C', kind: 'nope', nodes: {}, params: {} }, ...rcNet().parts] } as unknown as Netlist)
    clock.frame(33)
    expect(sim.result.value?.ok).toBe(false)
    expect(sim.confused.value).toBe(true)
  })
})

describe('time mode: solvedNet, stale frames, dispose', () => {
  it('keeps solvedNet on every frame of a run, including after an edit', () => {
    const sim = createSimulation(() => {})
    const n1 = rcNet(1000), n2 = rcNet(2000)
    sim.request(n1)
    for (let i = 1; i <= 4; i++) {
      sim.receive({ type: 'frame', seq: 1, result: rA, t: i * 0.03 })
      expect(sim.solvedNet()).toBe(n1)
    }
    sim.request(n2)
    for (let i = 1; i <= 4; i++) {
      sim.receive({ type: 'frame', seq: 2, result: rC, t: 1 + i * 0.03 })
      expect(sim.solvedNet()).toBe(n2)
    }
  })

  it('frames of an older run are ignored once the newer run has answered', () => {
    const sim = createSimulation(() => {})
    sim.request(rcNet(1000)); sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.03 })
    sim.request(rcNet(2000)); sim.receive({ type: 'frame', seq: 2, result: rC, t: 0.06 })
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.09 })
    expect(sim.result.value).toEqual(rC)
    expect(sim.time.value).toBe(0.06)
  })

  it('a late frame after a DC answer never overwrites it; time goes back to 0', () => {
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m))
    sim.request(rcNet()); sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.5 })
    sim.request(netB)
    // the DC solve is posted: older frames no longer apply, even before its answer
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.6 })
    expect(sim.time.value).toBe(0.5)
    sim.receive({ type: 'result', seq: 2, result: rC })
    expect(sim.time.value).toBe(0)
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.7 })
    expect(sim.result.value).toEqual(rC)
    expect(sim.solvedNet()).toBe(netB)
    expect(sim.time.value).toBe(0)
  })

  it('a solve sent while paused is still posted and answered', () => {
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m))
    sim.pause()
    sim.request(netA)
    expect(all.at(-1)).toEqual({ type: 'solve', seq: 1, netlist: netA })
    sim.receive({ type: 'result', seq: 1, result: rA })
    expect(sim.result.value).toEqual(rA)
  })

  it('dispose stops the main-thread loop', () => {
    const clock = manual()
    const sim = createSimulation(() => {}, undefined, clock)
    sim.fail()
    sim.request(rcNet())
    expect(clock.scheduled).toBe(true)
    sim.dispose()
    expect(clock.scheduled).toBe(false)
  })
})

describe('main-thread fallback: a settled circuit idles', () => {
  const failed = (net: Netlist) => {
    const clock = manual()
    const sim = createSimulation(() => {}, undefined, clock)
    sim.fail()
    sim.request(net)
    return { clock, sim }
  }

  it('keeps scheduling while the capacitor charges, stops once it has settled, and discharge wakes it', () => {
    const { clock, sim } = failed(rcNet())
    for (let i = 0; i < 20; i++) { clock.frame(33); expect(clock.scheduled).toBe(true) }
    for (let i = 0; i < 400 && clock.scheduled; i++) clock.frame(33)
    expect(clock.scheduled).toBe(false)
    const settledV = volts(sim.result.value)
    expect(settledV).toBeGreaterThan(8.99)
    sim.discharge('C')
    expect(volts(sim.result.value)).toBeLessThan(0.5)
    expect(clock.scheduled).toBe(true)
    clock.frame(33)
    expect(volts(sim.result.value)).toBeGreaterThan(0)
    expect(clock.scheduled).toBe(true)
  })

  it('an edit and a resume wake an idle loop; a paused loop is not woken by a discharge', () => {
    const { clock, sim } = failed(rcNet())
    for (let i = 0; i < 400 && clock.scheduled; i++) clock.frame(33)
    expect(clock.scheduled).toBe(false)
    sim.request(rcNet())
    expect(clock.scheduled).toBe(true)
    for (let i = 0; i < 400 && clock.scheduled; i++) clock.frame(33)
    sim.pause()
    sim.discharge('C')
    expect(clock.scheduled).toBe(false)
    sim.resume()
    expect(clock.scheduled).toBe(true)
  })

  it('a lone unwired capacitor idles', () => {
    const { clock } = failed({ parts: [{ id: 'C', kind: 'capacitor', nodes: { a: 'x', b: 'n' }, params: { farads: 100e-6 } }] })
    for (let i = 0; i < 5; i++) clock.frame(33)
    expect(clock.scheduled).toBe(false)
  })
})

describe('fast-forward through the bridge', () => {
  it('fastForward() posts the message', () => {
    const all: ToWorker[] = []
    const sim = createSimulation(m => all.push(m))
    sim.request(rcNet())
    sim.fastForward()
    expect(all.at(-1)).toEqual({ type: 'fastForward' })
  })

  it('surfaces jumped for the jumped frame only, never as flicker; time is the frame\'s own', () => {
    const sim = createSimulation(() => {})
    expect(sim.jumped.value).toBe(false)
    sim.request(rcNet())
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.04 })
    sim.receive({ type: 'frame', seq: 1, result: rC, t: 0.04, jumped: true })
    expect(sim.jumped.value).toBe(true)
    expect(sim.flicker.value).toBe(false)
    expect(sim.result.value).toEqual(rC)
    expect(sim.time.value).toBe(0.04)
    sim.receive({ type: 'frame', seq: 1, result: rC, t: 0.08 })
    expect(sim.jumped.value).toBe(false)
    // A plain result clears it too.
    sim.receive({ type: 'frame', seq: 1, result: rC, t: 0.08, jumped: true })
    sim.request(netA)
    sim.receive({ type: 'result', seq: 2, result: rA })
    expect(sim.jumped.value).toBe(false)
  })

  it('a jumped frame of a stale run is dropped (R12)', () => {
    const sim = createSimulation(() => {})
    sim.request(rcNet(1000))
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.04 })
    sim.request(rcNet(2000))
    sim.receive({ type: 'frame', seq: 2, result: rC, t: 0.08 })
    sim.receive({ type: 'frame', seq: 1, result: rA, t: 0.08, jumped: true })
    expect(sim.jumped.value).toBe(false)
    expect(sim.result.value).toEqual(rC)
  })

  it('after fail() the main-thread loop jumps and flags it', () => {
    const clock = manual()
    const sim = createSimulation(() => {}, undefined, clock)
    sim.fail()
    sim.request(rcNet())
    clock.frame(33)
    const t0 = sim.time.value
    sim.fastForward()
    expect(sim.jumped.value).toBe(true)
    expect(volts(sim.result.value)).toBeGreaterThan(8.99)
    expect(sim.time.value).toBe(t0)
  })
})
