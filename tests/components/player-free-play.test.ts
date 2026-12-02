import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { setActivePinia } from 'pinia'
import { useNuxtApp } from '#imports'
import ProjectPlayer from '~/components/play/ProjectPlayer.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { useProfilesStore } from '~/stores/profiles'
import { WORLD_1 } from '~/content/world-1'
import { FREE_PLAY_TRAY } from '~/content/parts'
import { NUDGE_MS } from '~/composables/useProjectPlayer'
import { solve } from '~/engine/solve'
import type { Project } from '~/content/schema'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(motion.reduced) }) }))
vi.mock('~/lib/sound', () => ({ playSound: () => {} }))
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

const p1 = WORLD_1.find((p) => p.id === 'w1-p1')!
const p2 = WORLD_1.find((p) => p.id === 'w1-p2')!
const mounted: Array<{ unmount(): void }> = []
type W = Awaited<ReturnType<typeof render>>

async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}
async function render(project: Project) {
  const w = await mountSuspended(ProjectPlayer, { props: { project }, attachTo: document.body })
  mounted.push(w)
  await flushPromises()
  return w
}
const phase = (w: W) => w.find('[data-phase]').attributes('data-phase')
async function start(w: W) {
  await w.find('[data-action="start"]').trigger('click')
  await flushPromises()
}

/** w1-p1 all the way to done, through the store. */
async function p1ToDone(w: W) {
  const store = useWorkbenchStore()
  await start(w)
  const bat = store.addPart('battery', 250, 300, { voltage: 3 })
  await advance(500)
  const lamp = store.addPart('lamp', 650, 300)
  await advance(500)
  store.connect(`${bat}:a`, `${lamp}:a`)
  store.connect(`${lamp}:b`, `${bat}:b`)
  await advance(500)
  expect(phase(w)).toBe('challenge')
  const lamp2 = store.addPart('lamp', 650, 500)
  store.removeWire(store.doc.wires.find((x) => x.from === `${lamp}:b` || x.to === `${lamp}:b`)!.id)
  store.connect(`${lamp}:b`, `${lamp2}:a`)
  store.connect(`${lamp2}:b`, `${bat}:b`)
  await advance(500)
  expect(phase(w)).toBe('done')
  return { store, bat, lamp, lamp2 }
}

/** w1-p2: battery → switch → lamp(s) → battery; the switch starts open. */
async function p2Loop(store: ReturnType<typeof useWorkbenchStore>, lamps: number) {
  const bat = store.addPart('battery', 200, 300, { voltage: 3 })
  const sw = store.addPart('switch', 400, 300, { closed: false })
  const ls = Array.from({ length: lamps }, (_, i) => store.addPart('lamp', 600, 300 + 200 * i))
  store.connect(`${bat}:a`, `${sw}:a`)
  let prev: `${string}:b` = `${sw}:b`
  for (const l of ls) { store.connect(prev, `${l}:a`); prev = `${l}:b` }
  store.connect(prev, `${bat}:b`)
  await flushPromises()
  return { bat, sw, ls }
}
async function toggle(store: ReturnType<typeof useWorkbenchStore>, id: string) {
  store.toggleSwitch(id)
  await flushPromises()
}

