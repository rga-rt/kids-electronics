import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { useRouter, useNuxtApp } from '#imports'
import { setActivePinia } from 'pinia'
import App from '~/app.vue'
import { useProfilesStore } from '~/stores/profiles'

async function until(fn: () => boolean) {
  for (let i = 0; i < 60 && !fn(); i++) {
    await new Promise((r) => setTimeout(r, 20))
    await flushPromises()
  }
}

describe('route guards', () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })
  beforeEach(async () => {
    setActivePinia(useNuxtApp().$pinia as never)
    const store = useProfilesStore()
    await store.load()
    for (const p of [...store.profiles]) await store.remove(p.id)
  })

  it('/proyecto/w1-p1 without an active profile goes to /', async () => {
    const router = useRouter()
    await router.push('/proyecto/w1-p1')
    const w = await mountSuspended(App, { route: '/proyecto/w1-p1' })
    await until(() => router.currentRoute.value.path !== '/proyecto/w1-p1')
    expect(['/', '/bienvenida']).toContain(router.currentRoute.value.path)
    w.unmount()
  })

  it('an unknown project id goes to /mapa', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    const router = useRouter()
    await router.push('/proyecto/w9-p9')
    const w = await mountSuspended(App, { route: '/proyecto/w9-p9' })
    await until(() => router.currentRoute.value.path === '/mapa')
    expect(router.currentRoute.value.path).toBe('/mapa')
    w.unmount()
  })

  it('the map shows five project nodes for the active profile', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    const router = useRouter()
    await router.push('/mapa')
    const w = await mountSuspended(App, { route: '/mapa' })
    await until(() => w.findAll('[data-node]').length === 5)
    expect(w.findAll('[data-node]')).toHaveLength(5)
    expect(w.find('[data-node="w1-p1"]').attributes('data-recommended')).toBe('true')
    w.unmount()
  })
})
