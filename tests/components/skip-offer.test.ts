import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useRouter, useNuxtApp } from '#imports'
import { setActivePinia } from 'pinia'
import { readFileSync } from 'node:fs'
import App from '~/app.vue'
import { useProfilesStore } from '~/stores/profiles'
import { until } from './fixtures/until'

const load = (l: string) => JSON.parse(readFileSync(`locales/${l}.json`, 'utf8'))
const es = load('es'), en = load('en')

describe('map.skip strings', () => {
  it('has the same five keys in both languages, none empty', () => {
    const keys = ['back', 'body', 'no', 'title', 'yes']
    expect(Object.keys(es.map.skip).sort()).toEqual(keys)
    expect(Object.keys(en.map.skip).sort()).toEqual(keys)
    for (const k of keys) {
      expect(es.map.skip[k]).toBeTruthy()
      expect(en.map.skip[k]).toBeTruthy()
    }
    expect(es.map.skip.yes).toBe('Sí, empezar en el Mundo 2')
    expect(es.map.skip.no).toBe('No, empiezo desde el principio')
    expect(es.map.skip.back).toBe('Volver al Mundo 1')
    expect(`${es.map.skip.title} ${es.map.skip.body}`).toBe('¿Ya sabes esto? Si ya conoces pilas, bombillas e interruptores, puedes empezar en el Mundo 2.')
  })
})

