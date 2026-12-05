import { describe, it, expect } from 'vitest'
import { stepHealth, POP_AFTER_MS } from '../../engine/health'
import type { Netlist, NetPart, PartResult, SolveResult } from '../../engine/types'

type OkResult = Extract<SolveResult, { ok: true }>

const part = (id: string, kind: NetPart['kind']): NetPart => ({ id, kind, nodes: { a: 'a', b: 'b' }, params: {} })
const ok = (parts: Record<string, PartResult>): OkResult => ({ ok: true, parts, iterations: 1, nodes: {}, islands: {} })
const overloadedRes = ok({ r1: { current: 0.1, voltage: 1, power: 0.5 } }) // resistor > 0.25 W
const fineRes = ok({ r1: { current: 0.01, voltage: 1, power: 0.01 } })
const net: Netlist = { parts: [part('r1', 'resistor')] }

describe('stepHealth', () => {
  it('POP_AFTER_MS is 600', () => {
    expect(POP_AFTER_MS).toBe(600)
  })

  it('pops on the 6th 100 ms overloaded step, not the 5th', () => {
    let h: Record<string, { overloadedMs: number; popped: boolean }> = {}
    for (let i = 1; i <= 5; i++) {
      h = stepHealth(h, net, overloadedRes, 100).health
      expect(h.r1.popped).toBe(false)
      expect(h.r1.overloadedMs).toBe(i * 100)
    }
    h = stepHealth(h, net, overloadedRes, 100).health
    expect(h.r1.popped).toBe(true)
  })

  it('resets the counter when the overload stops', () => {
    let h = stepHealth({}, net, overloadedRes, 100).health
    h = stepHealth(h, net, overloadedRes, 100).health
    h = stepHealth(h, net, fineRes, 100).health
    expect(h.r1.overloadedMs).toBe(0)
    expect(h.r1.popped).toBe(false)
  })

  it('overload after a reset starts counting from zero', () => {
    let h = stepHealth({}, net, overloadedRes, 100).health
    h = stepHealth(h, net, overloadedRes, 100).health
    h = stepHealth(h, net, fineRes, 100).health
    h = stepHealth(h, net, overloadedRes, 100).health
    expect(h.r1.overloadedMs).toBe(100)
    expect(h.r1.popped).toBe(false)
  })

  it('stays popped once the overload stops', () => {
    let h = stepHealth({}, net, overloadedRes, 600).health
    expect(h.r1.popped).toBe(true)
    h = stepHealth(h, net, fineRes, 100).health
    expect(h.r1.popped).toBe(true)
  })

  it('does not mutate prev', () => {
    const prev = { r1: { overloadedMs: 100, popped: false } }
    const snapshot = JSON.parse(JSON.stringify(prev))
    const next = stepHealth(prev, net, overloadedRes, 100).health
    expect(prev).toEqual(snapshot)
    expect(next).not.toBe(prev)
  })

  it('drops parts not in the netlist, but keeps popped ones', () => {
    const prev = {
      gone: { overloadedMs: 300, popped: false },
      old: { overloadedMs: 600, popped: true },
    }
    const next = stepHealth(prev, net, fineRes, 100).health
    expect(next.gone).toBeUndefined()
    expect(next.old).toMatchObject({ popped: true })
    expect(next.r1).toBeDefined()
  })

  it('batteries never pop, even when hot', () => {
    const bnet: Netlist = { parts: [part('b1', 'battery')] }
    const bres = ok({ b1: { current: -4.5, voltage: 9, power: 1 } })
    let h: Record<string, { overloadedMs: number; popped: boolean }> = {}
    for (let i = 0; i < 20; i++) h = stepHealth(h, bnet, bres, 100).health
    expect(h.b1.popped).toBe(false)
    expect(h.b1.overloadedMs).toBe(0)
  })
})

describe('stepHealth: overloaded and changed', () => {
  it('reports an overload that has not popped yet', () => {
    const s1 = stepHealth({}, net, overloadedRes, 100)
    expect(s1.overloaded).toBe(true)
    expect(s1.changed).toBe(true)
    expect(stepHealth(s1.health, net, fineRes, 100).overloaded).toBe(false)
  })

  it('a part that pops on this step no longer counts as overloaded', () => {
    const s = stepHealth({ r1: { overloadedMs: 500, popped: false } }, net, overloadedRes, 100)
    expect(s.health.r1!.popped).toBe(true)
    expect(s.overloaded).toBe(false)
  })

  it('reuses unchanged entries and says when nothing changed', () => {
    const prev = { r1: { overloadedMs: 0, popped: false }, old: { overloadedMs: 600, popped: true } }
    const s = stepHealth(prev, net, fineRes, 100)
    expect(s.changed).toBe(false)
    expect(s.health).not.toBe(prev)
    expect(s.health.r1).toBe(prev.r1)
    expect(s.health.old).toBe(prev.old)
  })

  it('a dropped part is a change', () => {
    expect(stepHealth({ r1: { overloadedMs: 0, popped: false }, gone: { overloadedMs: 0, popped: false } }, net, fineRes, 100).changed).toBe(true)
  })
})
