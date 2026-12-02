// Reliable touch buttons.
//
// Chrome turns a tap into a `click` only when its gesture detector calls it a tap. When the main thread
// is busy (simulation, celebrations, a slow tablet) it can classify the same touch as something else and
// never send the click, so a button "does nothing". Seen on CI: pointerdown → touchstart → pointerup →
// touchend, then no click.
//
// `tap(fn)` returns handlers for v-on: a touch (or pen) lift on the same button, without sliding away,
// runs fn right away; the browser's own click for that touch, if it still arrives, is ignored. Mouse and
// keyboard keep working through the normal click.

const SLOP_PX = 12 // a finger that moves further than this is a slide, not a tap
const CLICK_AFTER_TAP_MS = 800 // the synthesized click for a handled tap arrives within this window

export function tap(fn: () => void) {
  let down: { id: number; x: number; y: number } | null = null
  let tappedAt = -Infinity

  return {
    onPointerdown(e: PointerEvent) {
      down = e.pointerType === 'mouse' || !e.isPrimary ? null : { id: e.pointerId, x: e.clientX, y: e.clientY }
    },
    onPointerup(e: PointerEvent) {
      const d = down
      down = null
      if (!d || e.pointerId !== d.id) return
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > SLOP_PX) return
      tappedAt = e.timeStamp
      fn()
    },
    onPointercancel() {
      down = null
    },
    onClick(e: MouseEvent) {
      if (e.timeStamp - tappedAt < CLICK_AFTER_TAP_MS) return
      fn()
    },
  }
}

/** The same handlers keyed by event name, for `v-on="tapListeners(fn)"`. */
export function tapListeners(fn: () => void) {
  const h = tap(fn)
  return { pointerdown: h.onPointerdown, pointerup: h.onPointerup, pointercancel: h.onPointercancel, click: h.onClick }
}
