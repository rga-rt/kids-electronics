import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import type { CircuitDoc, TrayItem } from '~/lib/circuit/doc'
import { PART_DEFS } from '~/lib/circuit/parts'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(motion.reduced) }) }))
vi.mock('~/composables/useSimulation', () => import('./fixtures/sync-simulation'))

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
  beforeEach(() => { motion.reduced = false })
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

  it('a held Space toggles a switch once: auto-repeat keydowns are ignored', async () => {
    const doc: CircuitDoc = { parts: [{ id: 's1', kind: 'switch', x: 300, y: 200, rotation: 0, params: { closed: false } }], wires: [] }
    const { w, store } = await render(doc)
    const sw = w.find('[data-part-id="s1"]')
    await sw.trigger('keydown', { key: ' ' })
    for (let i = 0; i < 5; i++) await sw.trigger('keydown', { key: ' ', repeat: true })
    await sw.trigger('keyup', { key: ' ' })
    expect(store.doc.parts[0]!.params.closed).toBe(true)
    await sw.trigger('keydown', { key: ' ' })
    await sw.trigger('keydown', { key: ' ', repeat: true })
    expect(store.doc.parts[0]!.params.closed).toBe(false)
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

  const switchDoc = (): CircuitDoc => ({ parts: [{ id: 's1', kind: 'switch', x: 300, y: 200, rotation: 0, params: { closed: false } }, { id: 'k1', kind: 'button', x: 600, y: 300, rotation: 0, params: {} }], wires: [] })

  it.each([['s1', 300, 200], ['k1', 600, 300]])('tapping %s selects it, and the floating buttons rotate and delete it', async (id, x, y) => {
    const { w, store, svg } = await render(switchDoc())
    await w.find(`[data-part-id="${id}"]`).trigger('pointerdown', ptr(x, y))
    await svg.trigger('pointerup', ptr(x, y))
    expect(store.selectedId).toBe(id)
    expect(w.find('[data-component-card]').exists()).toBe(true)
    expect(store.doc.parts.find((p) => p.id === 'k1')!.params.closed).toBeFalsy()
    await w.find('[data-action="rotate"]').trigger('click')
    expect(store.doc.parts.find((p) => p.id === id)!.rotation).toBe(90)
    await w.find('[data-action="delete"]').trigger('click')
    expect(store.doc.parts.map((p) => p.id)).not.toContain(id)
  })

  it('Enter selects a focused switch; Space toggles it; Space holds a button', async () => {
    const { w, store } = await render(switchDoc())
    const sw = w.find('[data-part-id="s1"]')
    await sw.trigger('keydown', { key: 'Enter' })
    expect(store.selectedId).toBe('s1')
    await sw.trigger('keydown', { key: ' ' })
    expect(store.doc.parts[0]!.params.closed).toBe(true)
    const k = w.find('[data-part-id="k1"]')
    await k.trigger('keydown', { key: 'Enter' })
    expect(store.selectedId).toBe('k1')
    await k.trigger('keydown', { key: ' ' })
    expect(store.doc.parts[1]!.params.closed).toBe(true)
    await k.trigger('keyup', { key: ' ' })
    expect(store.doc.parts[1]!.params.closed).toBeFalsy()
  })

  it('does not rotate with Ctrl+R', async () => {
    const { w, store } = await render(two)
    await w.find('[data-part-id="l1"]').trigger('keydown', { key: 'r', ctrlKey: true })
    expect(store.doc.parts[1]!.rotation).toBe(0)
  })

  it('docks the card on the side opposite the part', async () => {
    const { w, store } = await render(two)
    store.selectedId = 'b1' // x 200: left half
    await flushPromises()
    expect(w.find('[data-component-card]').classes()).toContain('min-[760px]:right-4')
    store.selectedId = 'l1' // x 500 + pan 0 -> still left half; move it right
    store.doc.parts[1]!.x = 800
    await flushPromises()
    expect(w.find('[data-component-card]').classes()).toContain('min-[760px]:left-4')
  })

  it('a drag starting on a wire pans instead of selecting it', async () => {
    const doc: CircuitDoc = { ...two, wires: [{ id: 'w1', from: 'b1:a', to: 'l1:a' }] }
    const { w, store, svg } = await render(doc)
    await w.find('[data-wire-id="w1"]').trigger('pointerdown', ptr(300, 120))
    await svg.trigger('pointermove', ptr(340, 150))
    await svg.trigger('pointerup', ptr(340, 150))
    expect(store.selectedId).toBeNull()
    expect(w.find('[data-canvas-layer]').attributes('transform')).toContain('translate(40 30)')
  })

  it('selects a wire on tap and deletes it with the delete-wire button', async () => {
    const doc: CircuitDoc = { ...two, wires: [{ id: 'w1', from: 'b1:a', to: 'l1:a' }] }
    const { w, store, svg } = await render(doc)
    await w.find('[data-wire-id="w1"]').trigger('pointerdown', ptr(300, 120))
    await svg.trigger('pointerup', ptr(300, 120))
    expect(store.selectedId).toBe('w1')
    await w.find('[data-action="delete-wire"]').trigger('click')
    expect(store.doc.wires).toHaveLength(0)
    expect(store.selectedId).toBeNull()
  })

  it('does not snap to a terminal 30 px away', async () => {
    const { w, store, svg } = await render(two)
    await w.find('[data-terminal="b1:a"]').trigger('pointerdown', ptr(200, 150))
    await svg.trigger('pointermove', ptr(300, 190))
    await svg.trigger('pointermove', ptr(486, 200)) // l1:a at (456, 200)
    await svg.trigger('pointerup', ptr(486, 200))
    expect(store.doc.wires).toHaveLength(0)
  })

  it('pinch zooms about the midpoint and two-finger drag pans', async () => {
    const a = await render(two)
    await a.svg.trigger('pointerdown', ptr(500, 300, 1))
    await a.svg.trigger('pointerdown', ptr(600, 300, 2))
    await a.svg.trigger('pointermove', ptr(450, 300, 1))
    await a.svg.trigger('pointermove', ptr(650, 300, 2))
    await a.svg.trigger('pointerup', ptr(450, 300, 1))
    await a.svg.trigger('pointerup', ptr(650, 300, 2))
    expect(a.w.find('[data-canvas-layer]').attributes('transform')).toBe('translate(-550 -300) scale(2)')

    const b = await render(two)
    await b.svg.trigger('pointerdown', ptr(500, 300, 1))
    await b.svg.trigger('pointerdown', ptr(600, 300, 2))
    await b.svg.trigger('pointermove', ptr(540, 330, 1))
    await b.svg.trigger('pointermove', ptr(640, 330, 2))
    expect(b.w.find('[data-canvas-layer]').attributes('transform')).toBe('translate(40 30) scale(1)')
    expect(b.store.doc.parts).toHaveLength(2)
  })

  it('a tray drag that ends inside the tray places nothing', async () => {
    const { w, store } = await render(empty)
    const item = w.find('[data-tray-item="lamp"]')
    const bar = w.find('[role="toolbar"]').element as HTMLElement
    bar.getBoundingClientRect = () => ({ left: 0, top: 540, right: 1024, bottom: 600, width: 1024, height: 60, x: 0, y: 540, toJSON() {} }) as DOMRect
    await item.trigger('pointerdown', ptr(40, 570))
    await item.trigger('pointermove', ptr(300, 570))
    await item.trigger('pointerup', ptr(300, 570))
    expect(store.doc.parts).toHaveLength(0)
  })

  it('pointercancel over the tray commits the move but never removes the part', async () => {
    const { w, store, svg } = await render(two)
    ;(w.find('[data-tray-box]').element as HTMLElement).getBoundingClientRect = () =>
      ({ left: 0, top: 540, right: 1024, bottom: 600, width: 1024, height: 60, x: 0, y: 540, toJSON() {} }) as DOMRect
    await w.find('[data-part-id="l1"]').trigger('pointerdown', ptr(500, 200))
    await svg.trigger('pointermove', ptr(500, 570))
    await svg.trigger('pointercancel', ptr(500, 570))
    expect(store.doc.parts).toHaveLength(2)
    expect(store.doc.parts[1]).toMatchObject({ y: 570 })
  })

  it('lift uses scale normally and only an opacity highlight under reduced motion', async () => {
    const lift = async () => {
      const { w, svg } = await render(two)
      await w.find('[data-part-id="l1"]').trigger('pointerdown', ptr(500, 200))
      await svg.trigger('pointermove', ptr(520, 220))
      return w.find('[data-part-id="l1"] > g').classes()
    }
    expect(await lift()).toContain('scale-[1.08]')
    motion.reduced = true
    const reduced = await lift()
    expect(reduced).not.toContain('scale-[1.08]')
    expect(reduced).toContain('opacity-80')
  })

  describe('touch target sizes', () => {
    const proto = () => (window as unknown as { SVGSVGElement: { prototype: Record<string, unknown> } }).SVGSVGElement.prototype
    let orig: unknown
    beforeEach(() => {
      orig = proto().getScreenCTM
      // Phone-like fit scale 0.5: 1 viewBox unit = 0.5 px.
      proto().getScreenCTM = () => ({ a: 0.5, b: 0, c: 0, d: 0.5, e: 0, f: 0, inverse: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }) })
    })
    afterEach(() => { proto().getScreenCTM = orig })

    it('terminal hit circles stay at least 22 px physical', async () => {
      const { w } = await render(two)
      for (const h of w.findAll('[data-terminal]')) expect(Number(h.attributes('r'))).toBeGreaterThanOrEqual(44)
    })

    it('floating buttons stay at least 44 px across and the snap radius grows', async () => {
      const { w, store, svg } = await render(two)
      store.selectedId = 'l1'
      await flushPromises()
      const c = w.find('[data-action="rotate"] circle')
      expect(Number(c.attributes('r')) * 2 * 0.5).toBeGreaterThanOrEqual(44)
      // Client px are viewBox/2 here: l1:a is at canvas (456, 200); 40 canvas units away = within the 44-unit snap radius.
      await w.find('[data-terminal="b1:a"]').trigger('pointerdown', ptr(100, 75))
      await svg.trigger('pointermove', ptr(150, 100))
      await svg.trigger('pointermove', ptr(248, 100)) // canvas (496, 200)
      await svg.trigger('pointerup', ptr(248, 100))
      expect(store.doc.wires).toHaveLength(1)
    })
  })
})

