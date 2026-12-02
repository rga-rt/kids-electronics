import { describe, it, expect, vi, afterEach } from 'vitest'
import { ref } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import Workbench from '~/components/workbench/Workbench.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { solve } from '~/engine/solve'
import type { CircuitDoc } from '~/lib/circuit/doc'
import type { Netlist, SolveResult } from '~/engine/types'

// The worker never answers and then crashes; `local` stands in for the main-thread solver.
const ctl = vi.hoisted(() => ({ local: null as null | ((n: Netlist) => SolveResult), sim: null as null | { fail(): void } }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(false) }) }))
vi.mock('~/composables/useSimulation', async () => {
  const { createSimulation } = await vi.importActual<typeof import('~/composables/useSimulation')>('~/composables/useSimulation')
  return {
    useSimulation: () => {
      const sim = createSimulation(() => {}, (n) => ctl.local!(n))
      ctl.sim = sim
      return sim
    },
  }
})

const loop: CircuitDoc = {
  parts: [
    { id: 'B', kind: 'battery', x: 200, y: 200, rotation: 0, params: { voltage: 3 } },
    { id: 'L', kind: 'lamp', x: 500, y: 200, rotation: 0, params: {} },
  ],
  wires: [{ id: 'w1', from: 'B:a', to: 'L:a' }, { id: 'w2', from: 'L:b', to: 'B:b' }],
}

describe('workbench after a worker failure', () => {
  afterEach(() => vi.useRealTimers())

  it('keeps solving on the main thread: the lamp lights, and no toast', async () => {
    ctl.local = solve
    useWorkbenchStore().loadDoc(loop)
    const w = await mountSuspended(Workbench)
    ctl.sim!.fail()
    await flushPromises()
    expect(Number(w.find('[data-part-id="L"]').attributes('data-lit'))).toBeGreaterThan(0.5)
    expect(w.find('[data-toast="sim-confused"]').exists()).toBe(false)
    w.unmount()
  })

  it('shows a friendly message once if even the main thread cannot solve it, then hides it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    ctl.local = () => ({ ok: false, reason: 'no-converge' })
    const store = useWorkbenchStore()
    store.loadDoc(loop)
    const w = await mountSuspended(Workbench)
    ctl.sim!.fail()
    await flushPromises()
    const toast = w.find('[data-toast="sim-confused"]')
    expect(toast.text()).toBe('Este circuito me confundió. Prueba moviendo un cable.')
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(w.find('[data-toast="sim-confused"]').exists()).toBe(false)
    // Another unsolvable edit: the message is not repeated.
    store.removeWire('w2')
    await flushPromises()
    expect(w.find('[data-toast="sim-confused"]').exists()).toBe(false)
    w.unmount()
  })
})
