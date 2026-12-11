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
import type { Project } from '~/content/schema'

const sound = vi.hoisted(() => ({ calls: [] as Array<[string, boolean]> }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
vi.mock('~/lib/sound', () => ({ playSound: (n: string, m: boolean) => { sound.calls.push([n, m]) } }))
vi.mock('~/composables/useSimulation', () => import('./fixtures/sync-simulation'))

const p1 = WORLD_1.find((p) => p.id === 'w1-p1')!
const p4 = WORLD_1.find((p) => p.id === 'w1-p4')!
const mounted: Array<{ unmount(): void }> = []
type W = Awaited<ReturnType<typeof render>>

async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}
async function render(project: Project = p1) {
  const w = await mountSuspended(ProjectPlayer, { props: { project }, attachTo: document.body })
  mounted.push(w)
  await flushPromises()
  return w
}
const phase = (w: W) => w.find('[data-phase]').attributes('data-phase')
const live = (w: W) => w.find('[data-live]').text()
const active = () => document.activeElement as HTMLElement | null

async function start(w: W) {
  await w.find('[data-action="start"]').trigger('click')
  await flushPromises()
}
/** p1 guided build through the store, ending in the challenge. */
async function toChallenge(w: W) {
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
  return { store, bat, lamp }
}
async function solveChallenge(w: W, s: Awaited<ReturnType<typeof toChallenge>>) {
  const lamp2 = s.store.addPart('lamp', 650, 500)
  const wire = s.store.doc.wires.find((x) => x.from === `${s.lamp}:b` || x.to === `${s.lamp}:b`)!
  s.store.removeWire(wire.id)
  s.store.connect(`${s.lamp}:b`, `${lamp2}:a`)
  s.store.connect(`${lamp2}:b`, `${s.bat}:b`)
  await advance(500)
  expect(phase(w)).toBe('done')
}

describe('project player: pops, sound, focus and announcements', () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })
  beforeEach(async () => {
    sound.calls.length = 0
    setActivePinia(useNuxtApp().$pinia as never)
    const profiles = useProfilesStore()
    await profiles.load()
    for (const p of [...profiles.profiles]) await profiles.remove(p.id)
    await profiles.create('Sofi', 10, 'lumi')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  })
  afterEach(async () => {
    for (const m of mounted.splice(0)) m.unmount()
    vi.useRealTimers()
    await (useNuxtApp().$i18n as unknown as { setLocale(l: string): Promise<void> }).setLocale('es')
  })

  it('a pop during the challenge shows the oops pose, "¡Uy!" and the repair guidance, then the current hint', async () => {
    const w = await render()
    const { store, lamp } = await toChallenge(w)
    store.health = { ...store.health, [lamp]: { overloadedMs: 0, popped: true } }
    w.findComponent({ name: 'Workbench' }).vm.$emit('part-popped', lamp)
    await flushPromises()
    const peek = w.find('[data-peek="oops"]')
    expect(peek.exists()).toBe(true)
    expect(peek.text()).toContain('¡Uy!')
    expect(peek.text()).toContain('Toca la pieza y luego «Reparar»')
    expect(peek.text()).not.toContain('la corriente sale de la pila')
    expect(peek.find('[data-reaction="oops"] svg').classes()).toContain('is-oops')
    await peek.find('[data-action="close-peek"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-peek="oops"]').exists()).toBe(false)
    expect(w.find('[data-peek="hint"]').text()).toContain('Sofi, la corriente sale de la pila')
    await w.find('[data-peek="hint"] [data-action="close-peek"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-peek]').exists()).toBe(false)
  })

  it('a popped transistor says the base needs a resistor, not the generic repair text', async () => {
    const w = await render()
    const store = useWorkbenchStore()
    await start(w)
    const t = store.addPart('transistor', 300, 300)
    store.health = { ...store.health, [t]: { overloadedMs: 0, popped: true } }
    w.findComponent({ name: 'Workbench' }).vm.$emit('part-popped', t)
    await flushPromises()
    const peek = w.find('[data-peek="oops"]')
    expect(peek.text()).toContain('resistencia antes de la base')
    expect(peek.text()).not.toContain('Le llegó demasiada corriente y se quemó')
  })

  it('w1-p4: popping the LED is the goal, so it gets a cheer and the challenge starts with a fresh, unwired LED', async () => {
    const w = await render(p4)
    const store = useWorkbenchStore()
    await start(w)
    const bat = store.addPart('battery', 250, 300, { voltage: 9 })
    await advance(500)
    const led = store.addPart('led', 650, 300, { color: 'red' })
    await advance(500)
    expect(w.find('[data-phase]').attributes('data-step')).toBe('2')
    store.connect(`${bat}:a`, `${led}:a`)
    store.connect(`${led}:b`, `${bat}:b`)
    await flushPromises()
    for (let i = 0; i < 10 && !store.health[led]?.popped; i++) await advance(100)
    expect(store.health[led]?.popped).toBe(true)
    expect(w.find('[data-peek="oops"]').exists()).toBe(false)
    const peek = w.find('[data-peek="cheer"]')
    expect(peek.text()).toContain('¡Pum!')
    expect(peek.find('[data-reaction="cheer"]').exists()).toBe(true)
    await advance(500)
    expect(phase(w)).toBe('challenge')
    expect(store.health[led]?.popped).toBeFalsy()
    expect(store.doc.wires.filter((x) => x.from.startsWith(led) || x.to.startsWith(led))).toHaveLength(0)
  })

  it('a muted profile: every sound is played muted', async () => {
    await useProfilesStore().setMuted(true)
    const w = await render()
    await solveChallenge(w, await toChallenge(w))
    await advance(1500)
    expect(sound.calls.length).toBeGreaterThan(0)
    expect(sound.calls.every(([, m]) => m === true)).toBe(true)
    expect(sound.calls.map(([n]) => n)).toEqual(expect.arrayContaining(['zap', 'ding', 'cheer']))
  })

  it('moves focus to the new step or goal and announces it in a persistent live region', async () => {
    const w = await render()
    const region = w.find('[data-live]').element
    expect(region.getAttribute('aria-live')).toBe('polite')
    const store = useWorkbenchStore()
    await start(w)
    expect(active()?.getAttribute('aria-current')).toBe('step')
    expect(active()?.textContent).toContain('Arrastra la pila')
    expect(live(w)).toBe('Paso 1 de 3: Arrastra la pila desde las piezas hasta el taller.')
    store.addPart('battery', 250, 300, { voltage: 3 })
    await advance(500)
    expect(active()?.textContent).toContain('Ahora trae el foco')
    expect(live(w)).toContain('Paso 2 de 3')
    expect(w.find('[data-live]').element).toBe(region)
    w.unmount()
    mounted.length = 0
    const w2 = await render()
    await toChallenge(w2)
    expect(active()?.textContent).toBe('Prende dos focos con una sola pila.')
    expect(live(w2)).toBe('Reto: Prende dos focos con una sola pila.')
  })

  it('done: the banner is announced and its heading takes focus when the canvas does not have it', async () => {
    const w = await render()
    await solveChallenge(w, await toChallenge(w))
    const banner = w.find('[data-done]')
    expect(banner.attributes('aria-labelledby')).toBe('done-title')
    expect(document.getElementById('done-title')?.textContent).toBe('¡Reto logrado, Sofi!')
    expect(live(w)).toBe('¡Reto logrado, Sofi!')
    expect(active()?.id).toBe('done-title')
  })

  it('done: never steals focus from the canvas', async () => {
    const w = await render()
    const s = await toChallenge(w)
    const part = w.find(`[data-part-id="${s.lamp}"]`).element as HTMLElement
    part.focus()
    expect(active()).toBe(part)
    await solveChallenge(w, s)
    expect(w.find('[data-done]').exists()).toBe(true)
    expect(active()).toBe(part)
  })

  it('the avatar live region is mounted before any message and only its text changes', async () => {
    const w = await render()
    const region = w.find('[data-peek-live]')
    expect(region.exists()).toBe(true)
    expect(region.attributes('role')).toBe('status')
    expect(region.text()).toBe('')
    await toChallenge(w)
    await advance(40_000)
    expect(w.find('[data-peek-live]').element).toBe(region.element)
    expect(region.text()).toContain('Pista: Sofi, la corriente sale de la pila')
  })

  it('an open bubble follows a language switch', async () => {
    const w = await render()
    await toChallenge(w)
    await advance(40_000)
    expect(w.find('[data-peek="hint"]').text()).toContain('Pista')
    await (useNuxtApp().$i18n as unknown as { setLocale(l: string): Promise<void> }).setLocale('en')
    await flushPromises()
    const peek = w.find('[data-peek="hint"]').text()
    expect(peek).toContain('Hint')
    expect(peek).toContain('Sofi, current leaves the battery')
  })
})
