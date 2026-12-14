import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useRouter, useNuxtApp } from '#imports'
import { setActivePinia } from 'pinia'
import { readFileSync } from 'node:fs'
import qrcode from 'qrcode-generator'
import App from '~/app.vue'
import QrCode from '~/components/backup/QrCode.vue'
import { backupLink } from '~/lib/backup'
import { qrMatrix } from '~/lib/qr'
import { reminderDismissed } from '~/lib/reminder'
import { useProfilesStore } from '~/stores/profiles'
import { until } from './fixtures/until'

const load = (l: string) => JSON.parse(readFileSync(`locales/${l}.json`, 'utf8'))
const es = load('es'), en = load('en')
const flat = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]))

describe('backup strings', () => {
  it('have the same keys in both languages and the binding sentence', () => {
    expect(flat(es.backup).sort()).toEqual(flat(en.backup).sort())
    expect(es.backup.hint).toBe('Guarda esto en un lugar seguro. Con él puedes recuperar el progreso de {name} en otro dispositivo.')
    expect(es.backup.select).toBe('Selecciona el código y cópialo.')
    expect(es.backup.copy).toBe('Copiar código')
    expect(es.backup.button).toBe('Guardar mi progreso')
    expect(es.backup.reminder.later).toBe('Ahora no')
  })
})

describe('the QR', () => {
  it('draws a square svg of the library matrix with a quiet zone', async () => {
    const text = 'https://example.com/restaurar#CHISPA1-ABCDE-12345'
    const q = qrcode(0, 'L'); q.addData(text, 'Byte'); q.make()
    const n = q.getModuleCount()
    const w = await mountSuspended(QrCode, { props: { text } })
    const svg = w.find('svg')
    expect(svg.attributes('aria-hidden')).toBe('true')
    expect(svg.attributes('shape-rendering')).toBe('crispEdges')
    expect(svg.attributes('viewBox')).toBe(`0 0 ${n + 8} ${n + 8}`)
    const cells = [...svg.find('path').attributes('d')!.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => [Number(m[1]), Number(m[2])])
    const dark = new Set(cells.map(([x, y]) => `${x},${y}`))
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) expect(dark.has(`${c + 4},${r + 4}`)).toBe(q.isDark(r, c))
    expect(cells.every(([x, y]) => x >= 4 && y >= 4 && x < n + 4 && y < n + 4)).toBe(true)
    expect(qrMatrix(text)!.length).toBe(n)
  })
  it('renders nothing for text too long for a QR', async () => {
    expect(qrMatrix('a'.repeat(2953))).not.toBeNull()
    expect(qrMatrix('a'.repeat(2954))).toBeNull()
    const w = await mountSuspended(QrCode, { props: { text: 'a'.repeat(3000) } })
    expect(w.find('svg').exists()).toBe(false)
  })
})

