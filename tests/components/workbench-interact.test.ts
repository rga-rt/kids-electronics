import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { solve } from '~/engine/solve'
import type { CircuitDoc, TrayItem } from '~/lib/circuit/doc'

vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
vi.mock('~/composables/useSimulation', async () => {
  const { createSimulation } = await vi.importActual<typeof import('~/composables/useSimulation')>('~/composables/useSimulation')
  return {
    useSimulation: () => {
      const sim = createSimulation((m) => {
        if (m.type === 'solve') sim.receive({ type: 'result', seq: m.seq, result: solve(m.netlist) } as never)
      })
      return sim
    },
  }
})

// Coordinates: happy-dom has no getScreenCTM and a zero-origin bounding rect, so the screen->canvas
// mapping falls back to canvas = (client - pan) / zoom. With the initial pan (0,0) and zoom 1,
// "client (300, 200)" therefore means "canvas (300, 200)".

const empty: CircuitDoc = { parts: [], wires: [] }
const two: CircuitDoc = {
  parts: [
    { id: 'b1', kind: 'battery', x: 200, y: 200, rotation: 0, params: { voltage: 3 } },
    { id: 'l1', kind: 'lamp', x: 500, y: 200, rotation: 0, params: {} },
  ],
  wires: [],
}
const tray: TrayItem[] = [{ kind: 'battery', params: { voltage: 3 } }, { kind: 'lamp' }]

async function render(doc: CircuitDoc, props: Record<string, unknown> = { tray }) {
  const store = useWorkbenchStore()
  store.loadDoc(doc)
  const w = await mountSuspended(Workbench, { props })
  await flushPromises()
  return { w, store, svg: w.find('[data-workbench]') }
}
const ptr = (x: number, y: number, id = 1) => ({ clientX: x, clientY: y, pointerId: id, button: 0, isPrimary: true })