describe('the skip offer on the map', () => {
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
    await router.push('/mapa')
    const w = await mountSuspended(App, { route: '/mapa', attachTo: document.body })
    await until(() => w.findAll('[data-node]').length === 17)
    return w
  }
  const recommended = (w: Awaited<ReturnType<typeof open>>) => w.find('[data-recommended="true"]').attributes('data-node')

  it('shows for an 11-year-old with no stars: a labelled region with two big, focusable buttons', async () => {
    await useProfilesStore().create('Sofi', 11, 'lumi')
    const w = await open()
    const offer = w.find('[data-skip-offer]')
    expect(offer.exists()).toBe(true)
    expect(offer.attributes('role')).toBe('region')
    expect(offer.attributes('aria-label')).toBe('¿Ya sabes esto?')
    expect(offer.text()).toContain('puedes empezar en el Mundo 2')
    for (const b of ['yes', 'no']) {
      const btn = offer.find(`[data-skip="${b}"]`)
      expect(btn.element.tagName).toBe('BUTTON')
      expect(btn.attributes('type')).toBe('button')
      expect(btn.classes()).toContain('min-h-12')
      expect(btn.classes()).toContain('w-full')
    }
    expect(w.find('[data-action="back-to-world-1"]').exists()).toBe(false)
    expect(recommended(w)).toBe('w1-p1')
    w.unmount()
  })

  it('does not show for a 10-year-old, nor for an 11-year-old with a World 1 star', async () => {
    await useProfilesStore().create('Tino', 10, 'lumi')
    let w = await open()
    expect(w.find('[data-skip-offer]').exists()).toBe(false)
    w.unmount()
    const s = useProfilesStore()
    await s.remove(s.profiles[0]!.id)
    await s.create('Sofi', 11, 'lumi')
    await s.recordProject('w1-p1', 1, 0)
    w = await open()
    expect(w.find('[data-skip-offer]').exists()).toBe(false)
    w.unmount()
  })

  it('yes: hides the banner, moves the recommendation to World 2, shows the way back; writes no stars', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 11, 'lumi')
    const w = await open()
    await w.find('[data-skip="yes"]').trigger('click')
    await until(() => !w.find('[data-skip-offer]').exists())
    expect(w.find('[data-skip-offer]').exists()).toBe(false)
    expect(recommended(w)).toBe('w2-p1')
    expect(s.world1Choice).toBe('skip')
    expect(s.progress!.projects).toEqual({})
    expect(w.find('[data-node="w1-p1"]').attributes('data-stars')).toBe('0')
    expect(w.find('[data-node="w1-p1"]').attributes('href')).toBe('/proyecto/w1-p1')
    // The way back puts World 1 first again and goes away.
    await w.find('[data-action="back-to-world-1"]').trigger('click')
    await until(() => !w.find('[data-action="back-to-world-1"]').exists())
    expect(w.find('[data-action="back-to-world-1"]').exists()).toBe(false)
    expect(recommended(w)).toBe('w1-p1')
    expect(w.find('[data-skip-offer]').exists()).toBe(false)
    expect(s.world1Choice).toBe('start')
    w.unmount()
  })

  it('no: hides the banner, keeps World 1 first and shows no way-back link', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 12, 'lumi')
    const w = await open()
    await w.find('[data-skip="no"]').trigger('click')
    await until(() => !w.find('[data-skip-offer]').exists())
    expect(w.find('[data-skip-offer]').exists()).toBe(false)
    expect(recommended(w)).toBe('w1-p1')
    expect(w.find('[data-action="back-to-world-1"]').exists()).toBe(false)
    w.unmount()
  })

  it('two profiles keep separate choices', async () => {
    const s = useProfilesStore()
    const a = await s.create('Ana', 11, 'lumi')
    await s.chooseWorld1('skip')
    const b = await s.create('Beto', 12, 'chispa')
    let w = await open()
    expect(w.find('[data-skip-offer]').exists()).toBe(true)
    expect(recommended(w)).toBe('w1-p1')
    w.unmount()
    await s.select(a!.id)
    w = await open()
    expect(w.find('[data-skip-offer]').exists()).toBe(false)
    expect(recommended(w)).toBe('w2-p1')
    expect(w.find('[data-action="back-to-world-1"]').exists()).toBe(true)
    await s.select(b!.id)
    w.unmount()
  })

  const focused = () => document.activeElement?.getAttribute('data-node')

  it('focus follows the answer: yes and no land on the recommended node, back on the first World 1 node', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 11, 'lumi')
    let w = await open()
    await w.find('[data-skip="yes"]').trigger('click')
    await until(() => focused() === 'w2-p1')
    expect(focused()).toBe('w2-p1')
    await w.find('[data-action="back-to-world-1"]').trigger('click')
    await until(() => focused() === 'w1-p1')
    expect(focused()).toBe('w1-p1')
    w.unmount()
    // A fresh kid answering no.
    await s.remove(s.profiles[0]!.id)
    await s.create('Beto', 12, 'lumi')
    w = await open()
    await w.find('[data-skip="no"]').trigger('click')
    await until(() => focused() === 'w1-p1')
    expect(focused()).toBe('w1-p1')
    w.unmount()
  })

  it('a 10-year-old with skip already stored sees no offer but does get the way back (the link depends on the choice, not the age)', async () => {
    const s = useProfilesStore()
    await s.create('Tino', 10, 'lumi')
    await s.chooseWorld1('skip')
    const w = await open()
    expect(w.find('[data-skip-offer]').exists()).toBe(false)
    expect(recommended(w)).toBe('w2-p1')
    expect(w.find('[data-action="back-to-world-1"]').exists()).toBe(true)
    w.unmount()
  })

  it('after yes, finishing World 2 projects moves the recommendation along World 2, and a reload keeps it', async () => {
    const s = useProfilesStore()
    const a = await s.create('Sofi', 11, 'lumi')
    let w = await open()
    await w.find('[data-skip="yes"]').trigger('click')
    await until(() => recommended(w) === 'w2-p1')
    await s.recordProject('w2-p1', 2, 0)
    await s.recordProject('w2-p2', 3, 0)
    await until(() => recommended(w) === 'w2-p3')
    expect(recommended(w)).toBe('w2-p3')
    w.unmount()
    await s.reload()
    await s.select(a!.id)
    w = await open()
    expect(recommended(w)).toBe('w2-p3')
    expect(w.find('[data-action="back-to-world-1"]').exists()).toBe(true)
    w.unmount()
  })
})
