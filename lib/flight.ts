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
