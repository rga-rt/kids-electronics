import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import AvatarArt from '~/components/avatars/AvatarArt.vue'
import { AVATAR_IDS } from '~/components/avatars/avatars'

describe('AvatarArt', () => {
  it.each(AVATAR_IDS)('%s renders an svg with body and eyes', (id) => {
    const w = mount(AvatarArt, { props: { id } })
    expect(w.find('svg').exists()).toBe(true)
    expect(w.find('svg .body').exists()).toBe(true)
    expect(w.find('svg .eyes').exists()).toBe(true)
  })

  it('has six avatars', () => expect(AVATAR_IDS).toHaveLength(6))

  it('reaction="cheer" adds is-cheer to the root', () => {
    const w = mount(AvatarArt, { props: { id: 'robi', reaction: 'cheer' } })
    expect(w.find('svg').classes()).toContain('is-cheer')
  })

  it('defaults to idle', () => {
    const w = mount(AvatarArt, { props: { id: 'zum' } })
    expect(w.find('svg').classes()).toContain('is-idle')
  })
})
