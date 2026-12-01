import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import WorldMap from '~/components/map/WorldMap.vue'
import { WORLD_1 } from '~/content/world-1'
import type { ProjectProgress } from '~/lib/storage'
import { takeZoomOrigin } from '~/lib/flight'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(motion.reduced) }) }))

const done = (stars: 0 | 1 | 2 | 3): ProjectProgress => ({ stars, hintsUsed: 0, completedAt: 1 })
const mounted: Array<{ unmount(): void }> = []
async function render(progress: Record<string, ProjectProgress>, extra: Record<string, unknown> = {}) {
  const w = await mountSuspended(WorldMap, { props: { projects: WORLD_1, progress, ...extra } })
  mounted.push(w)
  await flushPromises()
  return w
}

describe('world map', () => {
  beforeEach(() => { motion.reduced = false })
  afterEach(() => { for (const m of mounted.splice(0)) m.unmount() })

  it('recommends w1-p2 when w1-p1 has 3 stars, and every node is a link', async () => {
    const w = await render({ 'w1-p1': done(3) })
    const nodes = w.findAll('[data-node]')
    expect(nodes).toHaveLength(5)
    for (const n of nodes) {
      expect(n.element.tagName).toBe('A')
      expect(n.attributes('href')).toBe(`/proyecto/${n.attributes('data-node')}`)
    }
    expect(w.find('[data-node="w1-p2"]').attributes('data-recommended')).toBe('true')
    expect(w.findAll('[data-recommended="true"]')).toHaveLength(1)
    expect(w.find('[data-node="w1-p1"]').attributes('data-stars')).toBe('3')
    expect(w.find('[data-node="w1-p1"]').findAll('[data-star-filled="true"]')).toHaveLength(3)
  })

  it('a project with only 1 star stays recommended', async () => {
    const w = await render({ 'w1-p1': done(1) })
    expect(w.find('[data-node="w1-p1"]').attributes('data-recommended')).toBe('true')
  })

  it('the recommended node pulses, and a just-completed project sends a pulse along the path', async () => {
    const w = await render({ 'w1-p1': done(2) }, { justCompleted: 'w1-p1' })
    expect(w.find('[data-node="w1-p2"] .node-pulse').exists()).toBe(true)
    expect(w.find('[data-path-pulse]').exists()).toBe(true)
  })

  it('reduced motion: no pulse animation class, static highlights instead', async () => {
    motion.reduced = true
    const w = await render({ 'w1-p1': done(2) }, { justCompleted: 'w1-p1' })
    expect(w.find('.node-pulse').exists()).toBe(false)
    expect(w.find('[data-path-pulse]').exists()).toBe(false)
    expect(w.find('[data-node="w1-p2"] [data-static-highlight]').exists()).toBe(true)
    expect(w.findAll('.spark, .bounce')).toHaveLength(0)
  })

  it('tapping a node hands its disc rect to the project page for the zoom', async () => {
    const w = await render({})
    const disc = w.find('[data-node="w1-p3"] [data-disc]').element as HTMLElement
    disc.getBoundingClientRect = () => ({ left: 10, top: 20, width: 88, height: 88 }) as DOMRect
    takeZoomOrigin()
    w.find('[data-node="w1-p3"]').element.addEventListener('click', (e) => e.preventDefault(), { once: true })
    await w.find('[data-node="w1-p3"]').trigger('click')
    expect(takeZoomOrigin()).toMatchObject({ left: 10, top: 20, width: 88 })
  })
})
