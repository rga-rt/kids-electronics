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

const motion = vi.hoisted(() => ({ reduced: false }))
const sound = vi.hoisted(() => ({ calls: [] as string[] }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(motion.reduced) }) }))
vi.mock('~/lib/sound', () => ({ playSound: (n: string, m: boolean) => { if (!m) sound.calls.push(n) } }))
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

const p1 = WORLD_1[0]!
const mounted: Array<{ unmount(): void }> = []

async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}

async function render() {
  const w = await mountSuspended(ProjectPlayer, { props: { project: p1 } })
  mounted.push(w)
  await flushPromises()
  return w
}
const phase = (w: Awaited<ReturnType<typeof render>>) => w.find('[data-phase]').attributes('data-phase')
/** Visible avatar bubbles saying `s` (the live region repeats it for screen readers). */
const bubbles = (w: Awaited<ReturnType<typeof render>>, s: string) => w.findAll('[data-peek]').filter((p) => p.text().includes(s)).length

/** Start, then build the p1 guided circuit through the store (battery, lamp, two wires). */
async function buildGuided(w: Awaited<ReturnType<typeof render>>) {
  const store = useWorkbenchStore()
  await w.find('[data-action="start"]').trigger('click')
  await flushPromises()
  expect(phase(w)).toBe('guided')
  const bat = store.addPart('battery', 250, 300, { voltage: 3 })
  await advance(500)
  const lamp = store.addPart('lamp', 650, 300)
  await advance(500)
  store.connect(`${bat}:a`, `${lamp}:a`)
  store.connect(`${lamp}:b`, `${bat}:b`)
  await flushPromises()
  return { store, bat, lamp }
}

/** Add a second lamp in series: bat+ → lamp → lamp2 → bat−. */
async function solveChallenge(store: ReturnType<typeof useWorkbenchStore>, bat: string, lamp: string) {
  const lamp2 = store.addPart('lamp', 650, 500)
  const w = store.doc.wires.find((x) => x.from === `${lamp}:b` || x.to === `${lamp}:b`)!
  store.removeWire(w.id)
  store.connect(`${lamp}:b`, `${lamp2}:a`)
  store.connect(`${lamp2}:b`, `${bat}:b`)
  await flushPromises()
}

