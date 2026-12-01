import { describe, it, expect } from 'vitest'
import { reactive } from 'vue'
import { createSimulation } from '../../composables/useSimulation'
import type { ToWorker } from '../../engine/protocol'
import type { Netlist, SolveResult } from '../../engine/types'

const mk = (id: string): Netlist => ({ parts: [{ id, kind: 'wire', a: 'x', b: 'y', params: {} }] })
const netA = mk('A'), netB = mk('B'), netC = mk('C')
const res = (n: number): SolveResult => ({ ok: true, parts: { p: { current: n, voltage: n, power: n } }, iterations: n })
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
