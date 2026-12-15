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
})