describe('the save screen and the reminder', () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })
  beforeEach(async () => {
    setActivePinia(useNuxtApp().$pinia as never)
    const store = useProfilesStore()
    await store.load()
    for (const p of [...store.profiles]) await store.remove(p.id)
    reminderDismissed.value = false
  })
  afterEach(() => { vi.restoreAllMocks(); Reflect.deleteProperty(navigator, 'clipboard') })

  async function openRespaldo() {
    const router = useRouter()
    await router.push('/respaldo')
    const w = await mountSuspended(App, { route: '/respaldo', attachTo: document.body })
    await until(() => w.find('[data-backup-code]').exists())
    return w
  }

  it('without an active profile goes to /', async () => {
    const router = useRouter()
    await router.push('/respaldo')
    const w = await mountSuspended(App, { route: '/respaldo' })
    await until(() => router.currentRoute.value.path !== '/respaldo')
    expect(['/', '/bienvenida']).toContain(router.currentRoute.value.path)
    w.unmount()
  })

  it('shows the name, the exact code, the sentence and the QR; opening it marks backed up', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 10, 'lumi')
    const w = await openRespaldo()
    expect(w.find('[data-backup-name]').text()).toBe('Sofi')
    expect(w.find('[data-backup-code]').text()).toBe(s.backupCode())
    expect(w.text()).toContain('Guarda esto en un lugar seguro. Con él puedes recuperar el progreso de Sofi en otro dispositivo.')
    expect(w.find('[data-topbar-avatar]').exists()).toBe(true)
    expect(w.find('svg[data-qr]').exists()).toBe(true)
    await until(() => !!s.progress?.backupAt)
    w.unmount()
  })

  it('copies with the clipboard API and marks backed up', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 10, 'lumi')
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const w = await openRespaldo()
    const btn = w.find('[data-backup="copy"]')
    expect(btn.classes()).toContain('min-h-12')
    s.progress!.backupAt = undefined
    await btn.trigger('click')
    await until(() => !!s.progress?.backupAt)
    expect(writeText).toHaveBeenCalledWith(s.backupCode())
    expect(w.find('[data-backup-copied]').text()).toBe('Código copiado')
    w.unmount()
  })

  it('says "copied" only when something was copied', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 10, 'lumi')
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('no')) }, configurable: true })
    const exec = vi.fn().mockReturnValue(false)
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true })
    const w = await openRespaldo()
    await w.find('[data-backup="copy"]').trigger('click')
    await until(() => w.find('[data-backup-copied]').text() !== '')
    expect(w.find('[data-backup-copied]').text()).toBe('Selecciona el código y cópialo.')
    exec.mockReturnValue(true)
    await w.find('[data-backup="copy"]').trigger('click')
    await until(() => w.find('[data-backup-copied]').text() === 'Código copiado')
    Reflect.deleteProperty(document, 'execCommand')
    w.unmount()
  })

  it('a failing save does not break the screen or the copy', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 10, 'lumi')
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const mark = vi.spyOn(s, 'markBackedUp').mockRejectedValue(new Error('denied'))
    const w = await openRespaldo()
    await until(() => mark.mock.calls.length > 0)
    await w.find('[data-backup="copy"]').trigger('click')
    await until(() => w.find('[data-backup-copied]').text() === 'Código copiado')
    expect(w.find('[data-backup-code]').exists()).toBe(true)
    w.unmount()
  })

  it('hands the QR the restore link, and shows none for a non-web origin', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 10, 'lumi')
    let w = await openRespaldo()
    expect(w.findComponent(QrCode).props('text')).toBe(backupLink(s.backupCode(), location.origin))
    w.unmount()
    const real = window.location
    vi.stubGlobal('location', { origin: 'null' })
    w = await openRespaldo()
    expect(w.find('svg[data-qr]').exists()).toBe(false)
    expect(w.find('[data-backup-code]').text()).toBe(s.backupCode())
    w.unmount()
    vi.stubGlobal('location', real)
  })

  it('falls back to selecting the text without a clipboard', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 10, 'lumi')
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    const w = await openRespaldo()
    await w.find('[data-backup="copy"]').trigger('click')
    await until(() => w.find('[data-backup-copied]').text() !== '')
    expect(getSelection()?.toString()).toContain(s.backupCode())
    w.unmount()
  })

  it('shows no QR but still the code when the link is too long', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 10, 'lumi')
    const spy = vi.spyOn as (...a: unknown[]) => { mockReturnValue(v: unknown): unknown }
    spy(s, 'backupCode', 'get').mockReturnValue(() => 'X'.repeat(3000))
    const w = await openRespaldo()
    expect(w.find('[data-backup-code]').text()).toBe('X'.repeat(3000))
    expect(w.find('svg[data-qr]').exists()).toBe(false)
    w.unmount()
  })

  async function openMap(ios: boolean) {
    const ua = ios ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1' : 'Mozilla/5.0 (Windows NT 10.0) Chrome/120'
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(ios ? 'iPhone' : 'Win32')
    const router = useRouter()
    await router.push('/mapa')
    const w = await mountSuspended(App, { route: '/mapa', attachTo: document.body })
    await until(() => w.findAll('[data-node]').length === 17)
    return w
  }

  it('the map always has the save button, going to /respaldo', async () => {
    await useProfilesStore().create('Sofi', 10, 'lumi')
    const w = await openMap(false)
    const b = w.find('[data-action="backup"]')
    expect(b.text()).toBe('Guardar mi progreso')
    expect(b.classes()).toContain('min-h-12')
    expect(b.attributes('href')).toBe('/respaldo')
    expect(w.find('[data-backup-reminder]').exists()).toBe(false)
    w.unmount()
  })

  it('the reminder shows only on iOS with a finished project and no backup; "Ahora no" hides it in memory', async () => {
    const s = useProfilesStore()
    await s.create('Sofi', 10, 'lumi')
    let w = await openMap(true)
    expect(w.find('[data-backup-reminder]').exists()).toBe(false)
    w.unmount()
    await s.recordProject('w1-p1', 1, 0)
    w = await openMap(false)
    expect(w.find('[data-backup-reminder]').exists()).toBe(false)
    w.unmount()
    w = await openMap(true)
    const r = w.find('[data-backup-reminder]')
    expect(r.exists()).toBe(true)
    expect(r.find('[data-reminder="save"]').classes()).toContain('min-h-12')
    await r.find('[data-reminder="later"]').trigger('click')
    expect(w.find('[data-backup-reminder]').exists()).toBe(false)
    expect(s.progress?.backupAt).toBeUndefined()
    w.unmount()
    reminderDismissed.value = false
    w = await openMap(true)
    await w.find('[data-reminder="save"]').trigger('click')
    await until(() => useRouter().currentRoute.value.path === '/respaldo')
    w.unmount()
  })

  it('the link the QR holds is the restore link', () => {
    expect(backupLink('CHISPA1-AAAAA', 'https://x.test')).toBe('https://x.test/restaurar#CHISPA1-AAAAA')
  })
})
