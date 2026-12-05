import { describe, it, expect, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { createSafeUpdate, isSafePoint } from '../../composables/useSafeUpdate'

describe('safe update points', () => {
  it('the picker and the map are safe while visible', () => {
    expect(isSafePoint('/', 'visible')).toBe(true)
    expect(isSafePoint('/mapa', 'visible')).toBe(true)
    expect(isSafePoint('/mapa/', 'visible')).toBe(true)
  })

  it('a project or onboarding is never safe, not even when hidden', () => {
    for (const v of ['visible', 'hidden'] as const) {
      expect(isSafePoint('/proyecto/w1-p1', v)).toBe(false)
      expect(isSafePoint('/bienvenida', v)).toBe(false)
    }
  })

  it('the Taller libre is never safe: a reload mid-build would drop the last edit', () => {
    for (const v of ['visible', 'hidden'] as const) {
      expect(isSafePoint('/taller', v)).toBe(false)
      expect(isSafePoint('/taller/', v)).toBe(false)
    }
  })

  it('protected routes are matched whatever their case', () => {
    for (const v of ['visible', 'hidden'] as const) {
      for (const p of ['/Taller', '/TALLER/', '/Proyecto/w1-p1', '/PROYECTO', '/Bienvenida']) expect(isSafePoint(p, v), p).toBe(false)
    }
  })

  it('any other page is safe once hidden', () => {
    expect(isSafePoint('/otra', 'visible')).toBe(false)
    expect(isSafePoint('/otra', 'hidden')).toBe(true)
  })
})

describe('createSafeUpdate', () => {
  function setup(path: string, visibility: DocumentVisibilityState = 'visible') {
    const state = { path, visibility }
    const needRefresh = ref(false)
    const apply = vi.fn()
    const u = createSafeUpdate({ needRefresh, apply, path: () => state.path, visibility: () => state.visibility })
    return { state, needRefresh, apply, u }
  }

  it('does nothing without a waiting update', () => {
    const { apply, u } = setup('/mapa')
    expect(u.check()).toBe(false)
    expect(apply).not.toHaveBeenCalled()
  })

  it('applies at once when the update arrives on the map', async () => {
    const { needRefresh, apply } = setup('/mapa')
    needRefresh.value = true
    await nextTick()
    expect(apply).toHaveBeenCalledTimes(1)
  })

  it('waits through a project and applies when the kid is back on the map, only once', async () => {
    const { state, needRefresh, apply, u } = setup('/proyecto/w1-p2')
    needRefresh.value = true
    await nextTick()
    state.visibility = 'hidden'
    u.check()
    expect(apply).not.toHaveBeenCalled()
    state.visibility = 'visible'
    state.path = '/mapa'
    expect(u.check()).toBe(true)
    state.path = '/'
    expect(u.check()).toBe(false)
    expect(apply).toHaveBeenCalledTimes(1)
  })

  it('waits through onboarding and applies on the picker', async () => {
    const { state, needRefresh, apply, u } = setup('/bienvenida')
    needRefresh.value = true
    await nextTick()
    expect(apply).not.toHaveBeenCalled()
    state.path = '/'
    u.check()
    expect(apply).toHaveBeenCalledTimes(1)
  })
})
