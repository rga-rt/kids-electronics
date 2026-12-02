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
import { solve } from '~/engine/solve'
import type { Project } from '~/content/schema'

vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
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
const p4 = WORLD_1.find((p) => p.id === 'w1-p4')!
const mounted: Array<{ unmount(): void }> = []
type W = Awaited<ReturnType<typeof render>>

async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}
async function render(project: Project) {
  const w = await mountSuspended(ProjectPlayer, { props: { project } })
  mounted.push(w)
  await flushPromises()
  return w
}
const phase = (w: W) => w.find('[data-phase]').attributes('data-phase')
async function start(w: W) {
  await w.find('[data-action="start"]').trigger('click')
  await flushPromises()
}

/** w1-p4 guided build: the 9 V battery pops the forward-wired LED, which is the goal. */
async function p4ToChallenge(w: W) {
  const store = useWorkbenchStore()
  await start(w)
  const bat = store.addPart('battery', 250, 300, { voltage: 9 })
  await advance(500)
  const led = store.addPart('led', 650, 300, { color: 'red' })
  await advance(500)
  store.connect(`${bat}:a`, `${led}:a`)
  store.connect(`${led}:b`, `${bat}:b`)
  await flushPromises()
  for (let i = 0; i < 10 && !store.health[led]?.popped; i++) await advance(100)
  expect(store.health[led]?.popped).toBe(true)
  await advance(500)
  expect(phase(w)).toBe('challenge')
  return { store, bat, led }
}

describe('project player: cheers and challenge recovery', () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })
  beforeEach(async () => {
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

  it('the first-light cheer dismisses itself after 3.5 s, and only its close button takes taps', async () => {
    const w = await render(p1)
    const store = useWorkbenchStore()
    await start(w)
    const bat = store.addPart('battery', 250, 300, { voltage: 3 })
    await advance(500)
    const lamp = store.addPart('lamp', 650, 300)
    await advance(500)
    store.connect(`${bat}:a`, `${lamp}:a`)
    store.connect(`${lamp}:b`, `${bat}:b`)
    await flushPromises()
    const peek = w.find('[data-peek="cheer"]')
    expect(peek.exists()).toBe(true)
    // The bubble never swallows canvas gestures: pointer events only on its close button.
    expect(peek.classes()).toContain('pointer-events-none')
    expect(w.findAll('[data-peek] .pointer-events-auto').map((e) => e.attributes('data-action'))).toEqual(['close-peek'])
    await advance(3400)
    expect(w.find('[data-peek="cheer"]').exists()).toBe(true)
    await advance(100)
    expect(w.find('[data-peek="cheer"]').exists()).toBe(false)
  })

  it('w1-p4: one second into the challenge the LED has not popped again, and wiring it backwards meets the goal', async () => {
    const w = await render(p4)
    const { store, bat, led } = await p4ToChallenge(w)
    await advance(1000)
    expect(store.health[led]?.popped).toBeFalsy()
    expect(w.find('[data-peek="oops"]').exists()).toBe(false)
    expect(store.doc.wires).toHaveLength(0)
    // Backwards: battery + to the LED's − leg, its + leg to the battery's −.
    store.connect(`${bat}:a`, `${led}:b`)
    store.connect(`${led}:a`, `${bat}:b`)
    await advance(500)
    expect(phase(w)).toBe('done')
    expect(store.health[led]?.popped).toBeFalsy()
  })

  it('w1-p4: a pop during the challenge shows the repair guidance before any hint', async () => {
    const w = await render(p4)
    const { store, bat, led } = await p4ToChallenge(w)
    // Forward again: it pops, and that is not the challenge goal.
    store.connect(`${bat}:a`, `${led}:a`)
    store.connect(`${led}:b`, `${bat}:b`)
    await flushPromises()
    for (let i = 0; i < 10 && !store.health[led]?.popped; i++) await advance(100)
    expect(store.health[led]?.popped).toBe(true)
    const peek = w.find('[data-peek="oops"]')
    expect(peek.text()).toContain('Toca la pieza y luego «Reparar»')
    await peek.find('[data-action="close-peek"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-peek="hint"]').text()).toContain('Sofi, el LED es especial')
  })
})
