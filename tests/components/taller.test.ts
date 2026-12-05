import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { useRouter, useNuxtApp } from '#imports'
import { setActivePinia } from 'pinia'
import App from '~/app.vue'
import { useProfilesStore } from '~/stores/profiles'
import { useSandboxStore } from '~/stores/sandbox'
import { useWorkbenchStore } from '~/stores/workbench'
import { FREE_PLAY_TRAY } from '~/content/parts'
import { until } from './fixtures/until'

vi.mock('~/lib/sound', () => ({ playSound: () => {} }))
// Happy-dom has no Worker: solve on the spot, so the project player can reach its done banner.
vi.mock('~/composables/useSimulation', () => import('./fixtures/sync-simulation'))

type W = Awaited<ReturnType<typeof mountSuspended>>
const mounted: W[] = []

async function visit(path: string) {
  const router = useRouter()
  await router.push(path)
  const w = await mountSuspended(App, { route: path, attachTo: document.body })
  mounted.push(w)
  return w
}
async function taller(path = '/taller') {
  const w = await visit(path)
  await until(() => w.find('[data-taller][data-circuit]').exists() && w.findAll('[data-tray-item]').length > 0)
  return w
}
const shown = (w: W) => w.find('[data-taller]').attributes('data-circuit')
async function stored(profileId: string) {
  return (await useProfilesStore().store()).listCircuits(profileId)
}

