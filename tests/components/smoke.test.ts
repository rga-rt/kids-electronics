import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useNuxtApp } from '#imports'
import App from '~/app.vue'

describe('app smoke', () => {
  it('renders app title from i18n in Spanish by default', async () => {
    const wrapper = await mountSuspended(App)
    expect(wrapper.text()).toContain('Chispa')
    expect(useNuxtApp().$i18n.locale.value).toBe('es')
  })
})
