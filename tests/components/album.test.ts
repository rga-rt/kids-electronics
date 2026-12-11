import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useRouter, useNuxtApp } from '#imports'
import { setActivePinia } from 'pinia'
import App from '~/app.vue'
import { DISCOVERIES, DISCOVERY_IDS } from '~/content/discoveries'
import { useProfilesStore } from '~/stores/profiles'
import { until } from './fixtures/until'

vi.mock('~/composables/useSimulation', async () => {
  const { createSimulation } = await vi.importActual<typeof import('~/composables/useSimulation')>('~/composables/useSimulation')
  return { useSimulation: () => createSimulation(() => {}) }
})

describe('the discovery album', () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })
  beforeEach(async () => {
    setActivePinia(useNuxtApp().$pinia as never)
    const store = useProfilesStore()
    await store.load()
    for (const p of [...store.profiles]) await store.remove(p.id)
  })

  async function open() {
    const router = useRouter()
    await router.push('/descubrimientos')
    const w = await mountSuspended(App, { route: '/descubrimientos' })
    await until(() => w.findAll('[data-discovery]').length === DISCOVERY_IDS.length)
    return w
  }

  it('without an active profile goes to /', async () => {
    const router = useRouter()
    await router.push('/descubrimientos')
    const w = await mountSuspended(App, { route: '/descubrimientos' })
    await until(() => router.currentRoute.value.path !== '/descubrimientos')
    expect(['/', '/bienvenida']).toContain(router.currentRoute.value.path)
    w.unmount()
  })

  it('shows twelve cards in order; found ones tell the story, the rest only a riddle', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    await useProfilesStore().discover('reversed')
    const w = await open()
    expect(w.find('h2').text()).toBe('Mis descubrimientos')
    expect(w.findAll('[data-discovery]').map((c) => c.attributes('data-discovery'))).toEqual(DISCOVERY_IDS)
    expect(w.find('ul').element.tagName).toBe('UL')
    const found = w.find('[data-discovery="reversed"]')
    expect(found.attributes('data-found')).toBe('true')
    expect(found.find('[data-discovery-icon]').exists()).toBe(true)
    expect(found.text()).toContain('Al revés')
    expect(found.text()).toContain('Pusiste un LED al revés')
    expect(found.text()).toContain('Encontrado')
    const unfound = DISCOVERIES.find((d) => d.id === 'pop')!
    const card = w.find('[data-discovery="pop"]')
    expect(card.attributes('data-found')).toBe('false')
    expect(card.text()).toContain(unfound.riddle.es)
    expect(card.text()).toContain('?')
    expect(card.text()).toContain('Sin encontrar')
    expect(card.find('[data-discovery-icon]').exists()).toBe(false)
    // The name of a badge not found yet is nowhere in the page (text, labels, titles, alt).
    for (const d of DISCOVERIES.filter((x) => x.id !== 'reversed')) {
      expect(w.find(`[data-discovery="${d.id}"]`).html()).not.toContain(d.name.es)
      expect(w.find(`[data-discovery="${d.id}"]`).html()).not.toContain(d.name.en)
    }
    w.unmount()
  })

  it('the back button returns to the map', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    const w = await open()
    await w.find('[data-action="back"]').trigger('click')
    await until(() => useRouter().currentRoute.value.path === '/mapa')
    w.unmount()
  })

  it('the map button shows the count and opens the album', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    await useProfilesStore().discover('pop')
    const router = useRouter()
    await router.push('/mapa')
    const w = await mountSuspended(App, { route: '/mapa' })
    await until(() => w.find('[data-action="discoveries"]').exists())
    const b = w.find('[data-action="discoveries"]')
    expect(b.text()).toBe('1 / 12')
    expect(b.attributes('href')).toBe('/descubrimientos')
    expect(b.element.closest('header')).not.toBeNull()
    await b.trigger('click')
    await until(() => router.currentRoute.value.path === '/descubrimientos')
    w.unmount()
  })
})
