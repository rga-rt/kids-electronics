import { describe, it, expect, vi, afterEach } from 'vitest'
import { ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useHealthTicker } from '~/composables/useHealthTicker'
import { useWorkbenchStore } from '~/stores/workbench'
import { solve } from '~/engine/solve'
import type { SolveResult } from '~/engine/types'

afterEach(() => { vi.useRealTimers() })

describe('useHealthTicker', () => {
  it('resets overload time when the result is not ok', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    setActivePinia(createPinia())
    const store = useWorkbenchStore()
    store.loadDoc({
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 9 } },
        { id: 'led', kind: 'led', x: 0, y: 0, rotation: 0, params: { color: 'red' } },
      ],
      wires: [{ id: 'w1', from: 'bat:a', to: 'led:a' }, { id: 'w2', from: 'led:b', to: 'bat:b' }],
    })
    const result = ref<SolveResult | null>(solve(store.netlist))
    const t = useHealthTicker({ store, result, onPop: () => {} })
    await vi.advanceTimersByTimeAsync(400)
    expect(store.health.led!.overloadedMs).toBeGreaterThan(300)
    result.value = { ok: false, reason: 'no-converge' }
    await vi.advanceTimersByTimeAsync(50)
    expect(store.health.led!.overloadedMs).toBe(0)
    expect(store.health.led!.popped).toBe(false)
    t.stop()
  })
})
