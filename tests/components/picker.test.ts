import { describe, it, expect, beforeEach } from 'vitest'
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
    // happy-dom has no IndexedDB, so storage is in memory.
    expect(w.text()).toContain('Tu progreso no se guardará en este dispositivo.')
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
    expect(w.find('[role="dialog"]').exists()).toBe(true)
    expect(store.profiles).toHaveLength(2)
    await w.find('[data-testid="remove-confirm"]').trigger('click')
    await until(() => store.profiles.length === 1)
    expect(store.profiles).toHaveLength(1)
    w.unmount()
  })
})
