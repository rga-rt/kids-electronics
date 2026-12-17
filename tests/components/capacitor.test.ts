import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import Tray from '~/components/workbench/Tray.vue'
import PartView from '~/components/workbench/PartView.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { FREE_PLAY_TRAY } from '~/content/parts'
import type { PlacedPart } from '~/lib/circuit/doc'

const spy = vi.hoisted(() => ({ discharge: vi.fn() }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
vi.mock('~/composables/useSimulation', async () => {
  const { useSimulation } = await import('./fixtures/sync-simulation')
  return { useSimulation: () => { const sim = useSimulation(); sim.discharge = spy.discharge; return sim } }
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
    expect(Number(btn.find('[data-hit]').attributes('data-hit-r')) * 2).toBeGreaterThanOrEqual(44 / 2)
    await btn.trigger('click')
    expect(spy.discharge).toHaveBeenCalledTimes(1)
    expect(spy.discharge).toHaveBeenCalledWith('C')
    await btn.trigger('keydown', { key: 'Enter' })
    expect(spy.discharge).toHaveBeenCalledTimes(2)
  })
  it('has no empty button on other parts', async () => {
    const { w, store } = await render([{ ...cap(), kind: 'resistor', params: { ohms: 330 } }])
    store.selectedId = 'C'
    await flushPromises()
    expect(w.find('[data-action="empty"]').exists()).toBe(false)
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
