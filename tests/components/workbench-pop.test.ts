import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { solve } from '~/engine/solve'
import type { CircuitDoc } from '~/lib/circuit/doc'

const motion = vi.hoisted(() => ({ reduced: false }))
const sound = vi.hoisted(() => ({ calls: [] as Array<[string, boolean]> }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(motion.reduced) }) }))
vi.mock('~/lib/sound', () => ({ playSound: (n: string, m: boolean) => { sound.calls.push([n, m]) } }))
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

const noResistor: CircuitDoc = {
  parts: [
    { id: 'bat', kind: 'battery', x: 200, y: 300, rotation: 0, params: { voltage: 9 } },
    { id: 'led', kind: 'led', x: 600, y: 300, rotation: 0, params: { color: 'red' } },
  ],
  wires: [
    { id: 'w1', from: 'bat:a', to: 'led:a' },
    { id: 'w2', from: 'led:b', to: 'bat:b' },
  ],
}
const shorted: CircuitDoc = {
  parts: [{ id: 'bat', kind: 'battery', x: 200, y: 300, rotation: 0, params: { voltage: 9 } }],
  wires: [{ id: 'w1', from: 'bat:a', to: 'bat:b' }],
}
const clicky: CircuitDoc = {
  parts: [
    { id: 'bat', kind: 'battery', x: 200, y: 300, rotation: 0, params: { voltage: 3 } },
    { id: 'sw', kind: 'switch', x: 500, y: 300, rotation: 0, params: { closed: false } },
    { id: 'btn', kind: 'button', x: 700, y: 300, rotation: 0, params: {} },
  ],
  wires: [],
}

const mounted: Array<{ unmount(): void }> = []
async function render(doc: CircuitDoc, props: Record<string, unknown> = {}) {
  const store = useWorkbenchStore()
  store.loadDoc(doc)
  const w = await mountSuspended(Workbench, { props })
  await flushPromises()
  mounted.push(w)
  return { w, store }
}
const state = (w: Awaited<ReturnType<typeof render>>['w'], id: string) => w.find(`[data-part-id="${id}"]`).attributes('data-state')
async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}

