import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import type { CircuitDoc } from '~/lib/circuit/doc'

vi.mock('~/lib/sound', () => ({ playSound: vi.fn() }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
vi.mock('~/composables/useSimulation', () => import('./fixtures/sync-simulation'))

const ptr = (x: number, y: number, id = 1) => ({ clientX: x, clientY: y, pointerId: id, button: 0, isPrimary: true })
const doc = (): CircuitDoc => ({ parts: [{ id: 't1', kind: 'touch', x: 300, y: 200, rotation: 0, params: {} }], wires: [] })

enableAutoUnmount(beforeEach)

async function render() {
  const store = useWorkbenchStore()
  store.loadDoc(doc())
  const w = await mountSuspended(Workbench)
  await flushPromises()
  return { w, store, svg: w.find('[data-workbench]'), pad: () => w.find('[data-part-id="t1"]'), closed: () => store.doc.parts[0]!.params.closed }
}

describe('touch pad on the workbench', () => {
  it('is held only while the pointer is down', async () => {
    const { store, svg, pad, closed } = await render()
    await pad().trigger('pointerdown', ptr(300, 200))
    expect(closed()).toBe(true)
    await svg.trigger('pointerup', ptr(300, 200))
    expect(closed()).toBeFalsy()
    expect(store.undoStack).toHaveLength(0)
  })

  it('is released when the press turns into a drag', async () => {
    const { svg, pad, closed } = await render()
    await pad().trigger('pointerdown', ptr(300, 200))
    expect(closed()).toBe(true)
    await svg.trigger('pointermove', ptr(380, 260))
    expect(closed()).toBeFalsy()
    await svg.trigger('pointerup', ptr(380, 260))
    expect(closed()).toBeFalsy()
  })

  it('Space down holds it and Space up releases it; auto-repeat changes nothing', async () => {
    const { pad, closed } = await render()
    await pad().trigger('keydown', { key: ' ' })
    expect(closed()).toBe(true)
    await pad().trigger('keydown', { key: ' ', repeat: true })
    expect(closed()).toBe(true)
    await pad().trigger('keyup', { key: ' ' })
    expect(closed()).toBeFalsy()
  })

  it('focus loss releases it', async () => {
    const { w, pad, closed } = await render()
    await pad().trigger('keydown', { key: ' ' })
    expect(closed()).toBe(true)
    await w.find('[data-workbench]').element.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    window.dispatchEvent(new Event('blur'))
    await flushPromises()
    expect(closed()).toBeFalsy()
  })

  it('undo never brings back a held pad', async () => {
    const { store, pad } = await render()
    await pad().trigger('pointerdown', ptr(300, 200))
    store.movePart('t1', 340, 200, true)
    expect(store.undoStack.every((d) => d.parts.every((p) => !p.params.closed))).toBe(true)
    store.undo()
    expect(store.doc.parts[0]!.params.closed).toBeFalsy()
  })
})
