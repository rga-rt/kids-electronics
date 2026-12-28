import { computed, nextTick, ref, type Ref } from 'vue'
import { CAP_MAX_R, CAP_R } from '../lib/circuit/knob'

const ZOOM_MIN = 0.5
const ZOOM_MAX = 2
export type Pt = { x: number; y: number }
export type Box = { x: number; y: number; w: number; h: number }

/** The landscape design area every doc is laid out in. */
export const BASE: Box = { x: 0, y: 0, w: 1024, h: 600 }
/** On portrait screens parts render at least this many px per canvas unit. */
export const PORTRAIT_MIN_SCALE = 0.65

/**
 * viewBox for an SVG box of bw × bh px. Landscape keeps the 1024×600 design area ("meet").
 * Portrait gets a portrait viewBox centred on the design area, narrow enough that
 * parts render at PORTRAIT_MIN_SCALE or more (a landscape viewBox would shrink them to ~0.35).
 */
export function fitViewBox(bw: number, bh: number): Box {
  if (!(bw > 0 && bh > 0) || bw >= bh) return BASE
  const w = Math.min(BASE.w, bw / PORTRAIT_MIN_SCALE)
  const h = (w * bh) / bw
  return { x: BASE.w / 2 - w / 2, y: BASE.h / 2 - h / 2, w, h }
}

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
  // Drawn size of the selection buttons: 32 px across on screen (always inside the 44 px hit target).
  const visR = computed(() => 16 / (scale.value * zoom.value))
  const snapR = computed(() => unitsFor(22, 28))
  const capR = computed(() => Math.min(CAP_MAX_R, unitsFor(22, CAP_R)))

  const transform = computed(() => `translate(${pan.value.x} ${pan.value.y}) scale(${zoom.value})`)

  // The viewBox follows the SVG's own aspect ratio (see fitViewBox).
  const box = ref<Box>(BASE)
  const viewBox = computed(() => `${box.value.x} ${box.value.y} ${box.value.w} ${box.value.h}`)
  /** The viewBox's area in canvas units (what's on screen at the current pan and zoom). */
  const visible = computed<Box>(() => {
    const b = box.value, z = zoom.value, p = pan.value
    return { x: (b.x - p.x) / z, y: (b.y - p.y) / z, w: b.w / z, h: b.h / z }
  })
  /** Visible area centre in view units: where tapped tray items land. */
  const centre = computed<Pt>(() => ({ x: box.value.x + box.value.w / 2, y: box.value.y + box.value.h / 2 }))
  async function measure() {
    const r = svg.value?.getBoundingClientRect()
    const next = fitViewBox(r?.width ?? 0, r?.height ?? 0)
    const b = box.value
    if (next.x !== b.x || next.y !== b.y || next.w !== b.w || next.h !== b.h) box.value = next
    await nextTick()
    refreshScale()
  }

  /**
   * If some of `pts` (± margin) fall outside the visible area, zoom out (never in) and recentre to show them all.
   * `bottomInset` (view units) is covered from below (a docked banner) and doesn't count as visible.
   */
  function fitContent(pts: readonly Pt[], margin = 70, bottomInset = 0) {
    if (!pts.length) return
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const pt of pts) {
      if (pt.x < minX) minX = pt.x
      if (pt.x > maxX) maxX = pt.x
      if (pt.y < minY) minY = pt.y
      if (pt.y > maxY) maxY = pt.y
    }
    minX -= margin; maxX += margin; minY -= margin; maxY += margin
    const full = box.value, z = zoom.value, p = pan.value
    const b = { ...full, h: Math.max(full.h / 2, full.h - bottomInset) }
    const inside = p.x + z * minX >= b.x && p.x + z * maxX <= b.x + b.w && p.y + z * minY >= b.y && p.y + z * maxY <= b.y + b.h
    if (inside) return
    zoom.value = clamp(Math.min(1, b.w / (maxX - minX), b.h / (maxY - minY)))
    const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
    pan.value = { x: c.x - zoom.value * (minX + maxX) / 2, y: c.y - zoom.value * (minY + maxY) / 2 }
  }

  return { pan, zoom, scale, refreshScale, unitsFor, hitR, visR, snapR, capR, visible, transform, clientToView, toCanvas, anchorTo, setZoomAt, box, viewBox, centre, measure, fitContent }
}
