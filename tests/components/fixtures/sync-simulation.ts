// A stand-in for composables/useSimulation without a worker: every request is solved and answered in the same
// tick. Use: vi.mock('~/composables/useSimulation', () => import('./fixtures/sync-simulation'))
import { vi } from 'vitest'
import { solve } from '~/engine/solve'

const { createSimulation } = await vi.importActual<typeof import('~/composables/useSimulation')>('~/composables/useSimulation')

export function useSimulation() {
  const sim = createSimulation((m) => {
    if (m.type === 'solve') sim.receive({ type: 'result', seq: m.seq, result: solve(m.netlist) } as never)
  })
  return sim
}
