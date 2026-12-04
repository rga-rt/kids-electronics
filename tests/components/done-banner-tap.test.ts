import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import DoneBanner from '~/components/play/DoneBanner.vue'

// Chrome can drop the synthesized click after a touch when the page is busy (seen on CI): the banner's
// buttons must work from the touch itself.
const props = { name: 'Sofi', stars: 3, hasNext: true, muted: true, reduced: true, busy: false }
const touch = (type: string, x = 10) => new PointerEvent(type, { pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: x, clientY: 10, bubbles: true })

describe('DoneBanner touch buttons', () => {
  it('"Volver al mapa" works from a touch lift alone, with no click event', async () => {
    const w = await mountSuspended(DoneBanner, { props })
    const btn = w.get('[data-action="map"]').element
    btn.dispatchEvent(touch('pointerdown'))
    btn.dispatchEvent(touch('pointerup'))
    expect(w.emitted('map')).toHaveLength(1)
  })

  it('"Llévalo al taller libre" works from a touch lift alone', async () => {
    const w = await mountSuspended(DoneBanner, { props })
    const btn = w.get('[data-action="workshop"]')
    expect(btn.text()).toBe('Llévalo al taller libre')
    btn.element.dispatchEvent(touch('pointerdown'))
    btn.element.dispatchEvent(touch('pointerup'))
    expect(w.emitted('workshop')).toHaveLength(1)
  })

  it('fires once when the browser also sends its click', async () => {
    const w = await mountSuspended(DoneBanner, { props })
    const btn = w.get('[data-action="next"]').element
    btn.dispatchEvent(touch('pointerdown'))
    btn.dispatchEvent(touch('pointerup'))
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(w.emitted('next')).toHaveLength(1)
  })

  it('mouse and keyboard still use the normal click', async () => {
    const w = await mountSuspended(DoneBanner, { props })
    await w.get('[data-action="again"]').trigger('click')
    expect(w.emitted('again')).toHaveLength(1)
  })
})
