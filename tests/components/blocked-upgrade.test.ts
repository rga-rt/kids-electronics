// A Release 0 tab left open holds IndexedDB v1 and never lets go: the 1a upgrade to v2 is blocked.
// The app must wait behind one full-screen message (no memory fallback, no trip to /bienvenida where a
// kid could make a throwaway profile), then load the kid's profiles as soon as the old tab closes.
import 'fake-indexeddb/auto'
import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { openDB, type IDBPDatabase } from 'idb'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { useRouter } from '#imports'
import App from '~/app.vue'
import { useProfilesStore } from '~/stores/profiles'
import { until } from './fixtures/until'

let oldTab: IDBPDatabase
const mounted: Array<{ unmount(): void }> = []

describe('upgrade blocked by a Release 0 tab', { timeout: 15_000 }, () => {
  beforeAll(async () => {
    ;(globalThis as { indexedDB?: unknown }).indexedDB = new IDBFactory()
    oldTab = await openDB('chispa', 1, {
      upgrade(d) {
        d.createObjectStore('profiles', { keyPath: 'id' })
        d.createObjectStore('progress', { keyPath: 'profileId' })
      },
    })
    await oldTab.put('profiles', { id: 'old', name: 'Ana', age: 9, avatar: 'zum', muted: false, createdAt: 1 })
  })
  afterEach(async () => {
    for (const m of mounted.splice(0)) m.unmount()
    await flushPromises()
  })

  it('waits behind the "close the other tabs" message, then shows the kid on the picker', async () => {
    const router = useRouter()
    await router.push('/')
    const w = await mountSuspended(App, { route: '/', attachTo: document.body })
    mounted.push(w)

    // Before the 2.5 s gate: nothing yet, no message.
    await new Promise((r) => setTimeout(r, 1000))
    expect(w.find('[data-blocked]').exists()).toBe(false)

    await until(() => w.find('[data-blocked]').exists(), 150)
    const message = w.find('[data-blocked]')
    expect(message.find('h2').text()).toBe('¡Chispa ya está abierta!')
    expect(message.text()).toContain('Cierra Chispa en las otras ventanas y pestañas (también la app instalada).')
    expect(router.currentRoute.value.path).toBe('/')
    expect(useProfilesStore().profiles).toEqual([])

    oldTab.close()
    await until(() => !w.find('[data-blocked]').exists() && w.text().includes('Ana'))
    expect(w.find('[data-blocked]').exists()).toBe(false)
    expect(router.currentRoute.value.path).toBe('/')
    expect(w.text()).toContain('Ana')
    expect(useProfilesStore().storageOk).toBe(true)
  })
})