describe('project player: keep playing after the challenge', () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })
  beforeEach(async () => {
    motion.reduced = false
    setActivePinia(useNuxtApp().$pinia as never)
    const profiles = useProfilesStore()
    await profiles.load()
    for (const p of [...profiles.profiles]) await profiles.remove(p.id)
    await profiles.create('Sofi', 10, 'lumi')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  })
  afterEach(() => {
    for (const m of mounted.splice(0)) m.unmount()
    vi.useRealTimers()
  })

  it('done: the banner shows over a live workbench whose tray now holds every World 1 part', async () => {
    const w = await render(p1)
    const { store } = await p1ToDone(w)
    expect(w.find('[data-done]').exists()).toBe(true)
    const items = w.findAll('[data-tray-item]')
    expect(items).toHaveLength(FREE_PLAY_TRAY.length)
    expect(items.map((i) => i.attributes('data-tray-item'))).toEqual(FREE_PLAY_TRAY.map((i) => i.kind))
    // A tap on a tray item still adds a part, and the circuit the kid built is kept.
    const before = store.doc.parts.length
    expect(before).toBe(3)
    await w.findAll('[data-tray-item="led"]')[3]!.trigger('click')
    await flushPromises()
    expect(store.doc.parts).toHaveLength(before + 1)
    expect(store.doc.parts.at(-1)).toMatchObject({ kind: 'led', params: { color: 'blue' } })
    expect(phase(w)).toBe('done')
  })

  it('done: switches, undo and the banner buttons all keep working', async () => {
    const w = await render(p1)
    const { store } = await p1ToDone(w)
    const sw = store.addPart('switch', 400, 600, { closed: false })
    await toggle(store, sw)
    expect(store.doc.parts.find((p) => p.id === sw)?.params.closed).toBe(true)
    store.undo()
    await flushPromises()
    expect(store.doc.parts.find((p) => p.id === sw)?.params.closed).toBe(false)
    await w.find('[data-done] [data-action="map"]').trigger('click')
    expect(w.emitted('map')).toHaveLength(1)
    await w.find('[data-done] [data-action="next"]').trigger('click')
    expect(w.emitted('next')?.[0]).toEqual(['w1-p2'])
  })

  it('records the stars once, however long the kid keeps playing', async () => {
    const profiles = useProfilesStore()
    const spy = vi.spyOn(profiles, 'recordProject')
    const w = await render(p1)
    const { store } = await p1ToDone(w)
    const calls = spy.mock.calls.filter(([, s]) => s >= 2)
    expect(calls).toHaveLength(1)
    store.addPart('lamp', 900, 500)
    await advance(5000)
    expect(spy.mock.calls.filter(([, s]) => s >= 2)).toHaveLength(1)
  })

  it('every celebration layer lets gestures through to the workbench', async () => {
    const w = await render(p1)
    await p1ToDone(w)
    const burst = w.find('[data-spark-burst]')
    expect(burst.exists()).toBe(true)
    for (let el: Element | null = burst.element; el && !el.hasAttribute('data-phase'); el = el.parentElement) {
      if (el.hasAttribute('data-celebration') || el === burst.element) expect(el.classList.contains('pointer-events-none')).toBe(true)
    }
    expect(w.find('[data-celebration]').classes()).toContain('pointer-events-none')
    // The banner's dock only catches taps on the banner itself.
    expect(w.find('[data-dock]').classes()).toContain('pointer-events-none')
    expect(w.find('[data-done]').classes()).toContain('pointer-events-auto')
    await advance(1300)
    expect(w.find('[data-spark-burst]').exists()).toBe(false)
  })

  it('collapses the banner to a pill that still offers the next project, and opens it again', async () => {
    const w = await render(p1)
    await p1ToDone(w)
    await w.find('[data-action="collapse"]').trigger('click')
    expect(w.find('[data-done]').attributes('data-collapsed')).toBe('true')
    expect(w.find('[data-done] [data-action="next"]').exists()).toBe(true)
    await w.find('[data-action="expand"]').trigger('click')
    expect(w.find('[data-done]').attributes('data-collapsed')).toBe('false')
    expect(w.find('[data-done] [data-action="map"]').exists()).toBe(true)
  })

  it('reduced motion: no sparks or bounce, and the banner still shows', async () => {
    motion.reduced = true
    const w = await render(p1)
    await p1ToDone(w)
    for (const step of [0, 100, 300, 300, 300, 1000]) {
      await advance(step)
      expect(w.findAll('.spark')).toHaveLength(0)
      expect(w.findAll('.bounce')).toHaveLength(0)
    }
    expect(w.find('[data-done]').exists()).toBe(true)
  })

  it('w1-p2: the switch challenge waits until the kid toggles it both ways, with one gentle nudge', async () => {
    const w = await render(p2)
    const store = useWorkbenchStore()
    await start(w)
    // Guided: build the one-lamp loop, then test the switch.
    const { sw } = await p2Loop(store, 1)
    await advance(1000)
    expect(phase(w)).toBe('guided')
    expect(w.find('[data-phase]').attributes('data-step')).toBe('2')
    await toggle(store, sw)
    await toggle(store, sw)
    await advance(500)
    expect(phase(w)).toBe('challenge')
    // Challenge: a fresh two-lamp loop with the switch open. Not done until tested.
    store.loadDoc({ parts: [], wires: [] })
    const c = await p2Loop(store, 2)
    await advance(NUDGE_MS + 500)
    expect(phase(w)).toBe('challenge')
    const nudge = w.find('[data-peek="hint"]')
    expect(nudge.text()).toContain('Prueba tu interruptor: ¿se prenden y se apagan los focos?')
    expect(nudge.text()).not.toContain('Pista')
    await toggle(store, c.sw)
    await advance(200)
    expect(phase(w)).toBe('challenge')
    await advance(300)
    expect(phase(w)).toBe('done')
    const profiles = useProfilesStore()
    await vi.waitFor(() => expect(profiles.progress?.projects['w1-p2']?.stars).toBe(3))
  })
})