describe('a part with a third pin', () => {
  const original = PART_DEFS.lamp
  beforeEach(() => { PART_DEFS.lamp = { ...original, pins: { ...original.pins, w: { dx: 0, dy: 30 } }, poles: { w: 'plus' } } })
  afterEach(() => { PART_DEFS.lamp = original })

  it('gets a named, focusable terminal for every declared pin, in order', async () => {
    const { w } = await render(two)
    const terms = w.findAll('[data-terminal^="l1:"]')
    expect(terms.map((t) => t.attributes('data-terminal'))).toEqual(['l1:a', 'l1:b', 'l1:w'])
    expect(terms[2]!.attributes('tabindex')).toBe('0')
    expect(terms[2]!.attributes('aria-label')).toBe('Terminal + de Foco')
  })

  it('snaps a dragged wire to it and draws the wire', async () => {
    const { w, store, svg } = await render(two)
    await w.find('[data-terminal="b1:a"]').trigger('pointerdown', ptr(200, 150))
    await svg.trigger('pointermove', ptr(400, 300))
    await svg.trigger('pointermove', ptr(500, 240)) // l1:w is at (500, 230)
    await svg.trigger('pointerup', ptr(500, 240))
    expect(store.doc.wires[0]).toMatchObject({ from: 'b1:a', to: 'l1:w' })
    await flushPromises()
    expect(w.find(`[data-wire-id="${store.doc.wires[0]!.id}"] path`).attributes('d')).toMatch(/ 500 230$/)
  })
})

