/** Is client point (x, y) inside `el`'s box? False for a missing or collapsed (zero-size) element. */
export function pointInEl(el: Element | null | undefined, x: number, y: number): boolean {
  const r = el?.getBoundingClientRect()
  return !!r && r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
}

/** Keeps a pointer's events coming to the element that is listening for them, wherever the pointer goes. */
export function capturePointer(e: PointerEvent): void {
  try { (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId) } catch { /* synthetic pointer */ }
}
