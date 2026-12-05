import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { solve } from '~/engine/solve'
import { knobPosition } from '~/engine/parts/potentiometer'
import { observeKnobs, turned, UNTURNED } from '~/lib/controlTest'
import type { CircuitDoc } from '~/lib/circuit/doc'
import type { Netlist, SolveResult } from '~/engine/types'

const sound = vi.hoisted(() => ({ play: vi.fn() }))
vi.mock('~/lib/sound', () => ({ playSound: sound.play }))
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

// As in workbench-interact: happy-dom has no getScreenCTM, so client coords are canvas coords.
const KX = 500
const KY = 200
const ptr = (x: number, y: number, id = 1) => ({ clientX: x, clientY: y, pointerId: id, button: 0, isPrimary: true })
/** A pointer at `deg` on the dial (0 = up, clockwise), `r` units from the knob's centre. */
const at = (deg: number, r = 18, id = 1) => ptr(KX + r * Math.sin((deg * Math.PI) / 180), KY - r * Math.cos((deg * Math.PI) / 180), id)

const lone = (params: Record<string, unknown> = { ohms: 1000, position: 0.5 }, rotation: 0 | 90 = 0): CircuitDoc => ({
  parts: [{ id: 'k1', kind: 'knob', x: KX, y: KY, rotation, params }],
  wires: [],
})
// 9 V → 330 Ω → knob (a, w as a variable resistor) → red LED.
const dimmer: CircuitDoc = {
  parts: [
    { id: 'bat', kind: 'battery', x: 150, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'res', kind: 'resistor', x: 300, y: 80, rotation: 0, params: { ohms: 330 } },
    { id: 'k1', kind: 'knob', x: KX, y: KY, rotation: 0, params: { ohms: 1000, position: 0.5 } },
    { id: 'led', kind: 'led', x: 800, y: 300, rotation: 0, params: { color: 'red' } },
  ],
  wires: [
    { id: 'w1', from: 'bat:a', to: 'res:a' },
    { id: 'w2', from: 'res:b', to: 'k1:a' },
    { id: 'w3', from: 'k1:w', to: 'led:a' },
    { id: 'w4', from: 'led:b', to: 'bat:b' },
  ],
}

async function render(doc: CircuitDoc, props: Record<string, unknown> = {}) {
  const store = useWorkbenchStore()
  store.loadDoc(doc)
  const w = await mountSuspended(Workbench, { props })
  await flushPromises()
  const svg = w.find('[data-workbench]')
  const knob = () => w.find('[data-part-id="k1"]')
  const cap = () => w.find('[data-part-id="k1"] [data-knob-cap]')
  const part = () => store.doc.parts.find((p) => p.id === 'k1')!
  /** Press the cap at the first angle, move through the others, one flush per move. */
  async function turn(angles: number[], release: 'pointerup' | 'pointercancel' | null = 'pointerup') {
    await cap().trigger('pointerdown', at(angles[0]!))
    for (const a of angles.slice(1)) {
      await svg.trigger('pointermove', at(a))
      await flushPromises()
    }
    if (release) await svg.trigger(release, at(angles.at(-1)!))
    await flushPromises()
  }
  return { w, store, svg, knob, cap, part, turn }
}
const range = (from: number, to: number, step = 20) => {
  const out = [from]
  for (let a = from; Math.abs(to - a) > step;) { a += Math.sign(to - a) * step; out.push(a) }
  out.push(to)
  return out
}

// Each test gets one bench: a left-over one would keep hearing the shared store.
enableAutoUnmount(afterEach)
beforeEach(() => { sound.play.mockClear() })

