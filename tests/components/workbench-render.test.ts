import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { solve } from '~/engine/solve'
import type { CircuitDoc } from '~/lib/circuit/doc'

const motion = vi.hoisted(() => ({ reduced: false }))

vi.mock('~/composables/useMotion', () => ({
  useMotion: () => ({ reduced: ref(motion.reduced) }),
}))

vi.mock('~/composables/useSimulation', async () => {
  const { createSimulation } = await vi.importActual<typeof import('~/composables/useSimulation')>(
    '~/composables/useSimulation',
  )
  return {
    useSimulation: () => {
      const sim = createSimulation((m) => {
        if (m.type === 'solve') sim.receive({ type: 'result', seq: m.seq, result: solve(m.netlist) } as never)
      })
      return sim
    },
  }
})

const base: CircuitDoc = {
  parts: [
    { id: 'B', kind: 'battery', x: 200, y: 200, rotation: 0, params: { voltage: 3 } },
    { id: 'L', kind: 'lamp', x: 500, y: 200, rotation: 0, params: {} },
  ],
  wires: [
    { id: 'w1', from: 'B:a', to: 'L:a' },
    { id: 'w2', from: 'L:b', to: 'B:b' },
  ],
}

const withSwitch = (closed: boolean): CircuitDoc => ({
  parts: [
    base.parts[0]!,
    { id: 'S', kind: 'switch', x: 350, y: 100, rotation: 0, params: { closed } },
    base.parts[1]!,
  ],
  wires: [
    { id: 'w1', from: 'B:a', to: 'S:a' },
    { id: 'w2', from: 'S:b', to: 'L:a' },
    { id: 'w3', from: 'L:b', to: 'B:b' },
  ],
})

async function render(doc: CircuitDoc) {
  const store = useWorkbenchStore()
  store.loadDoc(doc)
  const w = await mountSuspended(Workbench, { props: { tray: [] } })
  await flushPromises()
  return w
}

describe('Workbench rendering', () => {
  beforeEach(() => {
    motion.reduced = false
  })

  it('lights the lamp from the simulation', async () => {
    const w = await render(base)
    const lamp = w.find('[data-part-id="L"]')
    expect(lamp.attributes('data-lit')).toBe('0.83')
    expect(lamp.attributes('data-state')).toBe('ok')
  })

  it('shows lit 0 with the switch open', async () => {
    const w = await render(withSwitch(false))
    expect(w.find('[data-part-id="L"]').attributes('data-lit')).toBe('0')
  })

  it('animates current dots when motion is allowed', async () => {
    const w = await render(base)
    expect(w.findAll('.flow-animating').length).toBeGreaterThan(0)
  })

  it('has no animated dots with reduced motion', async () => {
    motion.reduced = true
    const w = await render(base)
    expect(w.findAll('.flow-animating').length).toBe(0)
  })

  it('has terminal hit circles of at least r 22', async () => {
    const w = await render(base)
    const hits = w.findAll('[data-terminal]')
    expect(hits.length).toBe(4)
    for (const h of hits) expect(Number(h.attributes('r'))).toBeGreaterThanOrEqual(22)
  })
})