describe('the knob', () => {
  const doc: CircuitDoc = { parts: [{ id: 'k1', kind: 'knob', x: 500, y: 200, rotation: 0, params: { ohms: 1000 } }], wires: [] }
  it('renders with its three named terminals and switches between 1 kΩ and 50 Ω', async () => {
    const { w, store } = await render(doc)
    expect(w.findAll('[data-terminal^="k1:"]').map((t) => t.attributes('aria-label'))).toEqual(['Terminal A de Perilla', 'Terminal central de Perilla', 'Terminal B de Perilla'])
    store.selectedId = 'k1'
    await flushPromises()
    expect(w.find('[data-action="value"]').text()).toContain('1 kΩ')
    await w.find('[data-action="value"]').trigger('click')
    await flushPromises()
    expect(store.doc.parts[0]!.params).toEqual({ ohms: 50 })
    expect(w.find('[data-action="value"]').text()).toContain('50 Ω')
  })
})

describe('the buzzer and the motor', () => {
  const doc: CircuitDoc = {
    parts: [
      { id: 'z1', kind: 'buzzer', x: 300, y: 200, rotation: 0, params: {} },
      { id: 'm1', kind: 'motor', x: 600, y: 200, rotation: 0, params: {} },
    ],
    wires: [],
  }
  it('render with named terminals, the motor ones by pole, and no value button', async () => {
    const { w, store } = await render(doc)
    const labels = (id: string) => w.findAll(`[data-terminal^="${id}:"]`).map((t) => t.attributes('aria-label'))
    expect(labels('z1')).toEqual(['Terminal A de Zumbador', 'Terminal B de Zumbador'])
    expect(labels('m1')).toEqual(['Terminal + de Motor', 'Terminal − de Motor'])
    for (const id of ['z1', 'm1']) {
      store.selectedId = id
      await flushPromises()
      expect(w.find('[data-action="value"]').exists()).toBe(false)
    }
  })
})

