import { describe, it, expect, vi } from 'vitest'
import { capturePointer, pointInEl } from '../../lib/dom'

const el = (left: number, top: number, width: number, height: number) =>
  ({ getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }) }) as unknown as Element

describe('pointInEl', () => {
  it('is true inside the box, edges included', () => {
    expect(pointInEl(el(10, 20, 100, 50), 10, 20)).toBe(true)
    expect(pointInEl(el(10, 20, 100, 50), 60, 40)).toBe(true)
    expect(pointInEl(el(10, 20, 100, 50), 110, 70)).toBe(true)
  })
  it('is false outside, for a collapsed box, and for no element', () => {
    expect(pointInEl(el(10, 20, 100, 50), 9, 40)).toBe(false)
    expect(pointInEl(el(10, 20, 100, 50), 60, 71)).toBe(false)
    expect(pointInEl(el(10, 20, 0, 50), 10, 30)).toBe(false)
    expect(pointInEl(null, 0, 0)).toBe(false)
  })
})

describe('capturePointer', () => {
  const on = (currentTarget: unknown) => ({ pointerId: 7, currentTarget }) as unknown as PointerEvent
  it('captures the pointer on the element that heard it', () => {
    const setPointerCapture = vi.fn()
    capturePointer(on({ setPointerCapture }))
    expect(setPointerCapture).toHaveBeenCalledWith(7)
  })
  it('never throws: a synthetic pointer, no support, or no element', () => {
    expect(() => capturePointer(on({ setPointerCapture: () => { throw new Error('InvalidPointerId') } }))).not.toThrow()
    expect(() => capturePointer(on({}))).not.toThrow()
    expect(() => capturePointer(on(null))).not.toThrow()
  })
})