describe('overload, pop, repair', () => {
  beforeEach(() => {
    motion.reduced = false
    sound.calls.length = 0
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  })
  afterEach(() => { for (const m of mounted.splice(0)) m.unmount(); vi.useRealTimers() })

  it('flickers, then pops once, then repairs and pops again', async () => {
    const { w, store } = await render(noResistor)
    expect(state(w, 'led')).toBe('overloaded')
    await advance(500)
    expect(state(w, 'led')).toBe('overloaded')
    expect(w.emitted('part-popped')).toBeUndefined()
    await advance(200)
    expect(state(w, 'led')).toBe('popped')
    expect(w.emitted('part-popped')).toEqual([['led']])
    expect(sound.calls.filter(([n]) => n === 'pop')).toHaveLength(1)
    await advance(1000)
    expect(w.emitted('part-popped')).toHaveLength(1)
    expect(state(w, 'led')).toBe('popped')
    expect(w.find('[data-pop-crack]').exists()).toBe(true)

    store.repair('led')
    await flushPromises()
    expect(state(w, 'led')).toBe('overloaded')
    await advance(300)
    expect(state(w, 'led')).toBe('overloaded')
    await advance(400)
    expect(state(w, 'led')).toBe('popped')
    expect(w.emitted('part-popped')).toEqual([['led'], ['led']])
  })

  it('clamps a long frame so a backgrounded tab does not pop instantly', async () => {
    const { w } = await render(noResistor)
    // The fake performance clock jumps 60 s before the next frame; dt is clamped to 100 ms, so no pop yet.
    const real = performance.now.bind(performance)
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => real() + 60_000)
    await advance(17)
    spy.mockRestore()
    expect(state(w, 'led')).toBe('overloaded')
    expect(w.emitted('part-popped')).toBeUndefined()
  })

  it('shows a puff once on pop and fades it out', async () => {
    const { w } = await render(noResistor)
    expect(w.find('[data-pop-puff]').exists()).toBe(false)
    await advance(700)
    expect(w.find('[data-pop-puff]').exists()).toBe(true)
    expect(w.find('[data-pop-puff]').classes()).toContain('puff-grow')
    await advance(500)
    expect(w.find('[data-pop-puff]').exists()).toBe(false)
  })

  it('reduced motion: puff fades only and overload is a static tint', async () => {
    motion.reduced = true
    const { w } = await render(noResistor)
    expect(w.find('[data-part-id="led"] [data-fx="overload"]').classes()).not.toContain('fx-flicker')
    await advance(700)
    const puff = w.find('[data-pop-puff]')
    expect(puff.exists()).toBe(true)
    expect(puff.classes()).not.toContain('puff-grow')
    expect(puff.classes()).toContain('puff-fade')
  })

  it('popped part selects and offers a Reparar button that repairs it', async () => {
    const { w, store } = await render(noResistor)
    await advance(700)
    await w.find('[data-part-id="led"]').trigger('pointerdown', { clientX: 600, clientY: 300, pointerId: 1, button: 0, isPrimary: true })
    await w.find('[data-part-id="led"]').trigger('pointerup', { clientX: 600, clientY: 300, pointerId: 1, button: 0, isPrimary: true })
    await flushPromises()
    expect(store.selectedId).toBe('led')
    const btn = w.find('[data-action="repair"]')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toBe('Reparar')
    const hit = btn.find('[data-repair-hit]')
    expect(Number(hit.attributes('height'))).toBeGreaterThanOrEqual(44)
    await btn.trigger('click')
    await flushPromises()
    expect(store.health.led?.popped).toBe(false)
    expect(w.find('[data-action="repair"]').exists()).toBe(false)
  })

  it('data-state precedence: popped > hot > overloaded > ok', async () => {
    const { w, store } = await render(noResistor)
    expect(state(w, 'led')).toBe('overloaded')
    store.health.led = { overloadedMs: 0, popped: true }
    await flushPromises()
    expect(state(w, 'led')).toBe('popped')
  })

  it('data-state precedence: popped beats hot, hot beats ok', async () => {
    const { w, store } = await render(shorted)
    expect(state(w, 'bat')).toBe('hot')
    store.health.bat = { overloadedMs: 0, popped: true }
    await flushPromises()
    expect(state(w, 'bat')).toBe('popped')
  })

  it('a shorted battery is hot and shows a polite toast that goes away', async () => {
    const { w, store } = await render(shorted)
    expect(state(w, 'bat')).toBe('hot')
    const toast = w.find('[data-toast="battery-hot"]')
    expect(toast.exists()).toBe(true)
    expect(toast.text()).toBe('¡La pila se está calentando! Falta algo en el circuito.')
    expect(w.find('[aria-live="polite"]').exists()).toBe(true)
    expect(w.find('[data-part-id="bat"] [data-fx="hot"]').exists()).toBe(true)
    store.removeWire('w1')
    await flushPromises()
    expect(state(w, 'bat')).toBe('ok')
    expect(w.find('[data-toast="battery-hot"]').exists()).toBe(false)
    expect(w.find('[aria-live="polite"]').exists()).toBe(true)
    expect(w.emitted('part-popped')).toBeUndefined()
  })

  it('plays zap and flashes the terminal on connect, click on switch toggle; honors muted', async () => {
    const { w, store } = await render(clicky, { muted: true })
    store.connect('bat:a', 'sw:a')
    await flushPromises()
    expect(sound.calls).toContainEqual(['zap', true])
    expect(w.find('[data-flash="sw:a"]').exists()).toBe(true)
    await advance(200)
    expect(w.find('[data-flash="sw:a"]').exists()).toBe(false)
    store.toggleSwitch('sw')
    expect(sound.calls).toContainEqual(['click', true])
  })
})

describe('Space-held button', () => {
  afterEach(() => { for (const m of mounted.splice(0)) m.unmount() })
  it('releases on focusout so it cannot stick', async () => {
    const { w, store } = await render(clicky)
    const btn = w.find('[data-part-id="btn"]')
    await btn.trigger('keydown', { key: ' ' })
    expect(store.doc.parts.find((p) => p.id === 'btn')!.params.closed).toBe(true)
    await btn.trigger('focusout')
    expect(store.doc.parts.find((p) => p.id === 'btn')!.params.closed).toBe(false)
  })
})