describe('Workbench interaction', () => {
  it('places a part dragged from the tray', async () => {
    const { w, store } = await render(empty)
    const item = w.find('[data-tray-item="lamp"]')
    await item.trigger('pointerdown', ptr(40, 580))
    await item.trigger('pointermove', ptr(300, 200))
    await item.trigger('pointerup', ptr(300, 200))
    expect(store.doc.parts).toHaveLength(1)
    expect(store.doc.parts[0]).toMatchObject({ kind: 'lamp', x: 300, y: 200 })
  })

  it('passes tray params to the new part', async () => {
    const { w, store } = await render(empty)
    const item = w.find('[data-tray-item="battery"]')
    await item.trigger('pointerdown', ptr(40, 580))
    await item.trigger('pointermove', ptr(300, 200))
    await item.trigger('pointerup', ptr(300, 200))
    expect(store.doc.parts[0]!.params.voltage).toBe(3)
  })

  it('wires terminal to terminal, snapping within 28 px', async () => {
    const { w, store, svg } = await render(two)
    await w.find('[data-terminal="b1:a"]').trigger('pointerdown', ptr(200, 150))
    await svg.trigger('pointermove', ptr(300, 190))
    await svg.trigger('pointermove', ptr(476, 200)) // l1:a is at (456, 200): 20 px away
    expect(w.find('[data-wire-preview]').exists()).toBe(true)
    await svg.trigger('pointerup', ptr(476, 200))
    expect(store.doc.wires).toHaveLength(1)
    expect(store.doc.wires[0]).toMatchObject({ from: 'b1:a', to: 'l1:a' })
  })

  it('cancels a wire dropped far from any terminal', async () => {
    const { w, store, svg } = await render(two)
    await w.find('[data-terminal="b1:a"]').trigger('pointerdown', ptr(200, 150))
    await svg.trigger('pointermove', ptr(350, 400))
    await svg.trigger('pointerup', ptr(350, 400))
    expect(store.doc.wires).toHaveLength(0)
    expect(w.find('[data-wire-preview]').exists()).toBe(false)
  })

  it('rotates a focused part with R', async () => {
    const { w, store } = await render(two)
    await w.find('[data-part-id="l1"]').trigger('keydown', { key: 'r' })
    expect(store.doc.parts.find((p) => p.id === 'l1')!.rotation).toBe(90)
  })

  it('moves a focused part 8 px per arrow press and undoes with Ctrl+Z', async () => {
    const { w, store } = await render(two)
    const part = w.find('[data-part-id="l1"]')
    await part.trigger('keydown', { key: 'ArrowRight' })
    await part.trigger('keydown', { key: 'ArrowDown' })
    expect(store.doc.parts[1]).toMatchObject({ x: 508, y: 208 })
    await part.trigger('keydown', { key: 'z', ctrlKey: true })
    expect(store.doc.parts[1]).toMatchObject({ x: 508, y: 200 })
    await part.trigger('keydown', { key: 'z', ctrlKey: true, shiftKey: true })
    expect(store.doc.parts[1]).toMatchObject({ x: 508, y: 208 })
  })

  it('deletes a focused part with Delete', async () => {
    const { w, store } = await render(two)
    await w.find('[data-part-id="l1"]').trigger('keydown', { key: 'Delete' })
    expect(store.doc.parts.map((p) => p.id)).toEqual(['b1'])
  })

  it('connects two terminals with Enter then Enter, Escape cancels', async () => {
    const { w, store } = await render(two)
    await w.find('[data-terminal="b1:a"]').trigger('keydown', { key: 'Enter' })
    await w.find('[data-terminal="l1:a"]').trigger('keydown', { key: 'Enter' })
    expect(store.doc.wires).toHaveLength(1)
    await w.find('[data-terminal="b1:b"]').trigger('keydown', { key: 'Enter' })
    await w.find('[data-terminal="b1:b"]').trigger('keydown', { key: 'Escape' })
    await w.find('[data-terminal="l1:b"]').trigger('keydown', { key: 'Enter' })
    expect(store.doc.wires).toHaveLength(1)
  })

  it('terminals are focusable and named', async () => {
    const { w } = await render(two)
    const t = w.find('[data-terminal="b1:a"]')
    expect(t.attributes('tabindex')).toBe('0')
    expect(t.attributes('aria-label')).toBe('Terminal + de Pila')
  })

  it('taps a switch to toggle it and a part to select it', async () => {
    const doc: CircuitDoc = { parts: [{ id: 's1', kind: 'switch', x: 300, y: 200, rotation: 0, params: { closed: false } }, two.parts[1]!], wires: [] }
    const { w, store, svg } = await render(doc)
    const sw = w.find('[data-part-id="s1"]')
    await sw.trigger('pointerdown', ptr(300, 200))
    await svg.trigger('pointerup', ptr(300, 200))
    expect(store.doc.parts[0]!.params.closed).toBe(true)
    await w.find('[data-part-id="l1"]').trigger('pointerdown', ptr(500, 200))
    await svg.trigger('pointerup', ptr(500, 200))
    expect(store.selectedId).toBe('l1')
    const card = w.find('[data-component-card]')
    expect(card.exists()).toBe(true)
    expect(card.text()).toContain('Foco')
    expect(w.find('[data-action="rotate"]').exists()).toBe(true)
    expect(w.find('[data-action="delete"]').exists()).toBe(true)
    await svg.trigger('pointerdown', ptr(700, 500))
    await svg.trigger('pointerup', ptr(700, 500))
    expect(store.selectedId).toBeNull()
  })

  it('presses a button only while the pointer is down', async () => {
    const doc: CircuitDoc = { parts: [{ id: 'k1', kind: 'button', x: 300, y: 200, rotation: 0, params: {} }], wires: [] }
    const { w, store, svg } = await render(doc)
    await w.find('[data-part-id="k1"]').trigger('pointerdown', ptr(300, 200))
    expect(store.doc.parts[0]!.params.closed).toBe(true)
    await svg.trigger('pointerup', ptr(300, 200))
    expect(store.doc.parts[0]!.params.closed).toBeFalsy()
  })

  it('moves a dragged part, committing once on drop, and removes it when dropped on the tray', async () => {
    const { w, store, svg } = await render(two)
    await w.find('[data-part-id="l1"]').trigger('pointerdown', ptr(500, 200))
    await svg.trigger('pointermove', ptr(560, 260))
    await svg.trigger('pointerup', ptr(560, 260))
    expect(store.doc.parts[1]).toMatchObject({ x: 560, y: 260 })
    expect(store.undoStack).toHaveLength(1)

    const box = w.find('[data-tray-box]').element as HTMLElement
    box.getBoundingClientRect = () => ({ left: 0, top: 540, right: 1024, bottom: 600, width: 1024, height: 60, x: 0, y: 540, toJSON() {} }) as DOMRect
    await w.find('[data-part-id="l1"]').trigger('pointerdown', ptr(560, 260))
    await svg.trigger('pointermove', ptr(500, 570))
    await svg.trigger('pointerup', ptr(500, 570))
    expect(store.doc.parts.map((p) => p.id)).toEqual(['b1'])
  })

  it('zooms with the wheel, clamped to 0.5-2.0', async () => {
    const { w, svg } = await render(two)
    for (let i = 0; i < 30; i++) await svg.trigger('wheel', { deltaY: -400, clientX: 100, clientY: 100 })
    expect(w.find('[data-canvas-layer]').attributes('transform')).toContain('scale(2)')
    for (let i = 0; i < 60; i++) await svg.trigger('wheel', { deltaY: 400, clientX: 100, clientY: 100 })
    expect(w.find('[data-canvas-layer]').attributes('transform')).toContain('scale(0.5)')
  })

  it('pans by dragging the empty canvas', async () => {
    const { w, svg } = await render(two)
    await svg.trigger('pointerdown', ptr(700, 500))
    await svg.trigger('pointermove', ptr(740, 530))
    await svg.trigger('pointerup', ptr(740, 530))
    expect(w.find('[data-canvas-layer]').attributes('transform')).toContain('translate(40 30)')
  })

  it('shows units notes only when showUnits is set', async () => {
    const a = await render(two, { tray, showUnits: false })
    a.store.selectedId = 'b1'
    await flushPromises()
    expect(a.w.find('[data-component-card]').text()).not.toContain('voltios')
    const b = await render(two, { tray, showUnits: true })
    b.store.selectedId = 'b1'
    await flushPromises()
    expect(b.w.find('[data-component-card]').text()).toContain('voltios')
  })
})
