import { describe, it, expect, type MockInstance, beforeAll, beforeEach, afterEach, vi } from 'vitest'
import { effectScope, nextTick, ref, toRaw, type EffectScope } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { useDiscoveries } from '~/composables/useDiscoveries'
import { useProfilesStore } from '~/stores/profiles'
import { useWorkbenchStore } from '~/stores/workbench'
import { solve } from '~/engine/solve'
import { Transient } from '~/engine/transient'
import type { Netlist, SolveResult } from '~/engine/types'
import type { TerminalId } from '~/lib/circuit/doc'
import { bat, btn, controlParallel, lamp, loop, part, wire } from '../unit/fixtures/world1-docs'
import { parallel } from '../unit/fixtures/world2-docs'

// The composable driven by hand: the test says which solve has "arrived", so results can lag the bench the way
// a worker's answer does. (The component tests use a synchronous simulation, where a result is never stale.)
describe('useDiscoveries with a hand-driven simulation', () => {
  let scope: EffectScope
  let discover: MockInstance<ReturnType<typeof useProfilesStore>['discover']>
  const result = ref<SolveResult | null>(null)
  let solved: Netlist | null = null
  let clock: number | undefined
  let store: ReturnType<typeof useWorkbenchStore>
  let found: ReturnType<typeof useDiscoveries>

  beforeAll(() => { vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } }) })
  beforeEach(async () => {
    setActivePinia(createPinia())
    const profiles = useProfilesStore()
    await profiles.create('Sofi', 10, 'lumi')
    store = useWorkbenchStore()
    discover = vi.spyOn(profiles, 'discover')
    result.value = null
    solved = null
    clock = undefined
    scope = effectScope()
    found = scope.run(() => useDiscoveries({
      store, profiles, result, solvedNet: () => solved, launched: () => new Set(), reading: () => null, enabled: () => true, time: () => clock as number,
    }))!
  })
  afterEach(() => scope.stop())

  /** The answer for the netlist `of` (default: the bench as it is now) arrives. */
  async function arrives(of: Netlist = store.netlist) {
    const net = toRaw(of)
    solved = net
    result.value = solve(net)
    await nextTick()
    await flushPromises()
  }
  const earned = () => discover.mock.calls.map((c) => c[0])

  it('skips a result that answers another circuit, takes the first fresh one as baseline, then awards a real change', async () => {
    store.loadDoc(loop(bat(3), lamp('l1')))
    const old = store.netlist
    store.loadDoc({ parts: [], wires: [] }) // the bench moved on; the worker's answer for the loop is still on its way
    await arrives(old)
    expect(earned()).toEqual([])

    // The kid builds two lamps side by side before the answer for the empty bench or the new circuit arrives.
    const p = parallel(bat(3), lamp('l1'), lamp('l2'))
    for (const part of p.parts) store.addPart(part.kind, 0, 0, part.params)
    const ids = store.doc.parts.map((x) => x.id)
    const at = (id: string) => ids[p.parts.findIndex((x) => x.id === id)]!
    const end = (t: string): TerminalId => { const [id, pin] = t.split(':'); return `${at(id!)}:${pin!}` }
    for (const w of p.wires) store.connect(end(w.from), end(w.to))
    await arrives(old) // another stale answer: still nothing
    expect(earned()).toEqual([])
    await arrives() // fresh: the baseline, whatever was true then is not the kid's discovery
    expect(earned()).toEqual([])

    // Popping a lamp is a change that was not true at the baseline.
    store.health[ids[1]!] = { popped: true, overloadedMs: 600 }
    await nextTick()
    await arrives()
    expect(earned()).toEqual(['pop'])
    expect(found.current.value).toBe('pop')
  })

  it('a find made from presses and slides alone is not awarded, even after an unrelated edit', async () => {
    store.loadDoc(controlParallel(btn(), 3)) // finished: two lamps side by side behind a button
    await arrives()
    expect(earned()).toEqual([])
    store.setPressed('btn', true)
    await arrives()
    expect(earned()).toEqual([]) // the lamps lit by the press: parallel, but made with a finger, not by rewiring
    store.addPart('resistor', 0, 0, { ohms: 100 }) // an edit that rewires nothing the lamps use
    await arrives()
    expect(earned()).toEqual([])
    expect(found.current.value).toBeNull()
  })

  it('the clock is earned by a real 555 astable fed with the simulated time, and not without it', async () => {
    const t = (id: string, pin: string) => `${id}:${pin}` as TerminalId
    const doc = {
      parts: [bat(9), part('r1', 'resistor', { ohms: 10000 }), part('r2', 'resistor', { ohms: 100000 }), part('c', 'capacitor', { farads: 10e-6 }),
        part('u', 'timer555'), part('rl', 'resistor', { ohms: 470 }), part('led', 'led', { color: 'red' })],
      wires: [
        wire(t('bat', 'a'), t('r1', 'a')), wire(t('r1', 'b'), t('r2', 'a')), wire(t('r2', 'b'), t('c', 'a')), wire(t('c', 'b'), t('bat', 'b')),
        wire(t('u', 'gnd'), t('bat', 'b')), wire(t('u', 'trig'), t('c', 'a')), wire(t('u', 'thr'), t('c', 'a')), wire(t('u', 'dis'), t('r1', 'b')),
        wire(t('u', 'vcc'), t('bat', 'a')), wire(t('u', 'out'), t('rl', 'a')), wire(t('rl', 'b'), t('led', 'a')), wire(t('led', 'b'), t('bat', 'b')),
      ],
    }
    store.loadDoc(doc)
    const loaded = toRaw(store.netlist)
    const net = () => toRaw(store.netlist)
    const play = async (withTime: boolean, seconds: number) => {
      const tr = new Transient(net())
      solved = net()
      for (let k = 0; k < Math.round(seconds / 0.002); k++) {
        const r = tr.advance(0.002)
        clock = withTime ? r.t : undefined
        result.value = r.result
        await nextTick()
      }
      await flushPromises()
    }
    expect(loaded).toBeTruthy()
    await play(true, 6) // loaded and never edited: it blinks, but no discovery
    expect(earned()).toEqual([])
    store.addPart('resistor', 0, 0, { ohms: 100 }) // the kid's edit
    await play(false, 6)
    expect(earned()).toEqual([])
    await play(true, 6)
    expect(earned()).toEqual(['clock'])
    expect(found.current.value).toBe('clock')
    await play(true, 3)
    expect(earned()).toEqual(['clock'])
  })
})
