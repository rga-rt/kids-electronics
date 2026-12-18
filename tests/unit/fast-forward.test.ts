import { describe, it, expect } from 'vitest'
import { fastForwardState } from '../../lib/fastForward'
import type { Netlist, NetPart, PartKind } from '../../engine/types'
import es from '../../locales/es.json'
import en from '../../locales/en.json'

const net = (...kinds: PartKind[]): Netlist => ({ parts: kinds.map((kind, i) => ({ id: `p${i}`, kind, nodes: {}, params: {} }) as NetPart) })

describe('fastForwardState', () => {
  it('is hidden with no capacitor', () => {
    expect(fastForwardState(null)).toBe('hidden')
    expect(fastForwardState(net('battery', 'resistor', 'led'))).toBe('hidden')
  })
  it('is ready with a capacitor and nothing that ticks', () => {
    expect(fastForwardState(net('battery', 'resistor', 'capacitor', 'led'))).toBe('ready')
  })
  it('is disabled when a 555 or a counter is on the board', () => {
    expect(fastForwardState(net('battery', 'capacitor', 'timer555'))).toBe('disabled-clocked')
    expect(fastForwardState(net('battery', 'capacitor', 'counter4017'))).toBe('disabled-clocked')
  })
  it('has its strings in both languages', () => {
    expect(es.fastForward.button).toBe('Adelantar')
    expect(en.fastForward.button).toBe('Fast-forward')
    expect(es.fastForward.clocked).toBe('Este circuito late solo: no hay nada que adelantar.')
    expect(en.fastForward.clocked).toBe('This circuit ticks by itself: nothing to fast-forward.')
  })
})
