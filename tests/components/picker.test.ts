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

describe('profile picker', () => {
  // Force IndexedDB to fail explicitly, before the store first opens storage.
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })

  beforeEach(async () => {
    setActivePinia(useNuxtApp().$pinia as never)
    const store = useProfilesStore()
    await store.load()
    for (const p of [...store.profiles]) await store.remove(p.id)
  })

  it('redirects to /bienvenida when there are no profiles', async () => {
    const router = useRouter()
    await router.push('/')
    const w = await mountSuspended(App, { route: '/' })
    await until(() => router.currentRoute.value.path === '/bienvenida')
    expect(router.currentRoute.value.path).toBe('/bienvenida')
    w.unmount()
  })

  it('lists profiles and shows the not-saved notice when storage is not persistent', async () => {
    const store = useProfilesStore()
    await store.create('Sofi', 10, 'lumi')
    await store.create('Leo', 12, 'robi')
    const router = useRouter()
    await router.push('/')
    const w = await mountSuspended(App, { route: '/' })
    await until(() => w.text().includes('Leo'))
    expect(w.text()).toContain('¿Quién va a jugar?')
    expect(w.text()).toContain('Sofi')
    expect(w.text()).toContain('Leo')
    expect(store.storageOk).toBe(false)
    expect(w.text()).toContain('Tu progreso no se guardará en este dispositivo.')
    w.unmount()
  })

  it('hides the notice when storage is persistent', async () => {
    const store = useProfilesStore()
    await store.create('Sofi', 10, 'lumi')
    const router = useRouter()
    await router.push('/')
    const w = await mountSuspended(App, { route: '/' })
    await until(() => w.text().includes('Sofi'))
    store.storageOk = true
    await flushPromises()
    expect(w.text()).not.toContain('Tu progreso no se guardará')
    w.unmount()
  })

  it('removes a profile only after confirming in the in-app dialog', async () => {
    const store = useProfilesStore()
    await store.create('Sofi', 10, 'lumi')
    await store.create('Leo', 12, 'robi')
    const router = useRouter()
    await router.push('/')
    const w = await mountSuspended(App, { route: '/' })
    await until(() => w.text().includes('Leo'))
    await w.find('[data-remove]').trigger('click')
    expect(w.find('dialog').exists()).toBe(true)
    expect(store.profiles).toHaveLength(2)
    await w.find('[data-testid="remove-confirm"]').trigger('click')
    await until(() => store.profiles.length === 1)
    expect(store.profiles).toHaveLength(1)
    w.unmount()
  })

  it('has the language switch: 44 px or more, labelled, and it switches the picker and <html lang>', async () => {
    const store = useProfilesStore()
    await store.create('Sofi', 10, 'lumi')
    const router = useRouter()
    await router.push('/')
    const w = await mountSuspended(App, { route: '/' })
    await until(() => w.text().includes('Sofi'))
    await until(() => document.documentElement.lang === 'es-419')
    expect(document.documentElement.lang).toBe('es-419')
    const btn = w.find('[data-action="language"]')
    expect(btn.classes()).toContain('size-12')
    expect(btn.attributes('aria-label')).toBe('Cambiar a inglés')
    await btn.trigger('click')
    await until(() => w.text().includes('Who'))
    expect(w.text()).toContain('Who is playing?')
    await until(() => document.documentElement.lang === 'en')
    expect(document.documentElement.lang).toBe('en')
    await w.find('[data-action="language"]').trigger('click')
    await until(() => w.text().includes('¿Quién va a jugar?'))
    expect(w.text()).toContain('¿Quién va a jugar?')
    w.unmount()
  })
})
