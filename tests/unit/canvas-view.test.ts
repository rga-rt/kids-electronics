import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { BASE, PORTRAIT_MIN_SCALE, fitViewBox, useCanvasView } from '../../composables/useCanvasView'

describe('adaptive viewBox', () => {
  it('keeps the 1024×600 design area on landscape boxes (and before layout)', () => {
    expect(fitViewBox(1024, 536)).toEqual(BASE)
    expect(fitViewBox(700, 500)).toEqual(BASE)
    expect(fitViewBox(0, 0)).toEqual(BASE)
  })

  it('gives a portrait phone a portrait viewBox centred on the design area, at ≥ 0.6 px per unit', () => {
    const b = fitViewBox(374, 560)
    expect(b.h).toBeGreaterThan(b.w)
    expect(374 / b.w).toBeGreaterThanOrEqual(0.6)
    expect(374 / b.w).toBeCloseTo(PORTRAIT_MIN_SCALE)
    expect(b.x + b.w / 2).toBeCloseTo(512)
    expect(b.y + b.h / 2).toBeCloseTo(300)
    expect(b.w / b.h).toBeCloseTo(374 / 560)
  })

  it('a wide portrait box never shows more than the design width', () => {
    expect(fitViewBox(800, 1000).w).toBe(1024)
  })

  it('fitContent zooms out and recentres only when parts fall outside the visible area', () => {
    const v = useCanvasView(ref(null))
    v.box.value = fitViewBox(374, 560)
    v.fitContent([{ x: 480, y: 300 }, { x: 560, y: 300 }])
    expect(v.zoom.value).toBe(1)
    expect(v.pan.value).toEqual({ x: 0, y: 0 })
    v.fitContent([{ x: 120, y: 300 }, { x: 860, y: 300 }])
    expect(v.zoom.value).toBeLessThan(1)
    const b = v.box.value
    const toView = (x: number) => v.pan.value.x + v.zoom.value * x
    expect(toView(120 - 70)).toBeGreaterThanOrEqual(b.x - 1e-6)
    expect(toView(860 + 70)).toBeLessThanOrEqual(b.x + b.w + 1e-6)
  })
})
