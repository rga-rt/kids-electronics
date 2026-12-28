import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import WorldMap from '~/components/map/WorldMap.vue'
import { mapLayout } from '~/components/map/layout'
import { WORLD_1 } from '~/content/world-1'
import { WORLD_2 } from '~/content/world-2'
import { WORLD_3 } from '~/content/world-3'
import { ALL_PROJECTS, WORLDS } from '~/content/worlds'
import type { ProjectProgress } from '~/lib/storage'
import { takeZoomOrigin } from '~/lib/flight'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(motion.reduced) }) }))

const done = (stars: 0 | 1 | 2 | 3): ProjectProgress => ({ stars, hintsUsed: 0, completedAt: 1 })
const allOf1 = (stars: 2 | 3) => Object.fromEntries(WORLD_1.map((p) => [p.id, done(stars)]))
const mounted: Array<{ unmount(): void }> = []
async function render(progress: Record<string, ProjectProgress>, extra: Record<string, unknown> = {}) {
  const w = await mountSuspended(WorldMap, { props: { worlds: WORLDS, progress, ...extra } })
  mounted.push(w)
  await flushPromises()
  return w
}
const narrowScreen = () =>
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (q) => ({ matches: q.includes('max-width'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
  )

describe('world map layout', () => {
  const sizes = [5, 6, 6]

  it.each([true, false])('puts every node of the three worlds in one list, in three sections (narrow: %s)', (narrow) => {
    const l = mapLayout(narrow, sizes)
    expect(l.vertical).toBe(narrow)
    expect(l.nodes).toHaveLength(17)
    expect(l.sections.map(({ start, end }) => ({ start, end }))).toEqual([
      { start: 0, end: 5 },
      { start: 5, end: 11 },
      { start: 11, end: 17 },
    ])
    for (const n of l.nodes) {
      expect(n.x).toBeGreaterThan(0)
      expect(n.x).toBeLessThan(l.w)
      expect(n.y).toBeGreaterThan(0)
      expect(n.y).toBeLessThan(l.h)
    }
  })

  it('tall: nodes are at least 200 units apart, so labels never overlap, and World 2 sits below World 1', () => {
    const l = mapLayout(true, sizes)
    for (let i = 1; i < l.nodes.length; i++) expect(l.nodes[i]!.y - l.nodes[i - 1]!.y).toBeGreaterThanOrEqual(200)
    // The World 2 header has its own room between the two worlds.
    const header = l.sections[1]!.header
    expect(header.y).toBeGreaterThan(l.nodes[4]!.y + 140)
    expect(header.y).toBeLessThan(l.nodes[5]!.y - 100)
    // So does the World 3 header, below World 2.
    const header3 = l.sections[2]!.header
    expect(header3.y).toBeGreaterThan(l.nodes[10]!.y + 140)
    expect(header3.y).toBeLessThan(l.nodes[11]!.y - 100)
  })

  it('wide: World 2 is a second row under World 1, and no two nodes crowd each other', () => {
    const l = mapLayout(false, sizes)
    const row1 = l.nodes.slice(0, 5), row2 = l.nodes.slice(5, 11)
    expect(Math.max(...row1.map((n) => n.y))).toBeLessThan(Math.min(...row2.map((n) => n.y)))
    for (const row of [row1, row2]) {
      for (let i = 1; i < row.length; i++) expect(Math.abs(row[i]!.x - row[i - 1]!.x)).toBeGreaterThanOrEqual(150)
    }
    // The path snakes: World 2 starts right under where World 1 ends.
    expect(l.nodes[5]!.x).toBe(l.nodes[4]!.x)
    // World 3 is a third row, starting right under where World 2 ends (the snake winds back to the left).
    const row3 = l.nodes.slice(11)
    expect(Math.max(...row2.map((n) => n.y))).toBeLessThan(Math.min(...row3.map((n) => n.y)))
    for (let i = 1; i < row3.length; i++) expect(Math.abs(row3[i]!.x - row3[i - 1]!.x)).toBeGreaterThanOrEqual(150)
    expect(l.nodes[11]!.x).toBe(l.nodes[10]!.x)
  })
})

describe('world map', () => {
  beforeEach(() => { motion.reduced = false })
  afterEach(() => {
    for (const m of mounted.splice(0)) m.unmount()
    vi.restoreAllMocks()
  })

  it('shows the four worlds: 25 nodes in path order, each under its world header, numbered per world', async () => {
    const w = await render({})
    const nodes = w.findAll('[data-node]')
    expect(nodes.map((n) => n.attributes('data-node'))).toEqual(ALL_PROJECTS.map((p) => p.id))
    expect(w.findAll('[data-world-header]').map((h) => h.text())).toEqual(['Mundo 1: El circuito', 'Mundo 2: Control', 'Mundo 3: Sensores', 'Mundo 4: Tiempo'])
    expect(w.find('[data-node="w2-p1"] [data-disc]').text()).toBe('1')
    expect(w.find('[data-node="w2-p6"] [data-disc]').text()).toBe('6')
    expect(w.find('[data-node="w3-p1"] [data-disc]').text()).toBe('1')
    expect(w.find('[data-node="w4-p5"] [data-disc]').text()).toBe('5')
    expect(w.find('[data-node="w4-p7"] [data-disc]').text()).toBe('7')
    expect(w.find('[data-node="w4-p8"] [data-disc]').text()).toBe('8')
    // Headers and nodes come in reading order, so a screen reader hears each world before its projects.
    const order = w.findAll('[data-world-header], [data-node]').map((e) => e.attributes('data-node') ?? e.text())
    expect(order[0]).toBe('Mundo 1: El circuito')
    expect(order[order.indexOf('w2-p1') - 1]).toBe('Mundo 2: Control')
    expect(order[order.indexOf('w3-p1') - 1]).toBe('Mundo 3: Sensores')
    expect(order[order.indexOf('w4-p1') - 1]).toBe('Mundo 4: Tiempo')
  })

  it('recommends w1-p2 when w1-p1 has 3 stars, and every node is a link', async () => {
    const w = await render({ 'w1-p1': done(3) })
    const nodes = w.findAll('[data-node]')
    expect(nodes).toHaveLength(25)
    for (const n of nodes) {
      expect(n.element.tagName).toBe('A')
      expect(n.attributes('href')).toBe(`/proyecto/${n.attributes('data-node')}`)
    }
    expect(w.find('[data-node="w1-p2"]').attributes('data-recommended')).toBe('true')
    expect(w.findAll('[data-recommended="true"]')).toHaveLength(1)
    expect(w.find('[data-node="w1-p1"]').attributes('data-stars')).toBe('3')
    expect(w.find('[data-node="w1-p1"]').findAll('[data-star-filled="true"]')).toHaveLength(3)
  })

  it('with all of World 1 at 2 stars or more, w2-p1 is recommended', async () => {
    const w = await render(allOf1(2))
    expect(w.find('[data-node="w2-p1"]').attributes('data-recommended')).toBe('true')
    expect(w.findAll('[data-recommended="true"]')).toHaveLength(1)
  })

  it('with all of World 2 done too, the recommendation continues into w3-p1', async () => {
    const w = await render({ ...allOf1(2), ...Object.fromEntries(WORLD_2.map((p) => [p.id, done(2)])) })
    expect(w.find('[data-node="w3-p1"]').attributes('data-recommended')).toBe('true')
    expect(w.findAll('[data-recommended="true"]')).toHaveLength(1)
  })

  it('with all of World 3 done too, the recommendation continues into w4-p1', async () => {
    const w = await render({ ...allOf1(2), ...Object.fromEntries([...WORLD_2, ...WORLD_3].map((p) => [p.id, done(2)])) })
    expect(w.find('[data-node="w4-p1"]').attributes('data-recommended')).toBe('true')
    expect(w.findAll('[data-recommended="true"]')).toHaveLength(1)
  })

  it('gating stays soft: stars in World 2 never move the recommendation past an unfinished World 1 project', async () => {
    const w = await render({ 'w1-p1': done(3), 'w2-p1': done(3) })
    expect(w.find('[data-node="w1-p2"]').attributes('data-recommended')).toBe('true')
  })

  it('a project with only 1 star stays recommended', async () => {
    const w = await render({ 'w1-p1': done(1) })
    expect(w.find('[data-node="w1-p1"]').attributes('data-recommended')).toBe('true')
  })

  it('each world has its own glowing path, and a joining wire lights up when a world ends', async () => {
    const hidden = (s: { attributes(n: string): string | undefined }) => (s.attributes('style') ?? '').includes('display: none')
    const off = await render({})
    expect(off.findAll('[data-lit-segment]').every(hidden)).toBe(true)
    const w = await render({ 'w1-p5': done(2), 'w2-p1': done(2), 'w2-p6': done(2), 'w3-p6': done(2), 'w4-p1': done(2) })
    const join = w.findAll('[data-join-wire]')
    expect(join).toHaveLength(3)
    const lit = w.findAll('[data-lit-segment]')
    expect(lit).toHaveLength(24)
    // World 1, the join, World 2, the join, World 3, the join, World 4: five colours (the joins share one).
    expect(new Set([lit[0]!, lit[4]!, lit[5]!, lit[10]!, lit[11]!, lit[17]!].map((s) => s.attributes('stroke')))).toEqual(new Set(['var(--cyan)', 'var(--lilac)', 'var(--magenta)', 'var(--lime)', 'var(--amber)']))
    expect(lit[4]!.attributes('data-join-wire')).toBeDefined()
    expect(lit[10]!.attributes('data-join-wire')).toBeDefined()
    expect(lit[16]!.attributes('data-join-wire')).toBeDefined()
    expect(hidden(lit[4]!)).toBe(false)
    expect(hidden(lit[10]!)).toBe(false)
    expect(hidden(lit[16]!)).toBe(false)
    expect(hidden(lit[17]!)).toBe(false)
    expect(hidden(lit[0]!)).toBe(true)
  })

  it('the recommended node pulses, and a just-completed project sends a pulse along the path', async () => {
    const w = await render({ 'w1-p1': done(2) }, { justCompleted: 'w1-p1' })
    expect(w.find('[data-node="w1-p2"] .node-pulse').exists()).toBe(true)
    expect(w.find('[data-path-pulse]').exists()).toBe(true)
  })

  it('the pulse travels across the world boundary, from w1-p5 to w2-p1', async () => {
    const frames: Keyframe[][] = []
    const proto = Element.prototype as unknown as { animate?: unknown }
    const original = proto.animate
    proto.animate = function (k: Keyframe[]) { frames.push(k); return {} }
    try {
      const w = await render(allOf1(2), { justCompleted: 'w1-p5' })
      expect(w.find('[data-path-pulse]').exists()).toBe(true)
      const { nodes } = mapLayout(false, [5, 6, 6])
      const at = (i: number) => `translate(${nodes[i]!.x}px, ${nodes[i]!.y}px)`
      expect(frames.at(-1)![0]!.transform).toBe(at(4))
      expect(frames.at(-1)!.at(-1)!.transform).toBe(at(5))
    } finally {
      proto.animate = original
    }
  })

  it('the pulse also crosses from w2-p6 to w3-p1', async () => {
    const frames: Keyframe[][] = []
    const proto = Element.prototype as unknown as { animate?: unknown }
    const original = proto.animate
    proto.animate = function (k: Keyframe[]) { frames.push(k); return {} }
    try {
      const w = await render({ ...allOf1(2), ...Object.fromEntries(WORLD_2.map((p) => [p.id, done(2)])) }, { justCompleted: 'w2-p6' })
      expect(w.find('[data-path-pulse]').exists()).toBe(true)
      const { nodes } = mapLayout(false, [5, 6, 6])
      expect(frames.at(-1)!.at(-1)!.transform).toBe(`translate(${nodes[11]!.x}px, ${nodes[11]!.y}px)`)
    } finally {
      proto.animate = original
    }
  })

  it('finishing the very last project sends no pulse', async () => {
    const w = await render({}, { justCompleted: 'w4-p8' })
    expect(w.find('[data-path-pulse]').exists()).toBe(false)
  })

  it('reduced motion: no pulse animation class, static highlights instead', async () => {
    motion.reduced = true
    const w = await render({ 'w1-p1': done(2) }, { justCompleted: 'w1-p1' })
    expect(w.find('.node-pulse').exists()).toBe(false)
    expect(w.find('[data-path-pulse]').exists()).toBe(false)
    expect(w.find('[data-node="w1-p2"] [data-static-highlight]').exists()).toBe(true)
    expect(w.findAll('.spark, .bounce')).toHaveLength(0)
  })

  it('a narrow screen gets the tall layout: 25 nodes, each at its own height', async () => {
    narrowScreen()
    const w = await render({})
    const nodes = w.findAll('[data-node]')
    expect(nodes).toHaveLength(25)
    const l = mapLayout(true, [5, 6, 6, 8])
    expect(w.find('svg[data-map-wires]').attributes('viewBox')).toBe(`0 0 ${l.w} ${l.h}`)
    const tops = nodes.map((n) => parseFloat((n.element as HTMLElement).style.top))
    for (let i = 1; i < tops.length; i++) expect(((tops[i]! - tops[i - 1]!) / 100) * l.h).toBeGreaterThanOrEqual(199.9)
  })

  it('wide: a row of eight gets narrower labels (its nodes sit closer), the shorter rows keep theirs', async () => {
    const w = await render({})
    for (const n of w.findAll('[data-node]')) {
      const eight = n.attributes('data-node')!.startsWith('w4-')
      expect(n.classes('w-22'), n.attributes('data-node')).toBe(eight)
      expect(n.classes('w-[8.25rem]'), n.attributes('data-node')).toBe(!eight)
    }
  })

  it('tapping a node hands its disc rect to the project page for the zoom', async () => {
    const w = await render({})
    const disc = w.find('[data-node="w2-p3"] [data-disc]').element as HTMLElement
    disc.getBoundingClientRect = () => ({ left: 10, top: 20, width: 88, height: 88 }) as DOMRect
    takeZoomOrigin()
    w.find('[data-node="w2-p3"]').element.addEventListener('click', (e) => e.preventDefault(), { once: true })
    await w.find('[data-node="w2-p3"]').trigger('click')
    expect(takeZoomOrigin()).toMatchObject({ left: 10, top: 20, width: 88 })
  })
})

describe('world map screen-reader labels', () => {
  afterEach(() => {
    for (const m of mounted.splice(0)) m.unmount()
  })

  it('name the world of each node, so "Proyecto 1" is never said twice the same way', async () => {
    const w = await render({ 'w2-p1': done(2) })
    const label = (id: string) => w.find(`[data-node="${id}"]`).attributes('aria-label')!
    expect(label('w1-p1')).toMatch(/^Mundo 1: El circuito\. Proyecto 1: .+\. 0 de 3 estrellas$/)
    expect(label('w2-p1')).toMatch(/^Mundo 2: Control\. Proyecto 1: .+\. 2 de 3 estrellas$/)
    expect(label('w3-p1')).toMatch(/^Mundo 3: Sensores\. Proyecto 1: El medidor\. 0 de 3 estrellas$/)
    const labels = ALL_PROJECTS.map((p) => label(p.id))
    expect(new Set(labels).size).toBe(labels.length)
  })
})

describe('world map after skipping World 1', () => {
  afterEach(() => {
    for (const m of mounted.splice(0)) m.unmount()
  })

  it('recommends the first World 2 project, keeps World 1 tappable and starless, and offers the way back', async () => {
    const w = await render({}, { skipWorld1: true })
    expect(w.find('[data-node="w2-p1"]').attributes('data-recommended')).toBe('true')
    expect(w.findAll('[data-recommended="true"]')).toHaveLength(1)
    for (const p of WORLD_1) {
      const n = w.find(`[data-node="${p.id}"]`)
      expect(n.attributes('href')).toBe(`/proyecto/${p.id}`)
      expect(n.attributes('data-stars')).toBe('0')
    }
    const back = w.find('[data-action="back-to-world-1"]')
    expect(back.element.tagName).toBe('BUTTON')
    expect(back.text()).toBe('Volver al Mundo 1')
    expect(back.classes()).toContain('min-h-12')
    await back.trigger('click')
    expect(w.emitted('back')).toHaveLength(1)
  })

  it('without the skip there is no way-back link and World 1 leads', async () => {
    const w = await render({}, { skipWorld1: false })
    expect(w.find('[data-action="back-to-world-1"]').exists()).toBe(false)
    expect(w.find('[data-node="w1-p1"]').attributes('data-recommended')).toBe('true')
  })
})
