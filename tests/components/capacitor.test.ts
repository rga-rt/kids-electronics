import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import Tray from '~/components/workbench/Tray.vue'
import PartView from '~/components/workbench/PartView.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { FREE_PLAY_TRAY } from '~/content/parts'
import type { CircuitDoc, PlacedPart } from '~/lib/circuit/doc'

const spy = vi.hoisted(() => ({ discharge: vi.fn() }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
// Like fixtures/sync-simulation, plus a time loop: a 'run' is answered at once with a first frame and a second one a
// simulated second later, from a real Transient (what the worker streams).
vi.mock('~/composables/useSimulation', async () => {
  const { createSimulation } = await vi.importActual<typeof import('~/composables/useSimulation')>('~/composables/useSimulation')
  const { solve } = await import('~/engine/solve')
  const { Transient } = await import('~/engine/transient')
  return {
    useSimulation: () => {
      const sim = createSimulation((m) => {
        if (m.type === 'solve') sim.receive({ type: 'result', seq: m.seq, result: solve(m.netlist) } as never)
        else if (m.type === 'run') {
          const tr = new Transient(m.netlist)
          sim.receive({ type: 'frame', seq: m.seq, ...tr.advance(0) } as never)
          for (let i = 0; i < 20; i++) tr.advance(0.05)
          sim.receive({ type: 'frame', seq: m.seq, ...tr.advance(0) } as never)
        }
      })
      sim.discharge = spy.discharge
      return sim
    },
  }
})

const cap = (farads = 100e-6): PlacedPart => ({ id: 'C', kind: 'capacitor', x: 300, y: 200, rotation: 0, params: { farads } })

async function render(parts: PlacedPart[], props: Record<string, unknown> = {}) {
  const store = useWorkbenchStore()
  store.loadDoc({ parts, wires: [] })
  const w = await mountSuspended(Workbench, { props })
  await flushPromises()
  return { w, store }
}

describe('capacitor in the tray', () => {
  it('lists the capacitor in free play with its value', async () => {
    const w = await mountSuspended(Tray, { props: { items: FREE_PLAY_TRAY } })
    await w.find('[data-tray-group="parts"]').trigger('click')
    const item = w.find('[data-tray-item="capacitor"]')
    expect(item.exists()).toBe(true)
    expect(item.attributes('aria-label')).toBe('Capacitor, 100 µF')
    expect(item.find('[data-value]').text()).toBe('100 µF')
  })
})

describe('capacitor glyph', () => {
  const props = { part: cap(), lit: 0, state: 'ok' as const }
  it('shows its charge with two decimals and a fill that follows it', async () => {
    const w = await mountSuspended(PartView, { props: { ...props, charge: 0.4567 }, attachTo: document.createElementNS('http://www.w3.org/2000/svg', 'svg') as never })
    const g = w.find('[data-part-id="C"]')
    expect(g.attributes('data-charge')).toBe('0.46')
    const full = Number(g.find('[data-capacitor-fill]').attributes('height'))
    await w.setProps({ charge: 1 })
    expect(w.find('[data-part-id="C"]').attributes('data-charge')).toBe('1.00')
    expect(Number(w.find('[data-capacitor-fill]').attributes('height'))).toBeGreaterThan(full)
    await w.setProps({ charge: 0 })
    expect(w.find('[data-capacitor-fill]').attributes('height')).toBe('0')
  })
  it('does not put data-charge on other parts', async () => {
    const w = await mountSuspended(PartView, { props: { part: { ...cap(), kind: 'lamp', params: {} }, lit: 0, state: 'ok' } })
    expect(w.find('[data-part-id="C"]').attributes('data-charge')).toBeUndefined()
  })
})

describe('capacitor in play', () => {
  beforeEach(() => spy.discharge.mockClear())
  it('starts empty on the bench', async () => {
    const { w } = await render([cap()])
    expect(w.find('[data-part-id="C"]').attributes('data-charge')).toBe('0.00')
  })
  it('empties on its card button: discharge once with the part id', async () => {
    const { w, store } = await render([cap()])
    store.selectedId = 'C'
    await flushPromises()
    const btn = w.find('[data-action="empty"]')
    expect(btn.attributes('aria-label')).toBe('Vaciar el capacitor')
    await btn.trigger('click')
    expect(spy.discharge).toHaveBeenCalledTimes(1)
    expect(spy.discharge).toHaveBeenCalledWith('C')
    await btn.trigger('keydown', { key: 'Enter' })
    expect(spy.discharge).toHaveBeenCalledTimes(2)
  })
  it('has no empty button on other parts', async () => {
    const { w, store } = await render([{ ...cap(), id: 'R', kind: 'resistor', params: { ohms: 330 } }])
    store.selectedId = 'R'
    await flushPromises()
    expect(w.find('[data-action="empty"]').exists()).toBe(false)
  })
  it('has no empty button while the capacitor is popped', async () => {
    const { w, store } = await render([cap()])
    store.selectedId = 'C'
    store.health.C = { overloadedMs: 0, popped: true }
    await flushPromises()
    expect(w.find('[data-part-id="C"]').attributes('data-state')).toBe('popped')
    expect(w.find('[data-action="repair"]').exists()).toBe(true)
    expect(w.find('[data-action="empty"]').exists()).toBe(false)
  })
  it('fills from a battery as frames arrive: data-charge rises above 0.00', async () => {
    const doc: CircuitDoc = {
      parts: [{ id: 'B', kind: 'battery', x: 100, y: 200, rotation: 0, params: { voltage: 9 } }, cap()],
      wires: [{ id: 'w1', from: 'B:a', to: 'C:a' }, { id: 'w2', from: 'C:b', to: 'B:b' }],
    }
    const { w } = await render([], {})
    useWorkbenchStore().loadDoc(doc)
    await flushPromises()
    const charge = Number(w.find('[data-part-id="C"]').attributes('data-charge'))
    expect(charge).toBeGreaterThan(0.3)
    expect(charge).toBeLessThanOrEqual(1)
  })
  it('the empty button is as big as the other selection buttons, at least 44 px across', async () => {
    const proto = (window as unknown as { SVGSVGElement: { prototype: Record<string, unknown> } }).SVGSVGElement.prototype
    const orig = proto.getScreenCTM
    proto.getScreenCTM = () => ({ a: 0.5, b: 0, c: 0, d: 0.5, e: 0, f: 0, inverse: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }) })
    try {
      const { w, store } = await render([cap()])
      store.selectedId = 'C'
      await flushPromises()
      const hit = (a: string) => Number(w.find(`[data-action="${a}"] [data-hit]`).attributes('data-hit-r'))
      expect(hit('empty')).toBe(hit('rotate'))
      expect(hit('empty') * 2 * 0.5).toBeGreaterThanOrEqual(44)
    } finally { proto.getScreenCTM = orig }
  })
  it('the value button steps the capacitance and the card shows es text', async () => {
    const { w, store } = await render([cap(10e-6)], { showUnits: true })
    store.selectedId = 'C'
    await flushPromises()
    expect(w.find('[data-action="value"]').text()).toContain('10 µF')
    await w.find('[data-action="value"]').trigger('click')
    expect(store.partsById.get('C')!.params.farads).toBe(100e-6)
    await flushPromises()
    expect(w.find('[data-action="value"]').text()).toContain('100 µF')
    expect(w.find('[data-component-card]').text()).toContain('Se llena')
    expect(w.find('[data-component-card]').text()).toContain('Al revés se estropea.')
  })
})