describe('the transistor', () => {
  it('renders with its collector, base and emitter terminals named', async () => {
    const { w } = await render({ parts: [{ id: 't1', kind: 'transistor', x: 400, y: 200, rotation: 0, params: {} }], wires: [] })
    expect(w.findAll('[data-terminal^="t1:"]').map((t) => t.attributes('aria-label'))).toEqual([
      'Terminal colector de Transistor',
      'Terminal base de Transistor',
      'Terminal emisor de Transistor',
    ])
  })
})

describe('value button', () => {
  const doc: CircuitDoc = {
    parts: [
      { id: 'b1', kind: 'battery', x: 200, y: 200, rotation: 0, params: { voltage: 3 } },
      { id: 'r1', kind: 'resistor', x: 500, y: 200, rotation: 0, params: { ohms: 330 } },
      { id: 'l1', kind: 'lamp', x: 700, y: 400, rotation: 0, params: {} },
    ],
    wires: [],
  }
  it('shows on a selected battery or resistor, with the current value, and not on a lamp', async () => {
    const { w, store } = await render(doc)
    store.selectedId = 'b1'
    await flushPromises()
    expect(w.find('[data-action="value"]').text()).toContain('3 V')
    expect(w.find('[data-action="value"]').attributes('aria-label')).toBeTruthy()
    store.selectedId = 'r1'
    await flushPromises()
    expect(w.find('[data-action="value"]').text()).toContain('330 Ω')
    store.selectedId = 'l1'
    await flushPromises()
    expect(w.find('[data-action="value"]').exists()).toBe(false)
  })
  it('tapping cycles the battery with one undo entry each', async () => {
    const { w, store } = await render(doc)
    store.selectedId = 'b1'
    await flushPromises()
    const v = () => store.doc.parts[0]!.params.voltage
    const n0 = store.undoStack.length
    await w.find('[data-action="value"]').trigger('click')
    expect(v()).toBe(9)
    await w.find('[data-action="value"]').trigger('click')
    expect(v()).toBe(1.5)
    expect(store.undoStack.length).toBe(n0 + 2)
    store.undo()
    expect(v()).toBe(9)
  })
  it('tapping cycles the resistor 330 Ω, 1 kΩ, 10 kΩ', async () => {
    const { w, store } = await render(doc)
    store.selectedId = 'r1'
    await flushPromises()
    await w.find('[data-action="value"]').trigger('click')
    expect(store.doc.parts[1]!.params.ohms).toBe(1000)
    await flushPromises()
    expect(w.find('[data-action="value"]').text()).toContain('1 kΩ')
    await w.find('[data-action="value"]').trigger('click')
    expect(store.doc.parts[1]!.params.ohms).toBe(10000)
    await flushPromises()
    expect(w.find('[data-action="value"]').text()).toContain('10 kΩ')
    await w.find('[data-action="value"]').trigger('click')
    expect(store.doc.parts[1]!.params.ohms).toBe(330)
  })
  it('V cycles the focused battery, but not with Ctrl/Cmd/Alt', async () => {
    const { w, store } = await render(doc)
    const part = w.find('[data-part-id="b1"]')
    await part.trigger('keydown', { key: 'v', ctrlKey: true })
    await part.trigger('keydown', { key: 'v', metaKey: true })
    await part.trigger('keydown', { key: 'v', altKey: true })
    expect(store.doc.parts[0]!.params.voltage).toBe(3)
    await part.trigger('keydown', { key: 'v' })
    expect(store.doc.parts[0]!.params.voltage).toBe(9)
    await w.find('[data-part-id="l1"]').trigger('keydown', { key: 'v' })
    expect(store.undoStack.length).toBe(1)
  })
  it('visible circles are smaller than the hit circles, hit stays >= 44 px across', async () => {
    const proto = (window as unknown as { SVGSVGElement: { prototype: Record<string, unknown> } }).SVGSVGElement.prototype
    const orig = proto.getScreenCTM
    proto.getScreenCTM = () => ({ a: 0.5, b: 0, c: 0, d: 0.5, e: 0, f: 0, inverse: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }) })
    try {
      const { w, store } = await render(doc)
      store.selectedId = 'b1'
      await flushPromises()
      for (const a of ['rotate', 'delete', 'value']) {
        const hit = Number(w.find(`[data-action="${a}"] [data-hit]`).attributes('data-hit-r'))
        const vis = Number(w.find(`[data-action="${a}"] [data-visible]`).attributes('data-visible-r'))
        expect(hit * 2 * 0.5).toBeGreaterThanOrEqual(44)
        expect(vis * 2 * 0.5).toBeLessThanOrEqual(34)
        expect(vis).toBeLessThan(hit)
      }
    } finally { proto.getScreenCTM = orig }
  })
})
