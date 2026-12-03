import { prefersReducedMotion } from './motion'

/** A value handed from one page to the next: `take` returns it once, then null. */
export function oneShot<T>(): { set(v: T | null): void; take(): T | null } {
  let value: T | null = null
  return {
    set(v) { value = v },
    take() {
      const v = value
      value = null
      return v
    },
  }
}

/** One-shot hand-off of the picked avatar's on-screen box, so the top bar can FLIP it into place. */
const flightOrigin = oneShot<DOMRect>()
export const setFlightOrigin = flightOrigin.set
export const takeFlightOrigin = flightOrigin.take

/** FLIP: animate `el` from `from` to where it now sits. Transform only; 150 ms fade when reduced. */
export function flip(el: HTMLElement, from: DOMRect, ms = 380): Animation | null {
  if (typeof el.animate !== 'function') return null
  if (prefersReducedMotion()) {
    return el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' })
  }
  const to = el.getBoundingClientRect()
  if (!to.width || !to.height) return null
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  const s = from.width / to.width
  return el.animate(
    [{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'translate(0, 0) scale(1)' }],
    { duration: Math.min(ms, 400), easing: 'cubic-bezier(0.34, 1.2, 0.64, 1)' },
  )
}

// ---- Map ⇄ project zoom -------------------------------------------------------------------
/** One-shot: the tapped map node's box, so the project player can zoom out of it. */
const zoomOrigin = oneShot<DOMRect>()
export const setZoomOrigin = zoomOrigin.set
export const takeZoomOrigin = zoomOrigin.take

/** One-shot: which project the player is leaving, and whether it was just completed. */
const leaving = oneShot<{ projectId: string; completed: boolean }>()
export const setLeaving = leaving.set
export const takeLeaving = leaving.take

const ZOOM_MS = 380
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const fade = (el: HTMLElement) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' })

/** Map → project: `el` grows out of the node box `from`. Transform + opacity only; fade if reduced or no box. */
export function zoomIn(el: HTMLElement, from: DOMRect | null): Animation | null {
  if (typeof el.animate !== 'function') return null
  const to = el.getBoundingClientRect()
  if (prefersReducedMotion() || !from || !from.width || !to.width || !to.height) return fade(el)
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  return el.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})`, opacity: 0.2 },
      { transform: 'translate(0, 0) scale(1, 1)', opacity: 1 },
    ],
    { duration: ZOOM_MS, easing: EASE },
  )
}

/** Project → map: the map zooms back out from the node box `focus` (the reverse of zoomIn). */
export function zoomOut(el: HTMLElement, focus: DOMRect | null): Animation | null {
  if (typeof el.animate !== 'function') return null
  const box = el.getBoundingClientRect()
  if (prefersReducedMotion() || !focus || !focus.width || !box.width) return fade(el)
  const ox = focus.left + focus.width / 2 - box.left
  const oy = focus.top + focus.height / 2 - box.top
  return el.animate(
    [
      { transformOrigin: `${ox}px ${oy}px`, transform: 'scale(3)', opacity: 0 },
      { transformOrigin: `${ox}px ${oy}px`, transform: 'scale(1)', opacity: 1 },
    ],
    { duration: ZOOM_MS, easing: EASE },
  )
}
