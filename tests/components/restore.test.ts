import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useRouter, useNuxtApp } from '#imports'
import { setActivePinia } from 'pinia'
import App from '~/app.vue'
import { ALL_PROJECTS } from '~/content/worlds'
import { DISCOVERY_IDS } from '~/content/discoveries'
import { backupLink, encodeBackup } from '~/lib/backup'
import { useProfilesStore } from '~/stores/profiles'
import { until } from './fixtures/until'

const profile = { id: 'rem-1', name: 'Sofi', age: 9, avatar: 'lumi' as const, muted: false, createdAt: 1 }
const projects: Record<string, { stars: 0 | 1 | 2 | 3; hintsUsed: number; completedAt: number }> = Object.fromEntries(ALL_PROJECTS.slice(0, 6).map((p) => [p.id, { stars: 2, hintsUsed: 0, completedAt: 5 }]))
projects[ALL_PROJECTS[6]!.id] = { stars: 0, hintsUsed: 0, completedAt: 5 } // seen, not finished: not counted
const badges = Object.fromEntries(DISCOVERY_IDS.slice(0, 3).map((id) => [id, 7]))
const CODE = encodeBackup(profile, { profileId: 'rem-1', projects, badges })
const bad = (reason: string) => ({
  version: 'CHISPA9-AAAAA-BBBBB',
  checksum: CODE.slice(0, -1) + (CODE.endsWith('2') ? '3' : '2'),
  format: 'CHISPA1-00000-OOOOO',
  tooLong: 'A'.repeat(100_000),
})[reason]!

