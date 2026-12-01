import { computed, ref, type Ref } from 'vue'

export const ZOOM_MIN = 0.5
export const ZOOM_MAX = 2
export type Pt = { x: number; y: number }

// Pan/zoom of the canvas layer plus the single screen -> canvas mapping.
export function useCanvasView(svg: Ref<SVGSVGElement | null>) {
  const pan = ref<Pt>({ x: 0, y: 0 })
  const zoom = ref(1)
  // Physical px per viewBox unit at zoom 1 (the SVG's own fit scale). Refreshed on mount/resize/gestures.
  const scale = ref(1)

  function refreshScale() {
    const el = svg.value
    const ctm = el && typeof el.getScreenCTM === 'function' ? el.getScreenCTM() : null
    scale.value = ctm && Number.isFinite(ctm.a) && ctm.a > 0 ? ctm.a : 1
  }

  // Client px -> viewBox units (before pan/zoom). Uses the SVG's CTM when available;
  // otherwise assumes 1 px = 1 unit relative to the SVG's bounding-rect origin (happy-dom: 0,0).
  function clientToView(cx: number, cy: number): Pt {
    const el = svg.value
    if (!el) return { x: cx, y: cy }
    const ctm = typeof el.getScreenCTM === 'function' ? el.getScreenCTM() : null
    if (ctm && typeof ctm.inverse === 'function') {
      const m = ctm.inverse()
      const x = m.a * cx + m.c * cy + m.e
      const y = m.b * cx + m.d * cy + m.f
      if (Number.isFinite(x) && Number.isFinite(y)) return { x, y }
    }
    const r = el.getBoundingClientRect()
    return { x: cx - r.left, y: cy - r.top }
  }

  function toCanvas(cx: number, cy: number): Pt {
    const v = clientToView(cx, cy)
    return { x: (v.x - pan.value.x) / zoom.value, y: (v.y - pan.value.y) / zoom.value }
  }

  // Pan so that canvas point `c` sits under client position (cx, cy).
  function anchorTo(c: Pt, cx: number, cy: number) {
    const v = clientToView(cx, cy)
    pan.value = { x: v.x - zoom.value * c.x, y: v.y - zoom.value * c.y }
  }

  const clamp = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))

  function setZoomAt(z: number, cx: number, cy: number, anchor: Pt = toCanvas(cx, cy)) {
    zoom.value = clamp(z)
    anchorTo(anchor, cx, cy)
  }

  // Touch targets: at least `px` physical px in canvas units at the current fit scale and zoom.
  const unitsFor = (px: number, min: number) => Math.max(min, px / (scale.value * zoom.value))
  const hitR = computed(() => unitsFor(22, 24))
  const snapR = computed(() => unitsFor(22, 28))

  const transform = computed(() => `translate(${pan.value.x} ${pan.value.y}) scale(${zoom.value})`)

  return { pan, zoom, scale, refreshScale, hitR, snapR, transform, clientToView, toCanvas, anchorTo, setZoomAt }
}
