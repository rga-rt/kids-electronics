import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'

vi.mock('~/lib/sound', () => ({ playSound: vi.fn() }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
vi.mock('~/composables/useSimulation', () => import('./fixtures/sync-simulation'))

const AT = { start: [200, 200], grab: [600, 200], pad: [400, 400], lamp: [800, 400] } as const
type Id = keyof typeof AT
const ptr = (x: number, y: number, id: number) => ({ clientX: x, clientY: y, pointerId: id, button: 0, isPrimary: id === 1 })

enableAutoUnmount(beforeEach)

async function render() {
  const store = useWorkbenchStore()
  const kinds = { start: 'button', grab: 'button', pad: 'touch', lamp: 'lamp' } as const
  store.loadDoc({ parts: (Object.keys(AT) as Id[]).map((id) => ({ id, kind: kinds[id], x: AT[id][0], y: AT[id][1], rotation: 0, params: {} })), wires: [] })
  const w = await mountSuspended(Workbench)
  await flushPromises()
  const svg = w.find('[data-workbench]')
  return {
    store,
    down: (finger: number, id: Id) => w.find(`[data-part-id="${id}"]`).trigger('pointerdown', ptr(AT[id][0], AT[id][1], finger)),
    downAt: (finger: number, x: number, y: number) => svg.trigger('pointerdown', ptr(x, y, finger)),
    move: (finger: number, x: number, y: number) => svg.trigger('pointermove', ptr(x, y, finger)),
    up: (finger: number) => svg.trigger('pointerup', ptr(0, 0, finger)),
    cancel: (finger: number) => svg.trigger('pointercancel', ptr(0, 0, finger)),
    held: () => store.doc.parts.filter((p) => p.params.closed).map((p) => p.id),
    view: () => w.find('[data-canvas-layer]').attributes('transform'),
  }
}

describe('two hands on the workbench', () => {
  it.each([['up', 1], ['up', 2], ['cancel', 1], ['cancel', 2]] as const)('two buttons are held together, and %s of finger %i lets go of its own only', async (how, first) => {
    const b = await render()
    await b.down(1, 'start')
    await b.down(2, 'grab')
    expect(b.held()).toEqual(['start', 'grab'])
    await b[how](first)
    expect(b.held()).toEqual([first === 1 ? 'grab' : 'start'])
    await b[how](first === 1 ? 2 : 1)
    expect(b.held()).toEqual([])
  })

  it('a button and a touch pad work together too', async () => {
    const b = await render()
    await b.down(1, 'pad')
    await b.down(2, 'grab')
    expect(b.held()).toEqual(['grab', 'pad'])
  })

  it('neither finger drags its part or moves the view while both hold', async () => {
    const b = await render()
    const before = { view: b.view(), doc: JSON.stringify(b.store.doc.parts.map((p) => [p.x, p.y])) }
    await b.down(1, 'start')
    await b.down(2, 'grab')
    await b.move(1, 240, 230)
    await b.move(2, 700, 300)
    expect(b.held()).toEqual(['start', 'grab'])
    await b.up(1)
    await b.move(2, 500, 100)
    expect(b.held()).toEqual(['grab'])
    expect(b.view()).toBe(before.view)
    expect(JSON.stringify(b.store.doc.parts.map((p) => [p.x, p.y]))).toBe(before.doc)
    expect(b.store.undoStack).toHaveLength(0)
  })

  it('one button stays held while the other is pressed again and again', async () => {
    const b = await render()
    await b.down(1, 'start')
    await b.down(2, 'grab')
    for (const finger of [3, 4]) {
      await b.up(finger === 3 ? 1 : 3)
      expect(b.held()).toEqual(['grab'])
      await b.down(finger, 'start')
      expect(b.held()).toEqual(['start', 'grab'])
    }
  })

  // Everything else two fingers do is a pinch, and a pinch lets go of every button.
  const zooms = async (b: Awaited<ReturnType<typeof render>>) => {
    const before = b.view()
    await b.move(1, 100, 200)
    expect(b.held()).toEqual([])
    expect(b.view()).not.toBe(before)
  }

  it.each([
    ['the empty board', (b: Awaited<ReturnType<typeof render>>) => b.downAt(2, 500, 550)],
    ['a lamp', (b: Awaited<ReturnType<typeof render>>) => b.down(2, 'lamp')],
    ['the same button', (b: Awaited<ReturnType<typeof render>>) => b.down(2, 'start')],
  ])('a second finger on %s while a button is held is a pinch', async (_name, second) => {
    const b = await render()
    await b.down(1, 'start')
    await second(b)
    await zooms(b)
  })

  it('a second finger on a button is a pinch when the first holds none', async () => {
    const b = await render()
    await b.downAt(1, 500, 550)
    await b.down(2, 'grab')
    await zooms(b)
    const c = await render()
    await c.down(1, 'start')
    await c.move(1, 260, 260) // a drag, no longer a press
    await c.down(2, 'grab')
    expect(c.held()).toEqual([])
  })

  it.each([
    ['the empty board', (b: Awaited<ReturnType<typeof render>>) => b.downAt(3, 500, 550)],
    ['a button that is already held', (b: Awaited<ReturnType<typeof render>>) => b.down(3, 'grab')],
  ])('a third finger on %s lets go of both and pinches; nothing stays pressed', async (_name, third) => {
    const b = await render()
    await b.down(1, 'start')
    await b.down(2, 'grab')
    await third(b)
    await zooms(b)
    for (const f of [1, 2, 3]) await b.up(f)
    expect(b.held()).toEqual([])
    await b.down(4, 'start') // and the board works as before
    expect(b.held()).toEqual(['start'])
    await b.up(4)
    expect(b.held()).toEqual([])
  })
})