describe('the restore screen', () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })
  beforeEach(async () => {
    setActivePinia(useNuxtApp().$pinia as never)
    const store = useProfilesStore()
    await store.load()
    for (const p of [...store.profiles]) await store.remove(p.id)
    location.hash = ''
  })
  afterEach(() => { vi.restoreAllMocks(); location.hash = '' })

  async function open() {
    const router = useRouter()
    await router.push('/restaurar')
    const w = await mountSuspended(App, { route: '/restaurar', attachTo: document.body })
    await until(() => w.find('[data-restore="field"]').exists())
    return w
  }
  const paste = async (w: Awaited<ReturnType<typeof open>>, v: string) => w.find('[data-restore="field"]').setValue(v)

  it('works with no profile: previews a pasted code, then restores once and goes to the map', async () => {
    const s = useProfilesStore()
    expect(s.profiles).toHaveLength(0)
    const real = s.mergeBackup.bind(s)
    const merge = vi.spyOn(s, 'mergeBackup').mockImplementation(async (d) => {
      const r = await real(d)
      s.storageOk = true
      return r
    })
    const w = await open()
    const go = w.find('[data-restore="go"]')
    expect(go.attributes('disabled')).toBeDefined()
    await paste(w, CODE)
    expect(w.find('[data-restore="name"]').text()).toBe('Sofi')
    expect(w.find('[data-restore="summary"]').text()).toBe('9 años · 6 proyectos · 3 descubrimientos')
    expect(w.find('[data-restore="mode"]').text()).toBe('Es un jugador nuevo en este dispositivo. Lo vamos a crear.')
    expect(w.find('[data-restore="preview"] svg').exists()).toBe(true)
    expect(go.classes()).toContain('min-h-14')
    expect(merge).not.toHaveBeenCalled()
    await go.trigger('click')
    await go.trigger('click')
    await until(() => !!w.find('[data-restore="done"]').exists())
    expect(merge).toHaveBeenCalledTimes(1)
    expect(w.find('[data-restore="done"]').text()).toBe('¡Listo! Recuperamos el progreso de Sofi.')
    expect(s.active?.name).toBe('Sofi')
    await until(() => useRouter().currentRoute.value.path === '/mapa')
    expect(useRouter().currentRoute.value.path).toBe('/mapa')
    w.unmount()
  })

  it('says an existing profile will be added to', async () => {
    const s = useProfilesStore()
    await s.mergeBackup({ id: 'rem-1', name: 'Sofi', age: 9, avatar: 'lumi', projects: {}, badges: {} })
    const w = await open()
    await paste(w, CODE)
    expect(w.find('[data-restore="mode"]').text()).toBe('Este perfil ya está en este dispositivo. Se sumará lo que falte.')
    w.unmount()
  })

  it('accepts lower case, spaces, line breaks and a whole link', async () => {
    const w = await open()
    await paste(w, CODE.toLowerCase().replace(/-/g, ' \n'))
    expect(w.find('[data-restore="name"]').text()).toBe('Sofi')
    await paste(w, `Mira: ${backupLink(CODE, 'https://chispa.example')}`)
    expect(w.find('[data-restore="name"]').text()).toBe('Sofi')
    w.unmount()
  })

  it.each([
    ['version', 'Este código es de otra versión de Chispa. Pídele a tu familiar uno nuevo.'],
    ['checksum', 'Hay un error de escritura en el código. Revisa que esté completo y vuelve a intentarlo.'],
    ['format', 'No pudimos leer este código.'],
    ['tooLong', 'El texto es demasiado largo para ser un código.'],
  ])('shows the %s message and imports nothing', async (reason, message) => {
    const s = useProfilesStore()
    const merge = vi.spyOn(s, 'mergeBackup')
    const w = await open()
    await paste(w, bad(reason))
    expect(w.find('[data-restore="error"]').text()).toBe(message)
    expect(w.find('[data-restore="preview"]').exists()).toBe(false)
    const go = w.find('[data-restore="go"]')
    expect(go.attributes('disabled')).toBeDefined()
    await go.trigger('click')
    expect(merge).not.toHaveBeenCalled()
    expect(s.profiles).toHaveLength(0)
    w.unmount()
  })

  it('shows no alert while the text is still too short to judge', async () => {
    const w = await open()
    await paste(w, 'C')
    expect(w.find('[data-restore="error"]').exists()).toBe(false)
    await paste(w, 'hola que tal')
    expect(w.find('[data-restore="error"]').text()).toBe('No pudimos leer este código.')
    await paste(w, 'CHISPA2-ABCDE-FGHJK')
    expect(w.find('[data-restore="error"]').text()).toContain('otra versión')
    w.unmount()
  })

  it('shows nothing wrong for an empty field', async () => {
    const w = await open()
    await paste(w, '   ')
    expect(w.find('[data-restore="error"]').exists()).toBe(false)
    expect(w.find('[data-restore="go"]').attributes('disabled')).toBeDefined()
    w.unmount()
  })

  it('fills and previews from #CODE, follows hashchange, and clears the hash after the import', async () => {
    location.hash = CODE
    const w = await open()
    expect(w.find('[data-restore="name"]').text()).toBe('Sofi')
    expect((w.find('[data-restore="field"]').element as HTMLTextAreaElement).value).toBe(CODE)
    location.hash = bad('checksum')
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    await until(() => w.find('[data-restore="error"]').exists())
    expect(w.find('[data-restore="error"]').exists()).toBe(true)
    location.hash = CODE
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    await until(() => w.find('[data-restore="name"]').exists())
    await w.find('[data-restore="go"]').trigger('click')
    await until(() => w.find('[data-restore="done"]').exists())
    expect(location.hash).toBe('')
    w.unmount()
  })

  it('a broken escape in the hash does not blank the page, and an encoded valid code still previews', async () => {
    location.hash = '%E0%A4%A'
    let w = await open()
    expect(w.find('[data-restore="field"]').exists()).toBe(true)
    w.unmount()
    location.hash = CODE.replace(/-/g, '%2D')
    w = await open()
    expect(w.find('[data-restore="name"]').text()).toBe('Sofi')
    w.unmount()
  })

  it('passes the previewed data to mergeBackup and keeps the hash after an error', async () => {
    const s = useProfilesStore()
    const merge = vi.spyOn(s, 'mergeBackup').mockRejectedValueOnce(new Error('boom'))
    location.hash = CODE
    const w = await open()
    const go = w.find('[data-restore="go"]')
    await go.trigger('click')
    await until(() => w.find('[data-restore="failed"]').exists())
    expect(w.find('[data-restore="failed"]').text()).toBe('No pudimos guardar el progreso. Inténtalo de nuevo.')
    expect(w.find('[data-restore="failed"]').attributes('role')).toBe('alert')
    expect(location.hash).toBe('#' + CODE)
    expect(w.find('[data-restore="done"]').exists()).toBe(false)
    expect(useRouter().currentRoute.value.path).toBe('/restaurar')
    expect(go.attributes('disabled')).toBeUndefined()
    await go.trigger('click')
    await until(() => w.find('[data-restore="done"]').exists())
    expect(merge).toHaveBeenCalledTimes(2)
    expect(merge.mock.calls[1]![0]).toMatchObject({ id: 'rem-1', name: 'Sofi', age: 9 })
    expect(w.find('[data-restore="failed"]').exists()).toBe(false)
    expect(location.hash).toBe('')
    w.unmount()
  })

  it('clears the failure message when the field is edited', async () => {
    vi.spyOn(useProfilesStore(), 'mergeBackup').mockRejectedValueOnce(new Error('boom'))
    const w = await open()
    await paste(w, CODE)
    await w.find('[data-restore="go"]').trigger('click')
    await until(() => w.find('[data-restore="failed"]').exists())
    await paste(w, CODE + ' ')
    expect(w.find('[data-restore="failed"]').exists()).toBe(false)
    w.unmount()
  })

  it('keeps the not-saved notice and waits for the button when storage failed', async () => {
    const w = await open()
    await paste(w, CODE)
    await w.find('[data-restore="go"]').trigger('click')
    await until(() => w.find('[data-restore="done"]').exists())
    expect(useProfilesStore().storageOk).toBe(false)
    expect(w.find('[data-notice="not-saved"]').exists()).toBe(true)
    await new Promise((r) => setTimeout(r, 1700))
    expect(useRouter().currentRoute.value.path).toBe('/restaurar')
    const btn = w.find('[data-restore="map"]')
    expect(btn.text()).toBe('Ir al mapa')
    expect(btn.classes()).toContain('min-h-14')
    await btn.trigger('click')
    await until(() => useRouter().currentRoute.value.path === '/mapa')
    expect(useRouter().currentRoute.value.path).toBe('/mapa')
    w.unmount()
  })

  it('does not navigate when the page is gone before the import finishes', async () => {
    const s = useProfilesStore()
    let finish!: (v: { created: boolean }) => void
    vi.spyOn(s, 'mergeBackup').mockReturnValue(new Promise((r) => { finish = r }))
    s.storageOk = true
    const w = await open()
    await paste(w, CODE)
    await w.find('[data-restore="go"]').trigger('click')
    w.unmount()
    const spy = vi.spyOn(globalThis, 'setTimeout')
    finish({ created: true })
    await new Promise((r) => setTimeout(r, 1700))
    expect(useRouter().currentRoute.value.path).toBe('/restaurar')
    expect(spy.mock.calls.some(([, ms]) => ms === 1400 || ms === 600)).toBe(false)
  })

  it('has the English texts', async () => {
    const i18n = useNuxtApp().$i18n as unknown as { setLocale(l: string): Promise<void> }
    await i18n.setLocale('en')
    try {
      const w = await open()
      await paste(w, CODE)
      expect(w.find('[data-restore="summary"]').text()).toBe('9 years old · 6 projects · 3 discoveries')
      await paste(w, bad('format'))
      expect(w.find('[data-restore="error"]').text()).toBe('We could not read this code.')
      w.unmount()
    } finally {
      await i18n.setLocale('es')
    }
  })

  it('is reachable from the picker and the welcome screen with a visible link', async () => {
    const router = useRouter()
    await router.push('/bienvenida')
    let w = await mountSuspended(App, { route: '/bienvenida' })
    await until(() => w.find('[data-testid="have-code"]').exists())
    expect(w.find('[data-testid="have-code"]').text()).toBe('Tengo un código')
    expect(w.find('[data-testid="have-code"]').classes()).toContain('min-h-12')
    w.unmount()
    await useProfilesStore().create('Leo', 10, 'robi')
    await router.push('/')
    w = await mountSuspended(App, { route: '/' })
    await until(() => w.find('[data-testid="have-code"]').exists())
    expect(w.find('[data-testid="have-code"]').text()).toBe('Tengo un código')
    await w.find('[data-testid="have-code"]').trigger('click')
    await until(() => router.currentRoute.value.path === '/restaurar')
    expect(router.currentRoute.value.path).toBe('/restaurar')
    w.unmount()
  })
})
