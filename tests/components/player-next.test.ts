import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { setActivePinia } from 'pinia'
import { useNuxtApp } from '#imports'
import ProjectPlayer from '~/components/play/ProjectPlayer.vue'
import { findProject } from '~/content/worlds'

// Only the "next project" link is under test: start the player already done.
vi.mock('~/composables/useProjectPlayer', async () => {
  const real = await vi.importActual<typeof import('~/composables/useProjectPlayer')>('~/composables/useProjectPlayer')
  return {
    ...real,
    createProjectPlayer: (...args: Parameters<typeof real.createProjectPlayer>) => {
      const player = real.createProjectPlayer(...args)
      player.phase.value = 'done'
      return player
    },
  }
})
vi.mock('~/lib/sound', () => ({ playSound: () => {} }))
vi.mock('~/composables/useSimulation', async () => {
  const { createSimulation } = await vi.importActual<typeof import('~/composables/useSimulation')>('~/composables/useSimulation')
  return { useSimulation: () => createSimulation(() => {}) }
})

const mounted: Array<{ unmount(): void }> = []
async function done(id: string) {
  const w = await mountSuspended(ProjectPlayer, { props: { project: findProject(id)! } })
  mounted.push(w)
  await flushPromises()
  return w
}

describe('project player: the next project follows the path across worlds', () => {
  beforeAll(() => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('denied') } })
    setActivePinia(useNuxtApp().$pinia as never)
  })
  afterEach(() => { for (const m of mounted.splice(0)) m.unmount() })

  it.each([['w1-p5', 'w2-p1'], ['w2-p1', 'w2-p2'], ['w2-p5', 'w2-p6'], ['w2-p6', 'w3-p1'], ['w3-p5', 'w3-p6'], ['w3-p6', 'w4-p1'], ['w4-p4', 'w4-p5'], ['w4-p5', 'w4-p6'], ['w4-p6', 'w4-p7'], ['w4-p7', 'w4-p8']])('after %s comes %s', async (id, after) => {
    const w = await done(id)
    await w.find('[data-done] [data-action="next"]').trigger('click')
    expect(w.emitted('next')?.[0]).toEqual([after])
  })

  it('after w4-p8, the last project, there is no next button', async () => {
    const w = await done('w4-p8')
    expect(w.find('[data-done]').exists()).toBe(true)
    expect(w.find('[data-done] [data-action="next"]').exists()).toBe(false)
  })
})
