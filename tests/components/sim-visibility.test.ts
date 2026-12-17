import { describe, it, expect, vi, afterEach } from 'vitest'
import { effectScope } from 'vue'
import { useSimulation } from '~/composables/useSimulation'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('useSimulation composable: visibility', () => {
  it('listens to visibilitychange, pauses when hidden, resumes when visible, and removes the listener on dispose', () => {
    const posted: unknown[] = []
    class FakeWorker { onmessage = null; onerror = null; onmessageerror = null; postMessage(m: unknown) { posted.push(m) } terminate() {} }
    vi.stubGlobal('Worker', FakeWorker)
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    const scope = effectScope()
    scope.run(() => useSimulation())
    expect(add.mock.calls.filter(c => c[0] === 'visibilitychange')).toHaveLength(1)
    const hidden = vi.spyOn(document, 'hidden', 'get')
    hidden.mockReturnValue(true); document.dispatchEvent(new Event('visibilitychange'))
    hidden.mockReturnValue(false); document.dispatchEvent(new Event('visibilitychange'))
    expect(posted).toEqual([{ type: 'pause' }, { type: 'resume' }])
    scope.stop()
    expect(remove.mock.calls.filter(c => c[0] === 'visibilitychange')).toHaveLength(1)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(posted).toHaveLength(2)
  })

  it('a tab that is hidden at load pauses before the first run', () => {
    const posted: unknown[] = []
    class FakeWorker { onmessage = null; onerror = null; onmessageerror = null; postMessage(m: unknown) { posted.push(m) } terminate() {} }
    vi.stubGlobal('Worker', FakeWorker)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    const scope = effectScope()
    const sim = scope.run(() => useSimulation())!
    expect(posted).toEqual([{ type: 'pause' }])
    sim.request({ parts: [{ id: 'C', kind: 'capacitor', nodes: { a: 'x', b: 'n' }, params: { farads: 100e-6 } }] })
    expect(posted.map((m) => (m as { type: string }).type)).toEqual(['pause', 'run'])
    scope.stop()
  })

  it('stopping the scope terminates the worker and disposes the simulation (the fallback loop is cancelled)', () => {
    let terminated = 0
    let failWorker: (() => void) | null = null
    class FakeWorker {
      onmessage = null; onmessageerror = null
      set onerror(f: (() => void) | null) { failWorker = f }
      postMessage() {}
      terminate() { terminated++ }
    }
    vi.stubGlobal('Worker', FakeWorker)
    const raf = vi.fn(() => 7)
    const caf = vi.fn()
    vi.stubGlobal('requestAnimationFrame', raf)
    vi.stubGlobal('cancelAnimationFrame', caf)
    const scope = effectScope()
    const sim = scope.run(() => useSimulation())!
    sim.request({ parts: [{ id: 'C', kind: 'capacitor', nodes: { a: 'x', b: 'n' }, params: { farads: 100e-6 } }] })
    failWorker!() // the worker dies: the time loop now runs here, on requestAnimationFrame
    expect(terminated).toBe(1)
    expect(raf).toHaveBeenCalled()
    caf.mockClear()
    scope.stop()
    expect(terminated).toBe(2)
    expect(caf).toHaveBeenCalledWith(7)
  })
})
