import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import FastForwardButton from '~/components/workbench/FastForwardButton.vue'

describe('FastForwardButton', () => {
  it('renders nothing when hidden', async () => {
    const w = await mountSuspended(FastForwardButton, { props: { state: 'hidden' } })
    expect(w.find('[data-testid="fast-forward"]').exists()).toBe(false)
  })
  it('is enabled when ready and emits press once per click', async () => {
    const w = await mountSuspended(FastForwardButton, { props: { state: 'ready' } })
    const b = w.find('[data-testid="fast-forward"]')
    expect(b.attributes('disabled')).toBeUndefined()
    expect(b.attributes('aria-describedby')).toBeUndefined()
    expect(b.text()).toContain('Adelantar')
    expect(w.find('[data-fast-forward-hint]').exists()).toBe(false)
    await b.trigger('click')
    expect(w.emitted('press')).toHaveLength(1)
  })
  it('is disabled with a hint when a chip ticks by itself, and does not emit', async () => {
    const w = await mountSuspended(FastForwardButton, { props: { state: 'disabled-clocked' } })
    const b = w.find('[data-testid="fast-forward"]')
    expect(b.attributes('disabled')).toBeDefined()
    expect(w.find('[data-fast-forward-hint]').text()).toBe('Este circuito late solo: no hay nada que adelantar.')
    const id = b.attributes('aria-describedby')
    expect(id).toBeTruthy()
    expect(w.find(`[id="${id}"]`).text()).toBe('Este circuito late solo: no hay nada que adelantar.')
    await b.trigger('click')
    expect(w.emitted('press')).toBeUndefined()
  })
})
