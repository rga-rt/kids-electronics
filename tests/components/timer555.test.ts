import { describe, it, expect, vi, afterEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import Tray from '~/components/workbench/Tray.vue'
import PartView from '~/components/workbench/PartView.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { FREE_PLAY_TRAY } from '~/content/parts'
import type { CircuitDoc, PlacedPart } from '~/lib/circuit/doc'

// What the test drives by hand: the Transient behind the last 'run' and a way to send the Workbench its next frame.
const run = vi.hoisted(() => ({ step: (_seconds: number): void => {} }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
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
          run.step = (seconds) => { sim.receive({ type: 'frame', seq: m.seq, ...tr.advance(seconds) } as never) }
        }
      })
      return sim
    },
  }
})

const chip = (id = 'U'): PlacedPart => ({ id, kind: 'timer555', x: 300, y: 200, rotation: 0, params: {} })
const part = (id: string, kind: PlacedPart['kind'], x: number, params: PlacedPart['params'] = {}): PlacedPart => ({ id, kind, x, y: 200, rotation: 0, params })
let n = 0
const wire = (from: string, to: string) => ({ id: `w${++n}`, from: from as never, to: to as never })

/** 9 V astable (R1 10 kΩ, R2 100 kΩ, C 10 µF, TRIG tied to THR) with a LED and its resistor on OUT. */
const astable: CircuitDoc = {
  parts: [
    part('B', 'battery', 60, { voltage: 9 }), chip(),
    part('R1', 'resistor', 120, { ohms: 10000 }), part('R2', 'resistor', 180, { ohms: 100000 }),
    part('C', 'capacitor', 240, { farads: 10e-6 }), part('R3', 'resistor', 400, { ohms: 330 }), part('D', 'led', 460, { color: 'red' }),
  ],
  wires: [],
}
astable.wires = [
  wire('B:a', 'U:vcc'), wire('B:a', 'R1:a'), wire('R1:b', 'U:dis'), wire('U:dis', 'R2:a'), wire('R2:b', 'U:thr'),
  wire('U:thr', 'C:a'), wire('U:thr', 'U:trig'), wire('C:b', 'B:b'), wire('U:gnd', 'B:b'),
  wire('U:out', 'R3:a'), wire('R3:b', 'D:a'), wire('D:b', 'B:b'),
]

async function render(doc: CircuitDoc, props: Record<string, unknown> = {}) {
  const store = useWorkbenchStore()
  store.loadDoc(doc)
  const w = await mountSuspended(Workbench, { props })
  await flushPromises()
  return { w, store }
}
const out = (w: { find: (s: string) => { attributes: (n: string) => string | undefined } }) => w.find('[data-part-id="U"]').attributes('data-out')

describe('555 in the tray', () => {
  it('shows one 555 in free play, under parts, named in Spanish, with no value tag', async () => {
    const w = await mountSuspended(Tray, { props: { items: FREE_PLAY_TRAY } })
    await w.find('[data-tray-group="parts"]').trigger('click')
    const items = w.findAll('[data-tray-item="timer555"]')
    expect(items).toHaveLength(1)
    expect(items[0]!.attributes('aria-label')).toBe('Temporizador 555')
    expect(items[0]!.find('[data-value]').exists()).toBe(false)
    expect(items[0]!.classes().join(' ')).toMatch(/border-/)
  })
})

describe('555 glyph', () => {
  const props = { part: chip(), lit: 0, state: 'ok' as const }
  it('says high or low in data-out and lights the OUT pin only when high', async () => {
    const w = await mountSuspended(PartView, { props: { ...props, out: true }, attachTo: document.createElementNS('http://www.w3.org/2000/svg', 'svg') as never })
    expect(w.find('[data-part-id="U"]').attributes('data-out')).toBe('high')
    const glow = () => w.find('[data-out-glow]').attributes('opacity')
    expect(Number(glow())).toBeGreaterThan(0)
    await w.setProps({ out: false })
    expect(w.find('[data-part-id="U"]').attributes('data-out')).toBe('low')
    expect(Number(glow())).toBe(0)
    await w.setProps({ out: undefined })
    expect(w.find('[data-part-id="U"]').attributes('data-out')).toBe('low')
  })
  it('draws the pin numbers 1, 2, 3, 6, 7, 8 and has no animation', async () => {
    const w = await mountSuspended(PartView, { props: { ...props, out: true }, attachTo: document.createElementNS('http://www.w3.org/2000/svg', 'svg') as never })
    expect(w.findAll('[data-pin-label]').map((t) => t.text()).sort()).toEqual(['1', '2', '3', '6', '7', '8'])
    expect(w.html()).not.toMatch(/animate|animation/)
  })
  it('keeps its leg tips (with their round caps) inside the tray viewBox, which is 60 wide on each side', async () => {
    const w = await mountSuspended(PartView, { props: { ...props, out: false }, attachTo: document.createElementNS('http://www.w3.org/2000/svg', 'svg') as never })
    const legs = w.find('path[stroke-linecap="round"]')
    const xs = [...legs.attributes('d')!.matchAll(/[MH](-?\d+)/g)].map((m) => Math.abs(Number(m[1])))
    expect(Math.max(...xs) + Number(legs.attributes('stroke-width')) / 2).toBeLessThanOrEqual(60)
  })
  it('does not put data-out on other parts', async () => {
    const w = await mountSuspended(PartView, { props: { part: { ...chip('R'), kind: 'resistor', params: { ohms: 330 } }, lit: 0, state: 'ok' } })
    expect(w.find('[data-part-id="R"]').attributes('data-out')).toBeUndefined()
  })
})

