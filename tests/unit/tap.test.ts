import { describe, it, expect, vi } from 'vitest'
import { tap } from '../../lib/tap'

type Ev = { pointerType?: string; isPrimary?: boolean; clientX?: number; clientY?: number; pointerId?: number; timeStamp?: number }
const ev = (e: Ev = {}) => ({ pointerType: 'touch', isPrimary: true, clientX: 10, clientY: 10, pointerId: 1, timeStamp: 0, ...e }) as unknown as PointerEvent
const click = (t = 0) => ({ timeStamp: t }) as unknown as MouseEvent

describe('tap', () => {
  it('fires on a touch lift without waiting for the browser click', () => {
    const fn = vi.fn()
    const h = tap(fn)
    h.onPointerdown(ev())
    h.onPointerup(ev({ timeStamp: 50 }))
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('ignores the click that follows a handled touch tap', () => {
    const fn = vi.fn()
    const h = tap(fn)
    h.onPointerdown(ev())
    h.onPointerup(ev({ timeStamp: 50 }))
    h.onClick(click(120))
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('mouse and keyboard still work through click', () => {
    const fn = vi.fn()
    const h = tap(fn)
    h.onPointerdown(ev({ pointerType: 'mouse' }))
    h.onPointerup(ev({ pointerType: 'mouse', timeStamp: 50 }))
    expect(fn).not.toHaveBeenCalled()
    h.onClick(click(60))
    h.onClick(click(5000)) // keyboard Enter later
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('a finger that slides away is not a tap', () => {
    const fn = vi.fn()
    const h = tap(fn)
    h.onPointerdown(ev())
    h.onPointerup(ev({ clientX: 40, timeStamp: 50 }))
    expect(fn).not.toHaveBeenCalled()
  })

  it('a lift without a matching press (or after cancel) does nothing', () => {
    const fn = vi.fn()
    const h = tap(fn)
    h.onPointerup(ev())
    h.onPointerdown(ev())
    h.onPointercancel()
    h.onPointerup(ev({ timeStamp: 50 }))
    expect(fn).not.toHaveBeenCalled()
  })

  it('a later click (well after the tap) still counts', () => {
    const fn = vi.fn()
    const h = tap(fn)
    h.onPointerdown(ev())
    h.onPointerup(ev({ timeStamp: 50 }))
    h.onClick(click(2000))
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
