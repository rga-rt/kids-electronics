import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import Tray from '~/components/workbench/Tray.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import type { CircuitDoc } from '~/lib/circuit/doc'

const sound = vi.hoisted(() => ({ play: vi.fn() }))
vi.mock('~/lib/sound', () => ({ playSound: sound.play }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
vi.mock('~/composables/useSimulation', () => import('./fixtures/sync-simulation'))

// As in workbench-interact: happy-dom has no getScreenCTM, so client coords are canvas coords.
const SX = 500
const SY = 200
const ptr = (x: number, y: number, id = 1) => ({ clientX: x, clientY: y, pointerId: id, button: 0, isPrimary: true })

const lone = (params: Record<string, unknown> = {}, rotation: 0 | 90 = 0): CircuitDoc => ({
  parts: [{ id: 's1', kind: 'ldr', x: SX, y: SY, rotation, params }],
  wires: [],
})
// 9 V → 330 Ω → light sensor → red LED.
const eye: CircuitDoc = {
  parts: [
    { id: 'bat', kind: 'battery', x: 150, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'res', kind: 'resistor', x: 300, y: 80, rotation: 0, params: { ohms: 330 } },
    { id: 's1', kind: 'ldr', x: SX, y: SY, rotation: 0, params: {} },
    { id: 'led', kind: 'led', x: 800, y: 300, rotation: 0, params: { color: 'red' } },
  ],
  wires: [
    { id: 'w1', from: 'bat:a', to: 'res:a' },
    { id: 'w2', from: 'res:b', to: 's1:a' },
    { id: 'w3', from: 's1:b', to: 'led:a' },
    { id: 'w4', from: 'led:b', to: 'bat:b' },
  ],
}

async function render(doc: CircuitDoc, props: Record<string, unknown> = {}) {
  const store = useWorkbenchStore()
  store.loadDoc(doc)
  const w = await mountSuspended(Workbench, { props })
  await flushPromises()
  const svg = w.find('[data-workbench]')
  const sensor = () => w.find('[data-part-id="s1"]')
  const track = () => w.find('[data-part-id="s1"] [data-light-track]')
  const part = () => store.doc.parts.find((p) => p.id === 's1')!
  return { w, store, svg, sensor, track, part }
}

enableAutoUnmount(afterEach)
beforeEach(() => { sound.play.mockClear() })

describe('the light sensor on the bench', () => {
  it('has its two named terminals, no value button, and full light by default', async () => {
    const { w, store, sensor } = await render(lone())
    expect(sensor().attributes('aria-label')).toBe('Sensor de luz')
    expect(sensor().attributes('data-light')).toBe('1')
    expect(sensor().attributes('data-position')).toBeUndefined()
    expect(w.findAll('[data-terminal^="s1:"]').map((t) => t.attributes('aria-label'))).toEqual(['Terminal A de Sensor de luz', 'Terminal B de Sensor de luz'])
    store.selectedId = 's1'
    await flushPromises()
    expect(w.find('[data-action="value"]').exists()).toBe(false)
  })

  it('shows in the tray with its name and a yellow border', async () => {
    const w = await mountSuspended(Tray, { props: { items: [{ kind: 'ldr' }] } })
    const item = w.find('[data-tray-item="ldr"]')
    expect(item.attributes('aria-label')).toBe('Sensor de luz')
    expect(item.classes()).toContain('border-yellow')
    expect(item.find('svg').element.children.length).toBeGreaterThan(0)
  })

  it('lights the LED in the light and not in the dark', async () => {
    const { w, store } = await render(eye)
    const lit = () => Number(w.find('[data-part-id="led"]').attributes('data-lit'))
    expect(lit()).toBeGreaterThan(0.2)
    store.setPosition('s1', 0)
    store.commitPosition('s1')
    await flushPromises()
    expect(lit()).toBe(0)
  })
})

describe('setPosition on a light sensor', () => {
  it('sets the light, with one undo entry per slide', async () => {
    const { store, part } = await render(lone())
    store.setPosition('s1', 0.6)
    store.setPosition('s1', 0.2)
    expect(store.undoStack).toHaveLength(0)
    store.commitPosition('s1')
    expect(part().params).toEqual({ light: 0.2 })
    expect(store.undoStack).toHaveLength(1)
    store.undo()
    expect(part().params).toEqual({})
  })

  it('records nothing for the value it already has, NaN, or a part without a slider', async () => {
    const { store, part } = await render(eye)
    store.setPosition('s1', 1)
    store.setPosition('s1', Number.NaN)
    store.setPosition('res', 0.2)
    store.commitPosition('s1')
    store.commitPosition('res')
    expect(part().params).toEqual({})
    expect(store.doc.parts[1]!.params).toEqual({ ohms: 330 })
    expect(store.undoStack).toHaveLength(0)
  })
})

describe('the track under the sensor', () => {
  it('a drag along it changes the light without moving the part, as one history entry', async () => {
    const { store, svg, track, sensor, part } = await render(lone())
    await track().trigger('pointerdown', ptr(SX + 22, SY + 30))
    await svg.trigger('pointermove', ptr(SX, SY + 30))
    await flushPromises()
    expect(sensor().attributes('data-light')).toBe('0.5')
    expect(store.undoStack).toHaveLength(0) // live until the finger lifts
    await svg.trigger('pointermove', ptr(SX - 80, SY + 90))
    await svg.trigger('pointerup', ptr(SX - 80, SY + 90))
    expect(part().params.light).toBe(0)
    expect(part()).toMatchObject({ x: SX, y: SY })
    expect(store.undoStack).toHaveLength(1)
  })

  it('follows a rotated part', async () => {
    const { svg, track, part } = await render(lone({}, 90))
    // At 90° the track runs down the screen, left of the centre.
    await track().trigger('pointerdown', ptr(SX - 30, SY + 22))
    await svg.trigger('pointermove', ptr(SX - 30, SY - 11))
    await svg.trigger('pointerup', ptr(SX - 30, SY - 11))
    expect(part().params.light).toBe(0.25)
  })

  it('a tap on it selects the sensor and changes nothing', async () => {
    const { store, svg, track, part } = await render(lone())
    await track().trigger('pointerdown', ptr(SX, SY + 30))
    await svg.trigger('pointerup', ptr(SX, SY + 30))
    expect(store.selectedId).toBe('s1')
    expect(part().params).toEqual({})
    expect(store.undoStack).toHaveLength(0)
  })

  it('the rest of the body still moves the part', async () => {
    const { w, svg, part } = await render(lone())
    await w.find('[data-part-id="s1"] [data-light-grab]').trigger('pointerdown', ptr(SX, SY - 30))
    await svg.trigger('pointermove', ptr(SX + 60, SY + 30))
    await svg.trigger('pointerup', ptr(SX + 60, SY + 30))
    expect(part()).toMatchObject({ x: SX + 60, y: SY + 60 })
    expect(part().params).toEqual({})
  })

  it('both the track and the body above it are 44 px tall at the phone scale', async () => {
    const proto = (window as unknown as { SVGSVGElement: { prototype: Record<string, unknown> } }).SVGSVGElement.prototype
    const orig = proto.getScreenCTM
    proto.getScreenCTM = () => ({ a: 0.65, b: 0, c: 0, d: 0.65, e: 0, f: 0, inverse: () => ({ a: 1 / 0.65, b: 0, c: 0, d: 1 / 0.65, e: 0, f: 0 }) })
    try {
      const { w, track } = await render(lone())
      const height = (el: ReturnType<typeof track>) => Number(el.attributes('height')) * 0.65
      expect(height(track())).toBeGreaterThanOrEqual(44)
      expect(height(w.find('[data-part-id="s1"] [data-light-grab]'))).toBeGreaterThanOrEqual(43.9)
    } finally {
      proto.getScreenCTM = orig
    }
  })
})

describe('the light slider', () => {
  const slider = '[data-part-slider]'
  async function selected(doc = lone()) {
    const r = await render(doc)
    r.store.selectedId = 's1'
    await flushPromises()
    const s = () => r.w.find(slider)
    const at = (f: number) => {
      const el = r.w.find('[data-slider-track]')
      return ptr(Number(el.attributes('x1')) + f * (Number(el.attributes('x2')) - Number(el.attributes('x1'))), Number(el.attributes('y1')))
    }
    return { ...r, s, at }
  }

  it('is a slider labelled for light, with a moon and a sun at its ends', async () => {
    const { w, s } = await selected()
    expect(s().attributes('role')).toBe('slider')
    expect(s().attributes('tabindex')).toBe('0')
    expect(s().attributes('aria-label')).toBe('Luz sobre el sensor')
    expect(s().attributes('aria-valuenow')).toBe('100')
    expect(w.find('[data-knob-slider]').exists()).toBe(false)
    expect(s().find('[data-icon="moon"]').exists()).toBe(true)
    expect(s().find('[data-icon="sun"]').exists()).toBe(true)
    expect(s().find('[data-knob-track]').exists()).toBe(false)
  })

  it('slides the light with one history entry', async () => {
    const { store, s, at, part } = await selected()
    await s().trigger('pointerdown', at(0.8))
    await s().trigger('pointermove', at(0.25))
    await s().trigger('pointerup', at(0.25))
    expect(part().params.light).toBe(0.25)
    expect(store.undoStack).toHaveLength(1)
    expect(part()).toMatchObject({ x: SX, y: SY })
  })

  it('takes the slider keys', async () => {
    const { s, part } = await selected()
    const press = async (key: string) => { await s().trigger('keydown', { key }); await s().trigger('keyup', { key }) }
    await press('ArrowDown')
    expect(part().params.light).toBe(0.95)
    await press('Home')
    expect(part().params.light).toBe(0)
    await press('End')
    expect(part().params.light).toBe(1)
  })
})

describe('keys on a focused light sensor', () => {
  it('← and → change the light by 0.05, one history entry per press, with a tick', async () => {
    const { store, sensor, part } = await render(lone())
    await sensor().trigger('keydown', { key: 'ArrowLeft' })
    await sensor().trigger('keyup', { key: 'ArrowLeft' })
    expect(part().params.light).toBe(0.95)
    await sensor().trigger('keydown', { key: 'ArrowLeft' })
    await sensor().trigger('keyup', { key: 'ArrowLeft' })
    await sensor().trigger('keydown', { key: 'ArrowRight' })
    await sensor().trigger('keyup', { key: 'ArrowRight' })
    expect(part().params.light).toBe(0.95)
    expect(store.undoStack).toHaveLength(3)
    expect(part()).toMatchObject({ x: SX, y: SY })
    expect(sound.play.mock.calls.filter(([name]) => name === 'tick')).toHaveLength(3)
  })

  it('↑ / ↓ and Shift+← / → move it', async () => {
    const { sensor, part } = await render(lone())
    await sensor().trigger('keydown', { key: 'ArrowUp' })
    await sensor().trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    expect(part()).toMatchObject({ x: SX + 8, y: SY - 8 })
    expect(part().params).toEqual({})
  })
})
