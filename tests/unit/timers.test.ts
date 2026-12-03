import { describe, it, expect, vi, afterEach } from 'vitest'
import { effectScope } from 'vue'
import { useTimers } from '../../composables/useTimers'

afterEach(() => { vi.useRealTimers() })

describe('useTimers', () => {
  it('runs a scheduled callback once, after its delay', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    useTimers().later(100, fn)
    vi.advanceTimersByTime(99)
    expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('cancel drops one timer, clear drops them all', () => {
    vi.useFakeTimers()
    const a = vi.fn(), b = vi.fn(), c = vi.fn()
    const timers = useTimers()
    const h = timers.later(10, a)
    timers.later(10, b)
    timers.cancel(h)
    timers.cancel(null)
    vi.advanceTimersByTime(10)
    expect(a).not.toHaveBeenCalled()
    expect(b).toHaveBeenCalledTimes(1)
    timers.later(10, c)
    timers.clear()
    vi.advanceTimersByTime(10)
    expect(c).not.toHaveBeenCalled()
  })

  it('clears everything pending when its scope is disposed', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    const scope = effectScope()
    scope.run(() => useTimers().later(10, fn))
    scope.stop()
    vi.advanceTimersByTime(10)
    expect(fn).not.toHaveBeenCalled()
  })
})