describe('turning the cap', () => {
  it('Review Focus 1: a drag from -135° past the end to +200° ends at 1, never moves the part, one history entry', async () => {
    const { w, store, knob, part, turn } = await render(lone())
    await turn(range(-135, 200))
    expect(knob().attributes('data-position')).toBe('1')
    expect(part()).toMatchObject({ x: KX, y: KY })
    expect(store.undoStack).toHaveLength(1)
    expect(w.html()).not.toContain('NaN')
    store.undo()
    expect(part().params.position).toBe(0.5)
  })

  it('stops at the low end too, and comes back with the finger', async () => {
    const { knob, turn } = await render(lone())
    await turn(range(135, -200))
    expect(knob().attributes('data-position')).toBe('0')
    await turn([...range(0, 200), ...range(180, 0).slice(1)])
    expect(knob().attributes('data-position')).toBe('0.5')
  })

  it('maps the finger angle -135°…+135° to 0…1', async () => {
    const { knob, turn } = await render(lone({ ohms: 1000 }))
    expect(knob().attributes('data-position')).toBe('0.5')
    await turn([0, -30, -67.5])
    expect(knob().attributes('data-position')).toBe('0.25')
    await turn([0, 30, 67.5])
    expect(knob().attributes('data-position')).toBe('0.75')
  })

  it('follows a rotated part: its dial turns with it', async () => {
    const { knob, turn } = await render(lone({ ohms: 1000, position: 0 }, 90))
    await turn([30, 60, 90])
    expect(knob().attributes('data-position')).toBe('0.5')
  })

  it('a zero-length drag changes nothing, records nothing, shows no NaN and selects the knob', async () => {
    const { w, store, cap, svg, part } = await render(lone({ ohms: 1000 }))
    await cap().trigger('pointerdown', ptr(KX, KY))
    await svg.trigger('pointermove', ptr(KX, KY))
    await svg.trigger('pointerup', ptr(KX, KY))
    expect(part().params).toEqual({ ohms: 1000 })
    expect(store.undoStack).toHaveLength(0)
    expect(store.selectedId).toBe('k1')
    expect(w.html()).not.toContain('NaN')
  })

  it('a drag through the dead centre never produces NaN', async () => {
    const { w, svg, cap, part } = await render(lone())
    await cap().trigger('pointerdown', ptr(KX, KY))
    await svg.trigger('pointermove', ptr(KX + 12, KY))
    await svg.trigger('pointermove', ptr(KX, KY))
    await svg.trigger('pointerup', ptr(KX, KY))
    expect(Number.isFinite(part().params.position)).toBe(true)
    expect(w.html()).not.toContain('NaN')
  })

  it('pushing against an end records no history', async () => {
    const { store, turn } = await render(lone({ ohms: 1000, position: 1 }))
    await turn([140, 160, 175])
    expect(store.undoStack).toHaveLength(0)
  })

  it('never drags the part, even onto the tray', async () => {
    const { w, store, svg, cap, part } = await render(lone(), { tray: [{ kind: 'lamp' }] })
    ;(w.find('[data-tray-box]').element as HTMLElement).getBoundingClientRect = () =>
      ({ left: 0, top: 540, right: 1024, bottom: 600, width: 1024, height: 60, x: 0, y: 540, toJSON() {} }) as DOMRect
    await cap().trigger('pointerdown', at(0))
    await svg.trigger('pointermove', ptr(560, 570))
    expect(w.find('[data-part-id="k1"] > g').classes()).not.toContain('scale-[1.08]')
    await svg.trigger('pointerup', ptr(560, 570))
    expect(store.doc.parts).toHaveLength(1)
    expect(part()).toMatchObject({ x: KX, y: KY })
  })

  it('the rest of the body still moves the part', async () => {
    const { svg, knob, part } = await render(lone())
    await knob().trigger('pointerdown', ptr(KX - 30, KY - 30))
    await svg.trigger('pointermove', ptr(KX + 30, KY + 30))
    await svg.trigger('pointerup', ptr(KX + 30, KY + 30))
    expect(part()).toMatchObject({ x: KX + 60, y: KY + 60 })
    expect(part().params.position).toBe(0.5)
  })

  it('pointercancel and a second finger both keep the turn as one history entry', async () => {
    const a = await render(lone())
    await a.turn([0, 30, 67.5], 'pointercancel')
    expect(a.store.undoStack).toHaveLength(1)

    const b = await render(lone())
    await b.turn([0, 30, 67.5], null)
    await b.svg.trigger('pointerdown', ptr(800, 400, 2))
    await b.svg.trigger('pointermove', at(-90))
    await b.svg.trigger('pointerup', at(-90))
    await b.svg.trigger('pointerup', ptr(800, 400, 2))
    expect(b.part().params.position).toBe(0.75)
    expect(b.store.undoStack).toHaveLength(1)
    expect(b.store.dragStart).toBeNull()
  })

  it('solves while turning: the LED changes before the finger lifts', async () => {
    const { w, svg, cap } = await render(dimmer)
    const lit = () => Number(w.find('[data-part-id="led"]').attributes('data-lit'))
    const start = lit()
    await cap().trigger('pointerdown', at(0))
    await svg.trigger('pointermove', at(-60))
    await svg.trigger('pointermove', at(-135))
    await flushPromises()
    expect(lit()).toBeGreaterThan(start)
    await svg.trigger('pointermove', at(-30))
    await svg.trigger('pointermove', at(60))
    await svg.trigger('pointermove', at(135))
    await flushPromises()
    expect(lit()).toBeLessThan(start)
    await svg.trigger('pointerup', at(135))
  })

  it('a continuous sweep 0.5 → 0.1 → 0.6 yields the intermediate netlists and results the player observes', async () => {
    const { w, turn } = await render(dimmer)
    const deg = (p: number) => -135 + 270 * p
    await turn([...range(deg(0.5), deg(0.1), 18), ...range(deg(0.1), deg(0.6), 18).slice(1)])
    const results = w.emitted('result') as [SolveResult | null, Netlist | null][]
    const positions = results.map(([, net]) => knobPosition(net!.parts.find((p) => p.id === 'k1')!))
    expect(Math.min(...positions)).toBeCloseTo(0.1, 2)
    expect(positions.at(-1)).toBeCloseTo(0.6, 2)
    expect(new Set(positions).size).toBeGreaterThan(5)
    const seen = results.reduce((s, [r, net]) => observeKnobs(s, true, net!, r, 'led', 1), UNTURNED)
    expect(turned(seen)).toBe(true)
  })
})

