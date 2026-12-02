import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { setActivePinia } from 'pinia'
import { useNuxtApp } from '#imports'
import TopBar from '~/components/TopBar.vue'
import { useProfilesStore } from '~/stores/profiles'
import { LOCALE_STORAGE_KEY } from '~/lib/locale'

describe('top bar controls', () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
  })
  beforeEach(async () => {
    setActivePinia(useNuxtApp().$pinia as never)
    const profiles = useProfilesStore()
    await profiles.load()
    for (const p of [...profiles.profiles]) await profiles.remove(p.id)
    await profiles.create('Sofi', 10, 'lumi')
    localStorage.removeItem(LOCALE_STORAGE_KEY)
  })
  afterEach(async () => {
    const i18n = useNuxtApp().$i18n as unknown as { setLocale(l: string): Promise<void> }
    await i18n.setLocale('es')
  })

  it('the mute toggle saves muted on the profile', async () => {
    const profiles = useProfilesStore()
    const w = await mountSuspended(TopBar, { props: { avatar: 'lumi', name: 'Sofi' } })
    const btn = w.find('[data-action="mute"]')
    expect(btn.attributes('aria-label')).toBe('Silenciar sonidos')
    expect(btn.attributes('aria-pressed')).toBe('false')
    await btn.trigger('click')
    await flushPromises()
    expect(profiles.active!.muted).toBe(true)
    const saved = await (await profiles.store()).listProfiles()
    expect(saved.find((p) => p.name === 'Sofi')!.muted).toBe(true)
    expect(w.find('[data-action="mute"]').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-action="mute"]').attributes('aria-label')).toBe('Activar sonidos')
    w.unmount()
  })

  it('the language switch changes the locale and persists chispa-locale', async () => {
    const w = await mountSuspended(TopBar, { props: { avatar: 'lumi', name: 'Sofi' } })
    const btn = w.find('[data-action="language"]')
    expect(btn.attributes('aria-label')).toBe('Cambiar a inglés')
    await btn.trigger('click')
    await flushPromises()
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en')
    expect((useNuxtApp().$i18n as unknown as { locale: { value: string } }).locale.value).toBe('en')
    expect(w.find('[data-action="language"]').attributes('aria-label')).toBe('Switch to Spanish')
    w.unmount()
  })
})
