import { describe, it, expect, vi, afterEach } from 'vitest'
import { oneShot, zoomIn, zoomOut, setZoomOrigin, takeZoomOrigin, setLeaving, takeLeaving } from '../../lib/flight'

type Rect = { left: number; top: number; width: number; height: number }
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height }) as DOMRect
function el(box: Rect) {
  const animate = vi.fn(() => ({}) as Animation)
  return { animate, getBoundingClientRect: () => box as DOMRect } as unknown as HTMLElement & { animate: typeof animate }
}
const frames = (e: { animate: ReturnType<typeof vi.fn> }) => e.animate.mock.calls[0]![0] as Keyframe[]
const opts = (e: { animate: ReturnType<typeof vi.fn> }) => e.animate.mock.calls[0]![1] as KeyframeAnimationOptions

describe('map ⇄ project zoom', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('zoomIn grows the player out of the node rect (FLIP, transform only, ≤ 400 ms)', () => {
    const e = el({ left: 0, top: 0, width: 1000, height: 600 })
    zoomIn(e, rect(100, 200, 100, 60)) // node centre (150, 230); player centre (500, 300)
    const [from, to] = frames(e)
    expect(from!.transform).toBe('translate(-350px, -70px) scale(0.1, 0.1)')
    expect(to!.transform).toBe('translate(0, 0) scale(1, 1)')
    expect(Object.keys(from!).sort()).toEqual(['opacity', 'transform'])
    expect(opts(e).duration).toBeLessThanOrEqual(400)
  })

  it('zoomIn without a node rect falls back to a 150 ms fade', () => {
    const e = el({ left: 0, top: 0, width: 1000, height: 600 })
    zoomIn(e, null)
    expect(frames(e)).toEqual([{ opacity: 0 }, { opacity: 1 }])
    expect(opts(e).duration).toBe(150)
  })

  it('zoomIn under reduced motion is a fade even with a rect', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const e = el({ left: 0, top: 0, width: 1000, height: 600 })
    zoomIn(e, rect(100, 200, 100, 60))
    expect(frames(e)).toEqual([{ opacity: 0 }, { opacity: 1 }])
  })

  it('zoomOut scales the map back down around the node it came from', () => {
    const e = el({ left: 10, top: 20, width: 1000, height: 500 })
    zoomOut(e, rect(110, 220, 80, 80)) // node centre (150, 260) → origin (140, 240) in the map box
    const [from, to] = frames(e)
    expect(from).toMatchObject({ transformOrigin: '140px 240px', transform: 'scale(3)', opacity: 0 })
    expect(to).toMatchObject({ transform: 'scale(1)', opacity: 1 })
    expect(opts(e).duration).toBeLessThanOrEqual(400)
  })

  it('zoomOut without a rect (or with an empty one) fades', () => {
    for (const r of [null, rect(0, 0, 0, 0)]) {
      const e = el({ left: 0, top: 0, width: 1000, height: 500 })
      zoomOut(e, r)
      expect(frames(e)).toEqual([{ opacity: 0 }, { opacity: 1 }])
    }
  })

  it('origin and leaving hand-offs are one-shot', () => {
    setZoomOrigin(rect(1, 2, 3, 4))
    expect(takeZoomOrigin()).not.toBeNull()
    expect(takeZoomOrigin()).toBeNull()
    setLeaving({ projectId: 'w1-p1', completed: true })
    expect(takeLeaving()).toEqual({ projectId: 'w1-p1', completed: true })
    expect(takeLeaving()).toBeNull()
  })
})

describe('oneShot', () => {
  it('hands a value over once', () => {
    const s = oneShot<number>()
    expect(s.take()).toBeNull()
    s.set(3)
    expect(s.take()).toBe(3)
    expect(s.take()).toBeNull()
    s.set(4)
    s.set(null)
    expect(s.take()).toBeNull()
  })
  it('each one-shot is separate', () => {
    const a = oneShot<string>(), b = oneShot<string>()
    a.set('a')
    expect(b.take()).toBeNull()
    expect(a.take()).toBe('a')
  })
})
