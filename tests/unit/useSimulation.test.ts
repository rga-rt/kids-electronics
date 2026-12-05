import { describe, it, expect } from 'vitest'
import { reactive } from 'vue'
import { createSimulation } from '../../composables/useSimulation'
import type { ToWorker } from '../../engine/protocol'
import type { Netlist, SolveResult } from '../../engine/types'

const mk = (id: string): Netlist => ({ parts: [{ id, kind: 'wire', nodes: { a: 'x', b: 'y' }, params: {} }] })
const netA = mk('A'), netB = mk('B'), netC = mk('C')
const res = (n: number): SolveResult => ({ ok: true, parts: { p: { current: n, voltage: n, power: n } }, iterations: n, nodes: {}, islands: {} })
const rA = res(1), rC = res(3)

describe('useSimulation bridge', () => {
  it('sends at most one in-flight request and keeps only the newest pending', () => {
    const sent: ToWorker[] = []
    const sim = createSimulation(m => sent.push(m))
    sim.request(netA); sim.request(netB); sim.request(netC)
    expect(sent.map(s => s.netlist)).toEqual([netA])
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sent.map(s => s.netlist)).toEqual([netA, netC])
  })

  it('ignores stale results', () => {
    const sent: ToWorker[] = []
    const sim = createSimulation(m => sent.push(m))
    sim.request(netA)
    sim.request(netB)
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    sim.receive({ type: 'result', seq: sent[1].seq, result: rC })
    expect(sim.result.value).toEqual(rC)
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sim.result.value).toEqual(rC)
  })

  it('applies a result whose newer request was coalesced, then sends the pending', () => {
    const sent: ToWorker[] = []
    const sim = createSimulation(m => sent.push(m))
    sim.request(netA); sim.request(netB)
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sim.result.value).toEqual(rA)
    expect(sent).toHaveLength(2)
    expect(sent[1].netlist).toEqual(netB)
  })

  it('a stale message does not wedge the in-flight state', () => {
    const sent: ToWorker[] = []
    const sim = createSimulation(m => sent.push(m))
    sim.request(netA)
    sim.receive({ type: 'result', seq: 99, result: rC })
    sim.request(netB)
    expect(sent).toHaveLength(1)
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sent).toHaveLength(2)
  })

  it('posts plain data, not Vue proxies', () => {
    const sent: ToWorker[] = []
    const sim = createSimulation(m => sent.push(m))
    const net = reactive(mk('R'))
    sim.request(net)
    expect(() => structuredClone(sent[0])).not.toThrow()
    expect(sent[0].netlist).not.toBe(net)
    expect(sent[0].netlist).toEqual(mk('R'))
  })

  it('ignores a result for a seq that was never sent', () => {
    const sent: ToWorker[] = []
    const sim = createSimulation(m => sent.push(m))
    sim.request(netA)
    sim.receive({ type: 'result', seq: 50, result: rC })
    expect(sim.result.value).toBeNull()
    sim.receive({ type: 'result', seq: sent[0].seq, result: rA })
    expect(sim.result.value).toEqual(rA)
  })

  it('fail() reports a not-ok result and un-wedges the in-flight state', () => {
    const sent: ToWorker[] = []
    const sim = createSimulation(m => sent.push(m))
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
    const sent: ToWorker[] = []
    const solved: Netlist[] = []
    const sim = createSimulation(m => sent.push(m), (n) => { solved.push(n); return n.parts[0]!.id === 'A' ? rA : rC })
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
    const sent: ToWorker[] = []
    const sim = createSimulation(m => sent.push(m), () => rA)
    sim.request(netA)
    sim.receive({ type: 'result', seq: sent[0].seq, result: bad })
    expect(sim.confused.value).toBe(false)
  })
})

describe('useSimulation: solvedNet', () => {
  it('names the netlist the current result answers', () => {
    const sent: ToWorker[] = []
    const sim = createSimulation(m => sent.push(m))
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
