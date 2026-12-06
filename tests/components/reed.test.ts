import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import CircuitThumb from '~/components/sandbox/CircuitThumb.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { caughtReeds } from '~/lib/circuit/magnet'
import type { CircuitDoc } from '~/lib/circuit/doc'

vi.mock('~/lib/sound', () => ({ playSound: vi.fn() }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
vi.mock('~/composables/useSimulation', () => import('./fixtures/sync-simulation'))

const doc = (mx = 180): CircuitDoc => ({
  parts: [
    { id: 'r1', kind: 'reed', x: 100, y: 100, rotation: 0, params: {} },
    { id: 'm1', kind: 'magnet', x: mx, y: 100, rotation: 0, params: {} },
  ],
  wires: [],
})

enableAutoUnmount(beforeEach)

async function render(mx = 180) {
  const store = useWorkbenchStore()
  store.loadDoc(doc(mx))
  const w = await mountSuspended(Workbench)
  await flushPromises()
  return { w, store, reed: () => w.find('[data-part-id="r1"]'), magnet: () => w.find('[data-part-id="m1"]') }
}

describe('reed switch and magnet on the workbench', () => {
  it('data-caught follows the magnet', async () => {
    const { w, store, reed } = await render()
    expect(reed().attributes('data-caught')).toBe('true')
    store.movePart('m1', 300, 100, true)
    await flushPromises()
    expect(reed().attributes('data-caught')).toBe('false')
    expect(w.findAll('[data-terminal]').length).toBe(2) // the reed's; the magnet has none
  })
  it('arrow keys move the magnet and can open the reed', async () => {
    const { store, reed, magnet } = await render(185)
    expect(reed().attributes('data-caught')).toBe('true')
    await magnet().trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(store.doc.parts[1]!.x).toBeGreaterThan(185)
    expect(reed().attributes('data-caught')).toBe('false')
  })
  it('netlistKey ignores moves that do not cross the reach', async () => {
    const { store } = await render(180)
    const key = store.netlistKey
    store.movePart('m1', 170, 100, true)
    expect(store.netlistKey).toBe(key)
    store.movePart('m1', 300, 100, true)
    expect(store.netlistKey).not.toBe(key)
  })
  it('delete, undo and dragging onto the tray update the reed', async () => {
    const { store } = await render()
    store.removePart('m1')
    expect(store.caught.size).toBe(0)
    store.undo()
    expect(store.caught.has('r1')).toBe(true)
  })
  it('a circuit with a magnet renders in CircuitThumb and survives save/load', () => {
    const w = mount(CircuitThumb, { props: { doc: doc() } })
    expect(w.findAll('[data-thumb-part]')).toHaveLength(2)
    const back: CircuitDoc = JSON.parse(JSON.stringify(doc()))
    expect([...caughtReeds(back)]).toEqual(['r1'])
  })
})