describe('project player', () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })
  beforeEach(async () => {
    motion.reduced = false
    sound.calls.length = 0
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

  it('goes from guided to challenge on w1-p1, and "¡Lo lograste, Sofi!" appears once', async () => {
    const w = await render()
    expect(phase(w)).toBe('intro')
    const { store, bat, lamp } = await buildGuided(w)
    expect(bubbles(w, '¡Lo lograste, Sofi!')).toBe(1)
    // Announced exactly once: the bubble's text is aria-hidden, the persistent live region carries it.
    const exposed = w.findAll('*').filter((e) => [...e.element.childNodes].some((n) => n.nodeType === 3 && n.textContent!.includes('¡Lo lograste, Sofi!')))
      .filter((e) => !e.element.closest('[aria-hidden="true"]'))
    expect(exposed).toHaveLength(1)
    expect(exposed[0]!.attributes('data-peek-live')).toBeDefined()
    await advance(500)
    expect(phase(w)).toBe('challenge')
    expect(w.findAll('[data-tray-item]').length).toBe(p1.challenge.tray.length)
    await solveChallenge(store, bat, lamp)
    expect(bubbles(w, '¡Lo lograste, Sofi!')).toBeLessThanOrEqual(1)
    await advance(500)
    expect(phase(w)).toBe('done')
    expect(bubbles(w, '¡Lo lograste, Sofi!')).toBe(0)
  })

  it('shows the guided step index and highlights the step part in the tray', async () => {
    const w = await render()
    await w.find('[data-action="start"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-phase]').attributes('data-step')).toBe('0')
    expect(w.find('[data-tray-item="battery"]').attributes('data-highlight')).toBe('true')
    expect(w.find('[data-tray-item="lamp"]').attributes('data-highlight')).toBeUndefined()
  })

  it('shows no hint before 40 s and one at 40 s in the challenge', async () => {
    const w = await render()
    await buildGuided(w)
    await advance(500)
    expect(phase(w)).toBe('challenge')
    await advance(39_000)
    expect(w.find('[data-peek="hint"]').exists()).toBe(false)
    await advance(1_000)
    const peek = w.find('[data-peek="hint"]')
    expect(peek.exists()).toBe(true)
    expect(peek.text()).toContain('Pista')
    expect(peek.text()).toContain('Sofi, la corriente sale de la pila')
    expect(w.find('[data-tray-item="lamp"]').attributes('data-highlight')).toBe('true')
  })

  it('meeting the challenge with 0 hints records 3 stars', async () => {
    const w = await render()
    const { store, bat, lamp } = await buildGuided(w)
    await advance(500)
    sound.calls.length = 0
    await solveChallenge(store, bat, lamp)
    await advance(500)
    expect(phase(w)).toBe('done')
    const profiles = useProfilesStore()
    await vi.waitFor(() => expect(profiles.progress?.projects['w1-p1']?.stars).toBe(3))
    await advance(1500)
    expect(w.findAll('[data-star][data-filled="true"]')).toHaveLength(3)
    expect(sound.calls.filter((s) => s === 'ding')).toHaveLength(3)
    expect(sound.calls).toContain('cheer')
    expect(w.find('[data-action="next"]').exists()).toBe(true)
    expect(w.find('[data-action="map"]').exists()).toBe(true)
  })

  it('meeting the challenge with 2 hints records 2 stars', async () => {
    const w = await render()
    const { store, bat, lamp } = await buildGuided(w)
    await advance(500)
    await advance(80_000)
    await solveChallenge(store, bat, lamp)
    await advance(500)
    expect(phase(w)).toBe('done')
    const profiles = useProfilesStore()
    await vi.waitFor(() => expect(profiles.progress?.projects['w1-p1']?.stars).toBe(2))
    expect(profiles.progress?.projects['w1-p1']?.hintsUsed).toBe(2)
  })

  it('done: a banner with the stars and the buttons, no blocking overlay, no tap needed', async () => {
    const w = await render()
    const { store, bat, lamp } = await buildGuided(w)
    await advance(500)
    await solveChallenge(store, bat, lamp)
    await advance(500)
    const banner = w.find('[data-done]')
    expect(banner.exists()).toBe(true)
    expect(banner.text()).toContain('¡Reto logrado, Sofi!')
    expect(banner.find('[data-action="next"]').exists()).toBe(true)
    expect(banner.find('[data-action="map"]').exists()).toBe(true)
    expect(w.find('[role="dialog"]').exists()).toBe(false)
    await advance(1200)
    expect(w.findAll('[data-star][data-filled="true"]')).toHaveLength(3)
    expect(w.findAll('.spark')).toHaveLength(0)
  })

  it('reduced motion: no element has the classes spark or bounce during the celebration', async () => {
    motion.reduced = true
    const w = await render()
    const { store, bat, lamp } = await buildGuided(w)
    await advance(500)
    await solveChallenge(store, bat, lamp)
    for (const step of [0, 100, 300, 300, 300, 1000]) {
      await advance(step)
      expect(w.findAll('.spark')).toHaveLength(0)
      expect(w.findAll('.bounce')).toHaveLength(0)
    }
    expect(phase(w)).toBe('done')
  })

  it('celebrates with sparks and bouncing stars when motion is allowed', async () => {
    const w = await render()
    const { store, bat, lamp } = await buildGuided(w)
    await advance(500)
    await solveChallenge(store, bat, lamp)
    await advance(500)
    expect(w.findAll('.spark').length).toBeGreaterThan(0)
    await advance(300)
    expect(w.findAll('.bounce').length).toBeGreaterThan(0)
  })

  it('after a pop outside a pop goal the avatar says ¡Uy! with a hint', async () => {
    const w = await render()
    await w.find('[data-action="start"]').trigger('click')
    await flushPromises()
    const store = useWorkbenchStore()
    const bat = store.addPart('battery', 250, 300, { voltage: 3 })
    store.health = { [bat]: { overloadedMs: 0, popped: true } }
    w.findComponent({ name: 'Workbench' }).vm.$emit('part-popped', bat)
    await flushPromises()
    const peek = w.find('[data-peek="oops"]')
    expect(peek.exists()).toBe(true)
    expect(peek.text()).toContain('¡Uy!')
  })

  it('passes showUnits (age ≥ 11) and muted from the active profile to the workbench', async () => {
    const profiles = useProfilesStore()
    const w = await render()
    const wb = w.findComponent({ name: 'Workbench' })
    expect(wb.props('showUnits')).toBe(false)
    expect(wb.props('muted')).toBe(false)
    profiles.active!.age = 11
    profiles.active!.muted = true
    await flushPromises()
    expect(wb.props('showUnits')).toBe(true)
    expect(wb.props('muted')).toBe(true)
  })
})