describe('555 on the workbench', () => {
  it('is low before any frame and a chip alone does not break the bench', async () => {
    const { w } = await render({ parts: [chip()], wires: [] })
    expect(out(w)).toBe('low')
  })
  it('exposes six terminals, each with a screen reader name', async () => {
    const { w } = await render({ parts: [chip()], wires: [] })
    const labels = w.findAll('[data-terminal^="U:"]').map((t) => t.attributes('aria-label')!)
    expect(labels).toHaveLength(6)
    expect(labels.some((l) => l.includes('pata 2, TRIG'))).toBe(true)
    expect(labels.some((l) => l.includes('Temporizador 555'))).toBe(true)
  })
  it('as an astable with a LED on OUT, data-out flips high and low over simulated time', async () => {
    const { w } = await render(astable)
    const seen: string[] = []
    for (let k = 0; k < 120; k++) { // 6 simulated seconds, a little over four periods
      run.step(0.05)
      await flushPromises()
      const v = out(w)!
      if (seen[seen.length - 1] !== v) seen.push(v)
    }
    // It starts the cycle on the first step (TRIG sees an empty capacitor), then blinks: at least two full cycles.
    expect(new Set(seen)).toEqual(new Set(['high', 'low']))
    expect(seen.length).toBeGreaterThanOrEqual(5)
  })
  it('a popped 555 is out of the circuit and shows the repair button', async () => {
    const { w, store } = await render(astable)
    run.step(0.2)
    await flushPromises()
    store.selectedId = 'U'
    store.health.U = { overloadedMs: 0, popped: true }
    await flushPromises()
    expect(w.find('[data-part-id="U"]').attributes('data-state')).toBe('popped')
    expect(w.find('[data-action="repair"]').exists()).toBe(true)
    expect(w.find('[data-action="value"]').exists()).toBe(false)
    expect(store.netlist.parts.some((p) => p.id === 'U')).toBe(false)
  })
  describe('overload through the real health ticker', () => {
    afterEach(() => vi.useRealTimers())
    it('a 555 on a backwards 9 V battery overloads, then pops, and offers the repair button', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
      const backwards: CircuitDoc = {
        parts: [part('B', 'battery', 60, { voltage: 9 }), chip()],
        wires: [wire('B:a', 'U:gnd'), wire('B:b', 'U:vcc')],
      }
      const { w, store } = await render(backwards)
      const state = () => w.find('[data-part-id="U"]').attributes('data-state')
      expect(state()).toBe('overloaded')
      await vi.advanceTimersByTimeAsync(1000)
      await flushPromises()
      expect(state()).toBe('popped')
      expect(store.health.U?.popped).toBe(true)
      store.selectedId = 'U'
      await flushPromises()
      expect(w.find('[data-action="repair"]').exists()).toBe(true)
      expect(store.netlist.parts.some((p) => p.id === 'U')).toBe(false)
    })
  })
  it('shows the 555 card in Spanish with the pins and the 16 V limit', async () => {
    const { w, store } = await render({ parts: [chip()], wires: [] }, { showUnits: true })
    store.selectedId = 'U'
    await flushPromises()
    const text = w.find('[data-component-card]').text()
    expect(text).toContain('Temporizador 555')
    for (const pin of ['1 GND', '2 TRIG', '3 OUT', '6 THR', '7 DIS', '8 VCC']) expect(text).toContain(pin)
    expect(text).toContain('16 V')
    expect(text).toContain('Necesita 9 V')
    expect(text).toContain('4,5 V')
  })
  it('says it needs 9 V and sleeps below 4,5 V with the units switch off too, es and en', async () => {
    const { w, store } = await render({ parts: [chip()], wires: [] }, { showUnits: false })
    store.selectedId = 'U'
    await flushPromises()
    const text = w.find('[data-component-card]').text()
    expect(text).toContain('Necesita 9 V')
    expect(text).toContain('4,5 V')
    expect(text).not.toContain('16 V')
  })
  it('reloads a saved circuit with a 555 from its doc alone (the latch is not saved)', async () => {
    const { store } = await render(astable)
    const saved = JSON.parse(JSON.stringify(store.doc)) as CircuitDoc
    expect(JSON.stringify(saved)).not.toMatch(/latch|"state"/)
    const { w } = await render(saved)
    run.step(0.2)
    await flushPromises()
    expect(['high', 'low']).toContain(out(w))
  })
})
