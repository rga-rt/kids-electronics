import { describe, it, expect, beforeEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { useRouter } from '#imports'
import { setActivePinia } from 'pinia'
import { useNuxtApp } from '#imports'
import App from '~/app.vue'
import { useProfilesStore } from '~/stores/profiles'

async function until(fn: () => boolean) {
  for (let i = 0; i < 60 && !fn(); i++) {
    await new Promise((r) => setTimeout(r, 20))
    await flushPromises()
  }
}

describe('onboarding', () => {
  beforeEach(async () => {
    setActivePinia(useNuxtApp().$pinia as never)
    const store = useProfilesStore()
    await store.load()
    for (const p of [...store.profiles]) await store.remove(p.id)
    store.activeId = null
  })

  it('disables continue while the name is empty and enables it for Sofi', async () => {
    const router = useRouter()
    await router.push('/bienvenida')
    const w = await mountSuspended(App, { route: '/bienvenida' })
    const next = w.find('[data-testid="next"]')
    expect(next.attributes('disabled')).toBeDefined()
    await w.find('input[type="text"]').setValue('   ')
    expect(w.find('[data-testid="next"]').attributes('disabled')).toBeDefined()
    await w.find('input[type="text"]').setValue('Sofi')
    expect(w.find('[data-testid="next"]').attributes('disabled')).toBeUndefined()
    w.unmount()
  })

  it('completing onboarding as Sofi (10, lumi) goes to /mapa and greets her', async () => {
    const router = useRouter()
    await router.push('/bienvenida')
    const w = await mountSuspended(App, { route: '/bienvenida' })
    await w.find('input[type="text"]').setValue('Sofi')
    await w.find('[data-testid="next"]').trigger('click')
    await until(() => !!w.find('[data-age="10"]').exists())
    await w.find('[data-age="10"]').trigger('click')
    await w.find('[data-testid="next"]').trigger('click')
    await until(() => !!w.find('[data-avatar="lumi"]').exists())
    await w.find('[data-avatar="lumi"]').trigger('click')
    await w.find('[data-testid="go"]').trigger('click')
    await until(() => router.currentRoute.value.path === '/mapa' && w.text().includes('¡Hola, Sofi!'))
    expect(router.currentRoute.value.path).toBe('/mapa')
    expect(w.text()).toContain('¡Hola, Sofi!')
    const p = useProfilesStore().profiles[0]!
    expect([p.name, p.age, p.avatar]).toEqual(['Sofi', 10, 'lumi'])
    w.unmount()
  })

  it('has the language switch, so the welcome can be read in English', async () => {
    const router = useRouter()
    await router.push('/bienvenida')
    const w = await mountSuspended(App, { route: '/bienvenida' })
    const btn = w.find('[data-action="language"]')
    expect(btn.classes()).toContain('size-12')
    expect(btn.attributes('aria-label')).toBe('Cambiar a inglés')
    await btn.trigger('click')
    await until(() => w.text().includes("Hi! I'm Chispa"))
    expect(w.text()).toContain('What is your name?')
    await w.find('[data-action="language"]').trigger('click')
    await until(() => w.text().includes('¿Cómo te llamas?'))
    expect(w.text()).toContain('¿Cómo te llamas?')
    w.unmount()
  })
})
