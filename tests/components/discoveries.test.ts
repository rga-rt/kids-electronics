import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { useRouter, useNuxtApp } from '#imports'
import { setActivePinia } from 'pinia'
import App from '~/app.vue'
import { useProfilesStore } from '~/stores/profiles'
import { useWorkbenchStore } from '~/stores/workbench'
import { useSandboxStore } from '~/stores/sandbox'
import { until } from './fixtures/until'

const played = vi.hoisted(() => ({ sounds: [] as [string, boolean][] }))
vi.mock('~/lib/sound', () => ({ playSound: (n: string, m: boolean) => { played.sounds.push([n, m]) } }))
vi.mock('~/composables/useSimulation', () => import('./fixtures/sync-simulation'))

type W = Awaited<ReturnType<typeof mountSuspended>>
const mounted: W[] = []
const TOAST = '[data-discovery-toast]'

async function visit(path: string) {
  await useRouter().push(path)
  const w = await mountSuspended(App, { route: path, attachTo: document.body })
  mounted.push(w)
  return w
}
async function taller(path = '/taller') {
  const w = await visit(path)
  await until(() => w.find('[data-taller][data-circuit]').exists() && w.findAll('[data-tray-item]').length > 0)
  await flushPromises()
  return w
}
const toast = (w: W) => w.find(TOAST).exists() ? w.find(TOAST).attributes('data-discovery-toast') : null

/** A battery with two lamps side by side. */
function parallelLamps(x = 0, y = 0) {
  const store = useWorkbenchStore()
  const bat = store.addPart('battery', x + 100, y + 300, { voltage: 3 })
  const l1 = store.addPart('lamp', x + 400, y + 200)
  const l2 = store.addPart('lamp', x + 400, y + 400)
  store.connect(`${bat}:a`, `${l1}:a`); store.connect(`${l1}:b`, `${bat}:b`)
  store.connect(`${bat}:a`, `${l2}:a`); store.connect(`${l2}:b`, `${bat}:b`)
}
/** A battery wired to an LED the wrong way round. */
function backwardsLed() {
  const store = useWorkbenchStore()
  const bat = store.addPart('battery', 100, 700, { voltage: 3 })
  const led = store.addPart('led', 400, 700)
  store.connect(`${bat}:a`, `${led}:b`); store.connect(`${led}:a`, `${bat}:b`)
}
async function savedBadges(id: string) {
  return Object.keys((await (await useProfilesStore().store()).getProgress(id))?.badges ?? {})
}
async function playW1P1ToDone() {
  const w = await visit('/proyecto/w1-p1')
  await until(() => w.find('[data-action="start"]').exists())
  await w.find('[data-action="start"]').trigger('click')
  const store = useWorkbenchStore()
  const phase = () => w.find('[data-phase]').attributes('data-phase')
  const bat = store.addPart('battery', 250, 300, { voltage: 3 })
  const lamp = store.addPart('lamp', 650, 300)
  store.connect(`${bat}:a`, `${lamp}:a`)
  store.connect(`${lamp}:b`, `${bat}:b`)
  await until(() => phase() === 'challenge')
  expect(w.find(TOAST).exists()).toBe(false)
  const lamp2 = store.addPart('lamp', 650, 500)
  store.removeWire(store.doc.wires.find((x) => x.from === `${lamp}:b` || x.to === `${lamp}:b`)!.id)
  store.connect(`${lamp}:b`, `${lamp2}:a`)
  store.connect(`${lamp2}:b`, `${bat}:b`)
  await until(() => phase() === 'done')
  await flushPromises()
  return { w, store, bat, lamp, lamp2 }
}

