/** One-shot hand-off of the picked avatar's on-screen box, so the top bar can FLIP it into place. */
let origin: DOMRect | null = null

export const setFlightOrigin = (r: DOMRect | null) => { origin = r }
export function takeFlightOrigin(): DOMRect | null {
  const r = origin
  origin = null
  return r
}

export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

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
let zoomOrigin: DOMRect | null = null
export const setZoomOrigin = (r: DOMRect | null) => { zoomOrigin = r }
export function takeZoomOrigin(): DOMRect | null {
  const r = zoomOrigin
  zoomOrigin = null
  return r
}

/** One-shot: which project the player is leaving, and whether it was just completed. */
let leaving: { projectId: string; completed: boolean } | null = null
export const setLeaving = (v: { projectId: string; completed: boolean } | null) => { leaving = v }
export function takeLeaving(): { projectId: string; completed: boolean } | null {
  const v = leaving
  leaving = null
  return v
}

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
