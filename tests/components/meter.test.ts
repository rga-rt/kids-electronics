import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { useMeterStore } from '~/stores/meter'
import { terminalPosition } from '~/lib/circuit/geometry'
import type { CircuitDoc } from '~/lib/circuit/doc'
import type { Reading } from '~/lib/meter'

vi.mock('~/lib/sound', () => ({ playSound: vi.fn() }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
vi.mock('~/composables/useSimulation', () => import('./fixtures/sync-simulation'))

const lone: CircuitDoc = { parts: [{ id: 'b1', kind: 'battery', x: 200, y: 200, rotation: 0, params: { voltage: 3 } }], wires: [] }
const two: CircuitDoc = {
  parts: [
    { id: 'b1', kind: 'battery', x: 200, y: 200, rotation: 0, params: { voltage: 3 } },
    { id: 'b2', kind: 'battery', x: 200, y: 400, rotation: 0, params: { voltage: 9 } },
  ],
  wires: [],
}
const loopDoc: CircuitDoc = {
  parts: [
    { id: 'b1', kind: 'battery', x: 200, y: 200, rotation: 0, params: { voltage: 3 } },
    { id: 'l1', kind: 'lamp', x: 500, y: 200, rotation: 0, params: {} },
  ],
  wires: [{ id: 'w1', from: 'b1:a', to: 'l1:a' }, { id: 'w2', from: 'l1:b', to: 'b1:b' }],
}
const ptr = (x: number, y: number, id = 1) => ({ clientX: x, clientY: y, pointerId: id, button: 0, isPrimary: true })

enableAutoUnmount(beforeEach)
beforeEach(() => { useMeterStore().reset() })

async function render(doc: CircuitDoc, props: Record<string, unknown> = { meter: true }, on = true) {
  const store = useWorkbenchStore()
  store.loadDoc(doc)
  const w = await mountSuspended(Workbench, { props })
  await flushPromises()
  if (on) await w.find('[data-action="meter"]').trigger('click')
  const key = async (tid: string, k: string) => { await w.find(`[data-terminal="${tid}"]`).trigger('keydown', { key: k }); await flushPromises() }
  const reading = () => w.find('[data-meter-reading]').text()
  return { w, store, meter: useMeterStore(), key, reading }
}

describe('multimeter on the workbench', () => {
  it('has no meter button unless asked for', async () => {
    const { w } = await render(lone, {}, false)
    expect(w.find('[data-action="meter"]').exists()).toBe(false)
  })

  it('the button toggles the panel and probes, and is a labelled pressed button', async () => {
    const { w } = await render(lone, { meter: true }, false)
    const btn = w.find('[data-action="meter"]')
    expect(btn.attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-meter-reading]').exists()).toBe(false)
    await btn.trigger('click')
    expect(btn.attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-meter-reading]').exists()).toBe(true)
    expect(w.find('[data-probe="red"]').attributes('aria-label')).toBeTruthy()
    expect(w.find('[data-probe="black"]').attributes('aria-label')).toBeTruthy()
    await btn.trigger('click')
    expect(w.find('[data-meter-reading]').exists()).toBe(false)
  })

  it('keys 1 and 2 on terminals place the probes: 3.0 V, swapped -3.0 V', async () => {
    const { key, reading, meter } = await render(lone)
    expect(reading()).toBe('—')
    await key('b1:a', '1')
    expect(meter.red).toBe('b1:a')
    expect(reading()).toBe('—') // one probe
    await key('b1:b', '2')
    expect(reading()).toMatch(/^3[.,]0 V$/)
    await key('b1:b', '1')
    await key('b1:a', '2')
    expect(reading()).toMatch(/^[-−]3[.,]0 V$/)
  })

  it('reads a dash across separate circuits', async () => {
    const { key, reading } = await render(two)
    await key('b1:a', '1')
    await key('b2:b', '2')
    expect(reading()).toBe('—')
  })

  it('emits the readings', async () => {
    const { w, key } = await render(lone)
    await key('b1:a', '1')
    await key('b1:b', '2')
    const got = (w.emitted('reading') ?? []).map((e) => e[0] as Reading | null)
    expect(got.at(-1)).toMatchObject({ quantity: 'volts' })
    expect(got.at(-1)!.value).toBeCloseTo(3, 3)
  })

  it('tapping a wire reads the loop current, shows the direction, and the wire stays deletable', async () => {
    const { w, store, reading } = await render(loopDoc)
    const wire = w.find('[data-wire-id="w1"]')
    await wire.trigger('pointerdown', ptr(350, 200))
    await wire.trigger('pointerup', ptr(350, 200))
    await flushPromises()
    expect(reading()).toMatch(/^[-−]?273 mA$/)
    expect(w.find('[data-meter-arrow]').exists()).toBe(true)
    await w.find('[data-action="delete-wire"]').trigger('click')
    expect(store.doc.wires.map((x) => x.id)).toEqual(['w2'])
    await flushPromises()
    expect(reading()).toBe('—')
  })

  it('with the meter on, wires are focusable and Enter reads them', async () => {
    const { w, reading } = await render(loopDoc)
    const wire = w.find('[data-wire-id="w2"]')
    expect(wire.attributes('tabindex')).toBe('0')
    expect(wire.attributes('aria-label')).toBeTruthy()
    await wire.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(reading()).toMatch(/273 mA$/)
  })

  it('without the meter, wires are not focusable', async () => {
    const { w } = await render(loopDoc, { meter: true }, false)
    expect(w.find('[data-wire-id="w1"]').attributes('tabindex')).toBeUndefined()
  })

  it('drags a probe onto a terminal', async () => {
    const { w, meter } = await render(lone)
    const pos = terminalPosition(lone.parts[0]!, 'a')
    const probe = w.find('[data-probe="red"]')
    await probe.trigger('pointerdown', ptr(5, 5))
    await probe.trigger('pointermove', ptr(pos.x + 6, pos.y + 4))
    await probe.trigger('pointerup', ptr(pos.x + 6, pos.y + 4))
    await flushPromises()
    expect(meter.red).toBe('b1:a')
  })

  it('dropping a probe on empty canvas takes it off', async () => {
    const { w, meter, key } = await render(lone)
    await key('b1:a', '1')
    const probe = w.find('[data-probe="red"]')
    await probe.trigger('pointerdown', ptr(5, 5))
    await probe.trigger('pointermove', ptr(900, 600))
    await probe.trigger('pointerup', ptr(900, 600))
    await flushPromises()
    expect(meter.red).toBeNull()
  })

  it('a probe on a deleted part clears', async () => {
    const { store, meter, key, reading } = await render(lone)
    await key('b1:a', '1')
    await key('b1:b', '2')
    store.removePart('b1')
    await flushPromises()
    expect(meter.red).toBeNull()
    expect(meter.black).toBeNull()
    expect(reading()).toBe('—')
  })

  it('never touches the doc, the history or the netlist', async () => {
    const { w, store, key } = await render(lone)
    const before = { key: store.netlistKey, undo: store.undoStack.length, doc: JSON.stringify(store.doc) }
    await key('b1:a', '1')
    await key('b1:b', '2')
    const probe = w.find('[data-probe="red"]')
    await probe.trigger('pointerdown', ptr(5, 5))
    await probe.trigger('pointermove', ptr(300, 300))
    await probe.trigger('pointerup', ptr(300, 300))
    await flushPromises()
    expect(store.netlistKey).toBe(before.key)
    expect(store.undoStack.length).toBe(before.undo)
    expect(JSON.stringify(store.doc)).toBe(before.doc)
  })

  it('leaving the screen turns the meter off', async () => {
    const { w, meter, key } = await render(lone)
    await key('b1:a', '1')
    w.unmount()
    expect(meter.on).toBe(false)
    expect(meter.red).toBeNull()
  })

  it('the panel shows the meter card', async () => {
    const { w } = await render(lone)
    expect(w.find('[data-meter-card]').text()).toContain('multímetro')
  })
})

describe('where the meter shows', () => {
  async function player(world: number) {
    const { mountSuspended: mount } = await import('@nuxt/test-utils/runtime')
    const { default: ProjectPlayer } = await import('~/components/play/ProjectPlayer.vue')
    const { WORLD_1 } = await import('~/content/world-1')
    const w = await mount(ProjectPlayer, { props: { project: { ...WORLD_1[0]!, world } } })
    await flushPromises()
    return w
  }
  it('is in World 3 projects only', async () => {
    expect((await player(3)).find('[data-action="meter"]').exists()).toBe(true)
    expect((await player(1)).find('[data-action="meter"]').exists()).toBe(false)
    expect((await player(2)).find('[data-action="meter"]').exists()).toBe(false)
  })
  it('reaches the player as a reading that meets a measured goal', async () => {
    const { WORLD_1 } = await import('~/content/world-1')
    const { default: ProjectPlayer } = await import('~/components/play/ProjectPlayer.vue')
    vi.useFakeTimers()
    try {
      const project = {
        ...WORLD_1[0]!, world: 3,
        guided: [{ text: { es: 'Mide la pila', en: 'Measure the battery' }, check: { type: 'measured', quantity: 'volts', min: 2.5, max: 3.5 } as const }],
      }
      const w = await mountSuspended(ProjectPlayer, { props: { project } })
      await flushPromises()
      const store = useWorkbenchStore()
      await w.find('[data-action="start"]').trigger('click')
      await flushPromises()
      const id = store.addPart('battery', 200, 200, { voltage: 3 })
      await flushPromises()
      await w.find('[data-action="meter"]').trigger('click')
      await w.find(`[data-terminal="${id}:a"]`).trigger('keydown', { key: '1' })
      await vi.advanceTimersByTimeAsync(800)
      expect(w.find('[data-phase]').attributes('data-phase')).toBe('guided')
      await w.find(`[data-terminal="${id}:b"]`).trigger('keydown', { key: '2' })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(800)
      await flushPromises()
      expect(w.find('[data-phase]').attributes('data-phase')).toBe('challenge')
    } finally {
      vi.useRealTimers()
    }
  })
})