describe('Discoveries on the bench', { timeout: 20_000 }, () => {
  beforeAll(() => { vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } }) })
  beforeEach(async () => {
    played.sounds.length = 0
    setActivePinia(useNuxtApp().$pinia as never)
    const profiles = useProfilesStore()
    await profiles.load()
    for (const p of [...profiles.profiles]) await profiles.remove(p.id)
  })
  afterEach(async () => {
    for (const m of mounted.splice(0)) m.unmount()
    await flushPromises()
  })

  it('two lamps built side by side in the Taller show the parallel toast and save it', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    expect(toast(w)).toBeNull()
    parallelLamps()
    await until(() => toast(w) !== null)
    expect(toast(w)).toBe('parallel')
    const card = w.get(TOAST)
    expect(card.text()).toContain('Cada uno su camino')
    expect(card.text()).toContain('Sofi')
    expect(card.find('svg[aria-hidden="true"]').exists()).toBe(true)
    expect(w.get(TOAST).element.closest('[role="status"]')).not.toBeNull()
    expect(played.sounds).toContainEqual(['cheer', false])
    expect(await savedBadges(kid.id)).toEqual(['parallel'])
  })

  it('shows the English name in English', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    await (useNuxtApp().$i18n as unknown as { setLocale(l: string): Promise<void> }).setLocale('en')
    try {
      const w = await taller()
      parallelLamps()
      await until(() => toast(w) !== null)
      expect(w.get(TOAST).text()).toContain('Each on its own path')
      expect(w.get(TOAST).text()).toContain('Sofi')
    } finally {
      await (useNuxtApp().$i18n as unknown as { setLocale(l: string): Promise<void> }).setLocale('es')
    }
  })

  it('opening that circuit again shows nothing, and a circuit loaded with a pending result awards nothing', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    parallelLamps()
    await until(() => toast(w) !== null)
    await useSandboxStore().flush()
    const id = w.find('[data-taller]').attributes('data-circuit')!
    w.unmount()
    const again = await taller(`/taller?c=${id}`)
    await flushPromises()
    expect(toast(again)).toBeNull()

    // A different kid opens a saved circuit that already holds two parallel lamps: it was not made on this bench.
    const other = (await useProfilesStore().create('Tomi', 9, 'zum'))!
    const store = useWorkbenchStore()
    const doc = JSON.parse(JSON.stringify(store.doc))
    store.loadDoc({ parts: [], wires: [] })
    await flushPromises()
    store.loadDoc(doc)
    await until(() => false, 10)
    expect(toast(again)).toBeNull()
    expect(await savedBadges(other.id)).toEqual([])
    expect(await savedBadges(kid.id)).toEqual(['parallel'])
  })

  it('two finds show one after the other, and a tap dismisses the first', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    const w = await taller()
    parallelLamps()
    backwardsLed()
    await until(() => toast(w) !== null)
    const first = toast(w)!
    await until(() => w.findAll(TOAST).length > 0 && toast(w) === first, 5)
    expect(w.findAll(TOAST)).toHaveLength(1)
    await w.get(TOAST).trigger('click')
    await until(() => toast(w) !== null && toast(w) !== first)
    const second = toast(w)
    expect(second).not.toBeNull()
    expect(['parallel', 'reversed']).toContain(first)
    expect(['parallel', 'reversed']).toContain(second)
    expect(second).not.toBe(first)
    await w.get(TOAST).trigger('click')
    await until(() => toast(w) === null)
    expect(toast(w)).toBeNull()
  })

  it('the toast never takes focus or blocks the bench: only the card takes pointer events', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    const w = await taller()
    const before = document.activeElement
    parallelLamps()
    await until(() => toast(w) !== null)
    expect(document.activeElement).toBe(before)
    const region = w.get(TOAST).element.closest('[role="status"]')!
    expect(region.className).toContain('pointer-events-none')
    expect(w.get(TOAST).classes()).toContain('pointer-events-auto')
    expect(w.get(TOAST).attributes('tabindex')).toBeUndefined()
  })

  it('a second profile starts with an empty album, and a find made as the profile changes lands on the first', async () => {
    const profiles = useProfilesStore()
    const first = (await profiles.create('Sofi', 10, 'lumi'))!
    const second = (await profiles.create('Tomi', 9, 'zum'))!
    await profiles.select(first.id)
    const w = await taller()
    parallelLamps()
    await nextTick() // the bench sees the circuit and starts saving the find, which is not awaited here
    await profiles.select(second.id)
    await flushPromises()
    await until(() => false, 5)
    expect(await savedBadges(first.id)).toEqual(['parallel'])
    expect(await savedBadges(second.id)).toEqual([])
    expect([...profiles.found]).toEqual([])
    expect(toast(w)).toBeNull()
  })

  it('leaving the screen right away keeps the find saved', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    parallelLamps()
    await nextTick()
    w.unmount()
    await flushPromises()
    await until(() => false, 5)
    expect(await savedBadges(kid.id)).toEqual(['parallel'])
    expect(document.querySelector(TOAST)).toBeNull()
  })

  it('in a project nothing is awarded until the challenge is done, and then only for the kid\'s own rewiring', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const { w, store, bat, lamp, lamp2 } = await playW1P1ToDone()
    // The series pair that finished the challenge was built while guided: nothing is awarded for it.
    expect(w.find(TOAST).exists()).toBe(false)
    expect(await savedBadges(kid.id)).toEqual([])
    store.removeWire(store.doc.wires.find((x) => x.from === `${lamp}:b` || x.to === `${lamp}:b`)!.id)
    store.connect(`${lamp}:b`, `${bat}:b`)
    store.connect(`${lamp2}:a`, `${bat}:a`)
    await until(() => toast(w) !== null)
    expect(toast(w)).toBe('parallel')
    expect(await savedBadges(kid.id)).toEqual(['parallel'])
  })
})