describe('the knob slider', () => {
  const slider = '[data-knob-slider]'
  async function selected(doc = lone()) {
    const r = await render(doc)
    r.store.selectedId = 'k1'
    await flushPromises()
    const s = () => r.w.find(slider)
    /** The pointer position over the slider's track at fraction `f`. */
    const track = (f: number) => {
      const el = r.w.find('[data-knob-track]')
      return ptr(Number(el.attributes('x1')) + f * (Number(el.attributes('x2')) - Number(el.attributes('x1'))), Number(el.attributes('y1')))
    }
    return { ...r, s, track }
  }

  it('shows only for a selected knob, as a named slider', async () => {
    const { w, s, store } = await selected(dimmer)
    expect(s().attributes('role')).toBe('slider')
    expect(s().attributes('tabindex')).toBe('0')
    expect(s().attributes('aria-label')).toBe('Posición de la perilla')
    expect(s().attributes('aria-valuenow')).toBe('50')
    store.selectedId = 'led'
    await flushPromises()
    expect(w.find(slider).exists()).toBe(false)
  })

  it('sets 0.25 with one history entry, without moving the part or deselecting', async () => {
    const { store, s, track, knob, part } = await selected()
    await s().trigger('pointerdown', track(0.8))
    await s().trigger('pointermove', track(0.25))
    await flushPromises()
    expect(knob().attributes('data-position')).toBe('0.25')
    expect(store.undoStack).toHaveLength(0) // live until the finger lifts
    await s().trigger('pointerup', track(0.25))
    expect(store.undoStack).toHaveLength(1)
    expect(part()).toMatchObject({ x: KX, y: KY })
    expect(store.selectedId).toBe('k1')
    store.undo()
    expect(part().params.position).toBe(0.5)
  })

  it('clamps past its ends, and a cancelled or interrupted slide is still recorded', async () => {
    const a = await selected()
    await a.s().trigger('pointerdown', a.track(0.5))
    await a.s().trigger('pointermove', a.track(1.7))
    await a.s().trigger('pointercancel', a.track(1.7))
    expect(a.part().params.position).toBe(1)
    expect(a.store.undoStack).toHaveLength(1)

    await a.s().trigger('pointerdown', a.track(0))
    a.store.selectedId = null // the slider goes away mid-slide
    await flushPromises()
    expect(a.store.undoStack).toHaveLength(2)
    expect(a.store.dragStart).toBeNull()
  })

  it('applies each arrow press once, and Home / End go to the ends', async () => {
    const { store, s, part } = await selected()
    await s().trigger('keydown', { key: 'ArrowRight' })
    await s().trigger('keyup', { key: 'ArrowRight' })
    expect(part().params.position).toBe(0.55)
    await s().trigger('keydown', { key: 'ArrowDown' })
    await s().trigger('keyup', { key: 'ArrowDown' })
    expect(part().params.position).toBe(0.5)
    expect(part()).toMatchObject({ x: KX, y: KY })
    expect(store.undoStack).toHaveLength(2)
    await s().trigger('keydown', { key: 'End' })
    await s().trigger('keyup', { key: 'End' })
    expect(part().params.position).toBe(1)
    await s().trigger('keydown', { key: 'Home' })
    await s().trigger('keyup', { key: 'Home' })
    expect(part().params.position).toBe(0)
  })
})

