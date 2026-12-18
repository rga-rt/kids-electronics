import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import Counter4017Part from '~/components/workbench/parts/Counter4017Part.vue'
import PartView from '~/components/workbench/PartView.vue'


describe('counter art', () => {
  it('draws its count as data-active and one lit output', async () => {
    const w = await mountSuspended(Counter4017Part, { props: { lit: 0, closed: false, active: 3 } })
    expect(w.find('[data-active]').attributes('data-active')).toBe('3')
    expect(w.findAll('[data-q-glow]')).toHaveLength(6)
    expect(w.findAll('[data-q-glow]').filter((g) => g.attributes('opacity') !== '0')).toHaveLength(1)
  })
  it('PartView puts the count on the part as data-active', async () => {
    const part = { id: 'c', kind: 'counter4017' as const, x: 0, y: 0, rotation: 0 as const, params: {} }
    const w = await mountSuspended(PartView, { props: { part, lit: 0, active: 4, state: 'ok' as const } })
    expect(w.find('[data-part-id="c"]').attributes('data-active')).toBe('4')
  })
})