// Real timers and real router navigations: give a loaded machine room (the autosave waits alone take seconds).
describe('Taller libre', { timeout: 20_000 }, () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })
  beforeEach(async () => {
    setActivePinia(useNuxtApp().$pinia as never)
    const profiles = useProfilesStore()
    await profiles.load()
    for (const p of [...profiles.profiles]) await profiles.remove(p.id)
  })
  afterEach(async () => {
    for (const m of mounted.splice(0)) m.unmount()
    await flushPromises()
  })

  it('without an active profile goes to the picker', async () => {
    const w = await visit('/taller')
    const router = useRouter()
    await until(() => router.currentRoute.value.path !== '/taller')
    expect(['/', '/bienvenida']).toContain(router.currentRoute.value.path)
    expect(w.find('[data-taller]').exists()).toBe(false)
  })

  it('the first visit starts "Mi circuito 1" on a workbench with every free-play part', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    const list = await stored(kid.id)
    expect(list.map((c) => c.name)).toEqual(['Mi circuito 1'])
    expect(shown(w)).toBe(list[0]!.id)
    // The address names the open circuit, so a reload comes back to it.
    await until(() => useRouter().currentRoute.value.query.c === list[0]!.id)
    expect(useRouter().currentRoute.value.query.c).toBe(list[0]!.id)
    expect(w.findAll('[data-tray-item]')).toHaveLength(FREE_PLAY_TRAY.length)
    expect(w.text()).toContain('Mi circuito 1')
  })

  it('opens the most recent circuit, or the one in ?c=, and ignores an unknown or another kid\'s id', async () => {
    const profiles = useProfilesStore()
    const other = (await profiles.create('Tomi', 9, 'zum'))!
    const sandbox = useSandboxStore()
    await sandbox.load(other.id)
    const theirs = await sandbox.newCircuit()
    const kid = (await profiles.create('Sofi', 10, 'lumi'))!
    await sandbox.load(kid.id)
    const older = await sandbox.newCircuit()
    await new Promise((r) => setTimeout(r, 5))
    const newer = await sandbox.newCircuit()

    let w = await taller()
    expect(shown(w)).toBe(newer)
    w.unmount()
    w = await taller(`/taller?c=${older}`)
    expect(shown(w)).toBe(older)
    w.unmount()
    w = await taller('/taller?c=nope')
    expect(shown(w)).toBe(newer)
    w.unmount()
    w = await taller(`/taller?c=${theirs}`)
    expect(shown(w)).toBe(newer)
  })

  for (const path of ['/Taller', '/TALLER/']) {
    it(`${path} opens the saved circuit on the bench, and an edit adds to it`, async () => {
      const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
      const sandbox = useSandboxStore()
      await sandbox.load(kid.id)
      const id = await sandbox.importDoc({
        parts: [
          { id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} },
          { id: 'z1', kind: 'buzzer', x: 200, y: 0, rotation: 0, params: {} },
        ],
        wires: [],
      }, 'Mi alarma')
      useWorkbenchStore().loadDoc({ parts: [], wires: [] }) // a fresh load: an empty bench
      const w = await visit(`${path}?c=${id}`)
      await until(() => w.find('[data-taller][data-circuit]').exists() && w.findAll('[data-part-id]').length === 2)
      expect(shown(w)).toBe(id)
      expect(w.findAll('[data-part-id]')).toHaveLength(2)
      useWorkbenchStore().addPart('led', 400, 0)
      await useSandboxStore().flush()
      await new Promise((r) => setTimeout(r, 1200))
      expect((await stored(kid.id)).find((c) => c.id === id)!.doc.parts.map((p) => p.kind)).toEqual(['lamp', 'buzzer', 'led'])
    })
  }

  it('an edit followed by leaving at 200 ms is saved (Review Focus 4)', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    const id = shown(w)
    useWorkbenchStore().addPart('lamp', 300, 300)
    await new Promise((r) => setTimeout(r, 200))
    w.unmount()
    mounted.splice(mounted.indexOf(w), 1)
    await flushPromises()
    const c = (await stored(kid.id)).find((x) => x.id === id)!
    expect(c.doc.parts.map((p) => p.kind)).toEqual(['lamp'])
  })

  it('hiding the page or closing the tab saves the last edit at once', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    const id = shown(w)
    const doc = async () => (await stored(kid.id)).find((x) => x.id === id)!.doc
    useWorkbenchStore().addPart('lamp', 300, 300)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect((await doc()).parts).toHaveLength(1)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    useWorkbenchStore().addPart('led', 500, 300)
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
    expect((await doc()).parts).toHaveLength(2)
  })

  it('leaving while it is still loading leaves no autosave behind: later bench changes never reach a circuit', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const sandbox = useSandboxStore()
    await sandbox.load(kid.id)
    const id = await sandbox.newCircuit()
    const st = await useProfilesStore().store()
    const real = st.listCircuits.bind(st)
    const slow = vi.spyOn(st, 'listCircuits').mockImplementation(async (p) => {
      await new Promise((r) => setTimeout(r, 150))
      return real(p)
    })
    const w = await visit('/taller')
    w.unmount()
    mounted.splice(mounted.indexOf(w), 1)
    await new Promise((r) => setTimeout(r, 300)) // the load finishes after the page is gone
    await flushPromises()
    slow.mockRestore()
    const bench = useWorkbenchStore()
    bench.loadDoc({ parts: [], wires: [] }) // what the next page (a project) does
    bench.addPart('lamp', 300, 300)
    await new Promise((r) => setTimeout(r, 2000))
    await flushPromises()
    const list = await stored(kid.id)
    expect(list.map((c) => c.id)).toEqual([id])
    expect(list[0]!.doc.parts).toHaveLength(0)
  })

  it('a new circuit that finishes after the kid left does not load onto the bench', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const st = await useProfilesStore().store()
    const real = st.saveCircuit.bind(st)
    const slow = vi.spyOn(st, 'saveCircuit').mockImplementation(async (c) => {
      await new Promise((r) => setTimeout(r, 150))
      await real(c)
    })
    const w = await visit('/taller')
    await until(() => slow.mock.calls.length > 0)
    w.unmount()
    mounted.splice(mounted.indexOf(w), 1)
    const bench = useWorkbenchStore()
    bench.loadDoc({ parts: [{ id: 'p1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} }], wires: [] })
    await new Promise((r) => setTimeout(r, 300))
    await flushPromises()
    slow.mockRestore()
    expect(bench.doc.parts.map((p) => p.id)).toEqual(['p1'])
    bench.addPart('led', 300, 300)
    await new Promise((r) => setTimeout(r, 1500))
    await flushPromises()
    expect((await stored(kid.id)).every((c) => c.doc.parts.length === 0)).toBe(true)
  })

  it('a leave that gets cancelled after the leave guard keeps autosave and tab-close saving on', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    const id = shown(w)
    const router = useRouter()
    const off = router.beforeResolve((to) => (to.path === '/mapa' ? false : true))
    try {
      void router.push('/mapa')
      await new Promise((r) => setTimeout(r, 200))
      await flushPromises()
      expect(router.currentRoute.value.path).toBe('/taller')
      useWorkbenchStore().addPart('lamp', 300, 300)
      await new Promise((r) => setTimeout(r, 1200))
      await flushPromises()
      expect((await stored(kid.id)).find((c) => c.id === id)!.doc.parts).toHaveLength(1)
      useWorkbenchStore().addPart('led', 500, 300)
      window.dispatchEvent(new Event('pagehide'))
      await flushPromises()
      expect((await stored(kid.id)).find((c) => c.id === id)!.doc.parts).toHaveLength(2)
    } finally {
      off()
    }
  })

  it('an edit made while a slow leave is still pending is saved to the open circuit', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    const id = shown(w)
    const router = useRouter()
    const off = router.beforeResolve(async (to) => {
      if (to.path === '/mapa') await new Promise((r) => setTimeout(r, 400))
      return true
    })
    try {
      void router.push('/mapa')
      await new Promise((r) => setTimeout(r, 50))
      expect(router.currentRoute.value.path).toBe('/taller')
      useWorkbenchStore().addPart('lamp', 300, 300)
      await until(() => router.currentRoute.value.path === '/mapa')
      await until(() => !w.find('[data-taller]').exists())
      await new Promise((r) => setTimeout(r, 1200))
      await flushPromises()
      expect((await stored(kid.id)).find((c) => c.id === id)!.doc.parts.map((p) => p.kind)).toEqual(['lamp'])
    } finally {
      off()
    }
  })

  it('once the leave is confirmed, the next page\'s bench is never recorded, even before this page unmounts', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    const id = shown(w)
    useWorkbenchStore().addPart('lamp', 300, 300)
    await useSandboxStore().flush()
    const router = useRouter()
    // Runs right after the route is confirmed, before the old page is torn down.
    const off = router.afterEach((to) => {
      if (to.path !== '/mapa') return
      const bench = useWorkbenchStore()
      bench.loadDoc({ parts: [], wires: [] })
      bench.addPart('led', 100, 100)
      bench.addPart('motor', 200, 100)
    })
    try {
      void router.push('/mapa')
      await until(() => router.currentRoute.value.path === '/mapa')
      expect(router.currentRoute.value.path).toBe('/mapa')
      await new Promise((r) => setTimeout(r, 1500))
      await flushPromises()
      expect((await stored(kid.id)).find((c) => c.id === id)!.doc.parts.map((p) => p.kind)).toEqual(['lamp'])
    } finally {
      off()
    }
  })

  it('autosaves after a second and says "Guardado"', async () => {
    // This file's storage is memory only: let it say it persists, as IndexedDB would.
    const st = await useProfilesStore().store()
    st.persistent = true
    try {
      const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
      const w = await taller()
      expect(w.find('[data-saved]').exists()).toBe(false)
      useWorkbenchStore().addPart('lamp', 300, 300)
      await until(() => w.find('[data-saved]').exists())
      expect(w.find('[data-saved]').text()).toBe('Guardado')
      expect((await stored(kid.id))[0]!.doc.parts).toHaveLength(1)
    } finally {
      st.persistent = false
    }
  })

  it('never says "Guardado" when storage is not persistent', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    const before = useSandboxStore().savedAt
    useWorkbenchStore().addPart('lamp', 300, 300)
    await until(() => useSandboxStore().savedAt !== before)
    await flushPromises()
    expect((await stored(kid.id))[0]!.doc.parts).toHaveLength(1)
    expect(w.find('[data-saved]').exists()).toBe(false)
    expect(w.find('[data-notice="not-saved"]').exists()).toBe(true)
  })

  it('shows the not-saved notice when storage is not persistent', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    const w = await taller()
    expect(w.find('[data-notice="not-saved"]').text()).toBe('Tu progreso no se guardará en este dispositivo.')
  })

  it('"Mis circuitos" lists every circuit with a thumbnail, and a tap opens one', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const sandbox = useSandboxStore()
    await sandbox.load(kid.id)
    const first = await sandbox.newCircuit()
    useWorkbenchStore().loadDoc({ parts: [{ id: 'l1', kind: 'lamp', x: 0, y: 0, rotation: 0, params: {} }], wires: [] })
    await sandbox.importDoc(useWorkbenchStore().doc, 'Mi lámpara')
    await new Promise((r) => setTimeout(r, 5))
    await sandbox.newCircuit()
    const w = await taller()
    await w.find('[data-action="my-circuits"]').trigger('click')
    await flushPromises()
    const sheet = w.find('[data-sheet="circuits"]')
    expect(sheet.exists()).toBe(true)
    const items = sheet.findAll('[data-circuit-item]')
    expect(items).toHaveLength(3)
    expect(items.every((i) => i.find('[data-thumb] svg').exists())).toBe(true)
    const lamp = items.find((i) => i.text().includes('Mi lámpara'))!
    expect(lamp.findAll('[data-thumb] [data-thumb-part]')).toHaveLength(1)
    await sheet.find(`[data-circuit-item="${first}"] [data-action="open"]`).trigger('click')
    await until(() => shown(w) === first)
    expect(shown(w)).toBe(first)
    expect(w.find('[data-sheet="circuits"]').exists()).toBe(false)
  })

  it('opening "Mis circuitos" saves first, so the open circuit\'s picture shows the latest edit', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    useWorkbenchStore().addPart('motor', 300, 300)
    await w.find('[data-action="my-circuits"]').trigger('click')
    await until(() => w.findAll('[data-circuit-item] [data-thumb-part]').length === 1)
    expect(w.findAll('[data-circuit-item] [data-thumb-part]')).toHaveLength(1)
    expect((await stored(kid.id))[0]!.doc.parts).toHaveLength(1)
  })

  it('"Nuevo circuito" starts Mi circuito 2', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    const w = await taller()
    const before = shown(w)
    await w.find('[data-action="new-circuit"]').trigger('click')
    await until(() => shown(w) !== before)
    expect(w.text()).toContain('Mi circuito 2')
  })

  it('rename from the sheet keeps the sanitizeName rules', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const w = await taller()
    await w.find('[data-action="my-circuits"]').trigger('click')
    await flushPromises()
    await w.find('[data-circuit-item] [data-action="rename"]').trigger('click')
    const input = w.find('[data-rename-input]')
    await input.setValue('  Mi   cohete ')
    await w.find('[data-rename-form]').trigger('submit')
    await until(() => w.text().includes('Mi cohete'))
    expect((await stored(kid.id))[0]!.name).toBe('Mi cohete')
  })

  it('delete asks for confirmation first', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
    const sandbox = useSandboxStore()
    await sandbox.load(kid.id)
    const doomed = await sandbox.newCircuit()
    await new Promise((r) => setTimeout(r, 5))
    const kept = await sandbox.newCircuit()
    const w = await taller()
    await w.find('[data-action="my-circuits"]').trigger('click')
    await flushPromises()
    await w.find(`[data-circuit-item="${doomed}"] [data-action="delete"]`).trigger('click')
    await flushPromises()
    const dialog = () => document.querySelector('dialog[open]')
    expect(dialog()?.textContent).toContain('¿Borrar «Mi circuito 1»?')
    expect((await stored(kid.id)).map((c) => c.id)).toContain(doomed)
    // Cancel keeps it.
    ;(dialog()!.querySelectorAll('button')[0] as HTMLButtonElement).click()
    await flushPromises()
    expect(dialog()).toBeNull()
    expect((await stored(kid.id)).map((c) => c.id)).toContain(doomed)
    // Confirm deletes it.
    await w.find(`[data-circuit-item="${doomed}"] [data-action="delete"]`).trigger('click')
    await flushPromises()
    ;(document.querySelector('[data-testid="remove-confirm"]') as HTMLButtonElement).click()
    await until(() => !w.find(`[data-circuit-item="${doomed}"]`).exists())
    expect((await stored(kid.id)).map((c) => c.id)).toEqual([kept])
  })

  it('"Llévalo al taller libre" on the done banner opens /taller?c=<new id> holding the project\'s circuit', async () => {
    const kid = (await useProfilesStore().create('Sofi', 10, 'lumi'))!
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
    const lamp2 = store.addPart('lamp', 650, 500)
    store.removeWire(store.doc.wires.find((x) => x.from === `${lamp}:b` || x.to === `${lamp}:b`)!.id)
    store.connect(`${lamp}:b`, `${lamp2}:a`)
    store.connect(`${lamp2}:b`, `${bat}:b`)
    await until(() => phase() === 'done')
    const built = JSON.parse(JSON.stringify(store.doc))
    const btn = w.find('[data-done] [data-action="workshop"]')
    expect(btn.text()).toBe('Llévalo al taller libre')
    await btn.trigger('click')
    const router = useRouter()
    await until(() => router.currentRoute.value.path === '/taller' && w.find('[data-taller][data-circuit]').exists())
    const list = await stored(kid.id)
    expect(list).toHaveLength(1)
    expect(list[0]!.name).toBe('Circuito de ¡Prende el…')
    expect(router.currentRoute.value.query.c).toBe(list[0]!.id)
    expect(shown(w)).toBe(list[0]!.id)
    expect(store.doc).toEqual(built)
  })

  it('"Llévalo al taller libre" that cannot save shows the not-saved notice and stays, with no unhandled rejection', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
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
    const lamp2 = store.addPart('lamp', 650, 500)
    store.removeWire(store.doc.wires.find((x) => x.from === `${lamp}:b` || x.to === `${lamp}:b`)!.id)
    store.connect(`${lamp}:b`, `${lamp2}:a`)
    store.connect(`${lamp2}:b`, `${bat}:b`)
    await until(() => phase() === 'done')
    const failing = vi.spyOn(useSandboxStore(), 'importDoc').mockRejectedValue(new Error('no profile for the sandbox'))
    const rejections: unknown[] = []
    const onRejection = (e: unknown) => { rejections.push(e) }
    process.on('unhandledRejection', onRejection)
    try {
      expect(w.find('[data-notice="not-saved"]').exists()).toBe(false)
      await w.find('[data-done] [data-action="workshop"]').trigger('click')
      await until(() => w.find('[data-notice="not-saved"]').exists())
      expect(w.find('[data-notice="not-saved"]').text()).toBe('Tu progreso no se guardará en este dispositivo.')
      await new Promise((r) => setTimeout(r, 50))
      expect(rejections).toEqual([])
      expect(useRouter().currentRoute.value.path).toBe('/proyecto/w1-p1')
    } finally {
      process.off('unhandledRejection', onRejection)
      failing.mockRestore()
    }
  })
})