describe('keys on a focused knob', () => {
  it('← and → turn it by 0.05, one history entry per press', async () => {
    const { store, knob, part } = await render(lone())
    await knob().trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(knob().attributes('data-position')).toBe('0.55')
    await knob().trigger('keyup', { key: 'ArrowRight' })
    expect(store.undoStack).toHaveLength(1)
    await knob().trigger('keydown', { key: 'ArrowLeft' })
    await knob().trigger('keyup', { key: 'ArrowLeft' })
    expect(part().params.position).toBe(0.5)
    expect(store.undoStack).toHaveLength(2)
    expect(part()).toMatchObject({ x: KX, y: KY })
  })

  it('a held arrow is one press: one entry, back to where it started on undo', async () => {
    const { store, knob, part } = await render(lone())
    await knob().trigger('keydown', { key: 'ArrowRight' })
    for (let i = 0; i < 3; i++) await knob().trigger('keydown', { key: 'ArrowRight', repeat: true })
    await knob().trigger('keyup', { key: 'ArrowRight' })
    expect(part().params.position).toBe(0.7)
    expect(store.undoStack).toHaveLength(1)
    store.undo()
    expect(part().params.position).toBe(0.5)
  })

  it('losing focus mid-press records the turn', async () => {
    const { store, knob } = await render(lone())
    await knob().trigger('keydown', { key: 'ArrowRight' })
    await knob().trigger('focusout')
    expect(store.undoStack).toHaveLength(1)
    expect(store.dragStart).toBeNull()
  })

  it('↑ / ↓ still move it and Shift+← / → move it sideways', async () => {
    const { knob, part } = await render(lone())
    await knob().trigger('keydown', { key: 'ArrowUp' })
    await knob().trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    expect(part()).toMatchObject({ x: KX + 8, y: KY - 8 })
    await knob().trigger('keydown', { key: 'ArrowDown' })
    await knob().trigger('keydown', { key: 'ArrowLeft', shiftKey: true })
    expect(part()).toMatchObject({ x: KX, y: KY })
    expect(part().params.position).toBe(0.5)
  })
})

describe('the value button', () => {
  it('toggles 1 kΩ ↔ 50 Ω, reads as a resistance and keeps the position', async () => {
    const { w, store, part } = await render(lone({ ohms: 1000, position: 0.2 }))
    store.selectedId = 'k1'
    await flushPromises()
    const value = () => w.find('[data-action="value"]')
    expect(value().text()).toBe('1 kΩ')
    expect(value().attributes('aria-label')).toBe('Cambiar resistencia: ahora 1 kΩ')
    await value().trigger('click')
    expect(part().params).toEqual({ ohms: 50, position: 0.2 })
    expect(value().text()).toBe('50 Ω')
    expect(value().attributes('aria-label')).toBe('Cambiar resistencia: ahora 50 Ω')
    await value().trigger('click')
    expect(part().params.ohms).toBe(1000)
  })
})

describe('the tick sound', () => {
  const ticks = () => sound.play.mock.calls.filter(([name]) => name === 'tick')

  it('ticks only when the position crosses a 0.05 step', async () => {
    const { store } = await render(lone({ ohms: 1000, position: 0.51 }))
    store.setPosition('k1', 0.54)
    expect(ticks()).toHaveLength(0)
    store.setPosition('k1', 0.56)
    expect(ticks()).toEqual([['tick', false]])
    store.commitPosition('k1')
    expect(ticks()).toHaveLength(1)
    store.setPosition('k1', 0.4)
    store.commitPosition('k1')
    expect(ticks()).toHaveLength(2)
  })

  it('respects mute', async () => {
    const { knob } = await render(lone(), { muted: true })
    await knob().trigger('keydown', { key: 'ArrowRight' })
    expect(ticks()).toEqual([['tick', true]])
  })
})

