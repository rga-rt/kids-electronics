import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useRouter, useNuxtApp } from '#imports'
import { setActivePinia } from 'pinia'
import { readFileSync } from 'node:fs'
import App from '~/app.vue'
import { DISCOVERIES, DISCOVERY_IDS } from '~/content/discoveries'
import { useProfilesStore } from '~/stores/profiles'
import { until } from './fixtures/until'

vi.mock('~/composables/useSimulation', async () => {
  const { createSimulation } = await vi.importActual<typeof import('~/composables/useSimulation')>('~/composables/useSimulation')
  return { useSimulation: () => createSimulation(() => {}) }
})

// Read as plain JSON: importing it would hand back the i18n plugin's compiled messages.
const load = (l: string) => JSON.parse(readFileSync(`locales/${l}.json`, 'utf8'))
const es = load('es'), en = load('en')

describe('locale strings', () => {
  it.each([[es, 'Botón', 'Multímetro', 'Mis descubrimientos {n} / {total}'], [en, 'Button', 'Multimeter', 'My discoveries {n} / {total}']] as const)('parts.button, meter.button and album.button', (m, parts, meter, album) => {
    expect(m.parts.button).toBe(parts)
    expect(m.meter.button).toBe(meter)
    expect(m.album.button).toBe(album)
  })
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

  it('shows thirteen cards in order; found ones tell the story, the rest only a riddle', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    await useProfilesStore().discover('reversed')
    const w = await open()
    expect(w.find('main h2').text()).toBe('Mis descubrimientos')
    expect(w.find('[data-album-count]').text()).toBe('1 / 14')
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

  it('English: an unfound card holds neither name', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    const w = await open()
    ;(useNuxtApp().$i18n as unknown as { locale: { value: string } }).locale.value = 'en'
    await until(() => w.find('main h2').text() === 'My discoveries')
    for (const d of DISCOVERIES) {
      const html = w.find(`[data-discovery="${d.id}"]`).html()
      expect(html).toContain(d.riddle.en)
      expect(html).not.toContain(d.name.en)
      expect(html).not.toContain(d.name.es)
    }
    ;(useNuxtApp().$i18n as unknown as { locale: { value: string } }).locale.value = 'es'
    w.unmount()
  })

  it('saved ids this release does not know are ignored', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    await useProfilesStore().discover('pop')
    const store = useProfilesStore()
    store.progress!.badges = { ...store.progress!.badges, ghost: 1 } as never
    const w = await open()
    expect(w.findAll('[data-discovery]')).toHaveLength(14)
    expect(w.findAll('[data-found="true"]')).toHaveLength(1)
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
    expect(b.text()).toBe('1 / 14')
    expect(b.attributes('aria-label')).toBe('Mis descubrimientos 1 / 14')
    expect(b.attributes('href')).toBe('/descubrimientos')
    expect(b.element.closest('header')).not.toBeNull()
    await b.trigger('click')
    await until(() => router.currentRoute.value.path === '/descubrimientos')
    w.unmount()
  })
})