describe('touch targets', () => {
  const proto = () => (window as unknown as { SVGSVGElement: { prototype: Record<string, unknown> } }).SVGSVGElement.prototype
  let orig: unknown
  beforeEach(() => { orig = proto().getScreenCTM })
  afterEach(() => { proto().getScreenCTM = orig })
  const scaled = (a: number) => { proto().getScreenCTM = () => ({ a, b: 0, c: 0, d: a, e: 0, f: 0, inverse: () => ({ a: 1 / a, b: 0, c: 0, d: 1 / a, e: 0, f: 0 }) }) }

  it('the cap is at least 22 units, and 44 px across at the phone scale', async () => {
    scaled(2)
    const big = await render(lone())
    expect(Number(big.cap().attributes('r'))).toBe(22)
    scaled(0.65)
    const phone = await render(lone())
    expect(Number(phone.cap().attributes('r')) * 2 * 0.65).toBeGreaterThanOrEqual(44)
  })

  it('at the phone base scale (0.65) the cap is at least 44 CSS px across', async () => {
    scaled(0.65)
    const { cap } = await render(lone())
    expect(Number(cap().attributes('r')) * 2 * 0.65).toBeGreaterThanOrEqual(44)
    expect(Number(cap().attributes('r'))).toBeLessThanOrEqual(34)
  })

  it('zoomed out (0.35) the cap stops at 34 units, and a drag on the body outside it moves the knob without turning it', async () => {
    scaled(0.35)
    const { w, store, svg, cap, part } = await render(lone())
    const r = Number(cap().attributes('r'))
    expect(r).toBe(34)
    const grab = w.find('[data-part-id="k1"] [data-knob-grab]')
    const half = Number(grab.attributes('width')) / 2
    expect(half).toBe(50)
    expect(Number(grab.attributes('x'))).toBe(-half)
    // 45 units above the centre: outside the cap, inside the grab area. Client px are canvas units × 0.35.
    const px = (x: number, y: number) => ptr(x * 0.35, y * 0.35)
    await grab.trigger('pointerdown', px(KX, KY - 45))
    await svg.trigger('pointermove', px(KX + 100, KY + 55))
    await svg.trigger('pointerup', px(KX + 100, KY + 55))
    expect(part().x).toBeCloseTo(KX + 100)
    expect(part().y).toBeCloseTo(KY + 100)
    expect(part().params.position).toBe(0.5)
    expect(store.undoStack).toHaveLength(1)
  })

  it('the body grab area is the 88 square while the cap is small', async () => {
    scaled(2)
    const { w } = await render(lone())
    expect(w.find('[data-part-id="k1"] [data-knob-grab]').attributes('width')).toBe('88')
  })

  it('terminals paint after the cap, so they win where they overlap', async () => {
    const { w, cap } = await render(lone())
    for (const t of w.findAll('[data-terminal^="k1:"]')) {
      expect(cap().element.compareDocumentPosition(t.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('the slider is at least 44 px tall and clear of the buttons and terminals', async () => {
    scaled(0.5)
    const { w, store } = await render(lone())
    store.selectedId = 'k1'
    await flushPromises()
    const n = (el: ReturnType<typeof w.find>, a: string) => Number(el.attributes(a))
    const box = (sel: string) => {
      const el = w.find(sel)
      return { top: n(el, 'y'), bottom: n(el, 'y') + n(el, 'height') }
    }
    const s = box('[data-knob-slider] [data-hit]')
    expect((s.bottom - s.top) * 0.5).toBeGreaterThanOrEqual(44)
    const rotate = w.find('[data-action="rotate"] [data-hit]')
    const topOfButtons = n(rotate, 'cy') - n(rotate, 'r')
    const del = w.find('[data-action="delete"] [data-hit]')
    const bottomOfButtons = n(del, 'cy') + n(del, 'r')
    const wTerminal = KY + 44 + n(w.find('[data-terminal="k1:w"]'), 'r')
    expect(s.bottom <= topOfButtons || s.top >= Math.max(bottomOfButtons, wTerminal)).toBe(true)
  })

  it('the slider drops below the knob when there is no room above', async () => {
    const { w, store } = await render(lone())
    store.movePart('k1', KX, 60, true) // after loading: a loaded doc near the edge is re-fitted into view
    store.selectedId = 'k1'
    await flushPromises()
    expect(Number(w.find('[data-knob-slider] [data-hit]').attributes('y'))).toBeGreaterThan(60 + 44)
  })
})
