// Reliable touch buttons.
//
// Chrome turns a tap into a `click` only when its gesture detector calls it a tap. When the main thread
// is busy (simulation, celebrations, a slow tablet) it can classify the same touch as something else and
// never send the click, so a button "does nothing". Seen on CI: pointerdown → touchstart → pointerup →
// touchend, then no click.
//
// `tap(fn)` returns the handlers: a touch (or pen) lift on the same button, without sliding away, runs fn
// right away; the browser's own click for that touch, if it still arrives, is ignored. Mouse and keyboard
// keep working through the normal click. Templates use the `v-tap` directive below in place of @click.
import type { Directive } from 'vue'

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

type Tapped = { fn: () => void; listeners: Array<[string, (e: Event) => void]> }
const tapped = new WeakMap<HTMLElement, Tapped>()

// The browser's click for a handled tap can land on whatever the tap just put under the finger (the next
// step's button, say), not on the button that was tapped. One document-level guard drops that click: the
// first click within CLICK_AFTER_TAP_MS of the tap, at the tap's spot. Any new pointerdown disarms it: the
// browser's synthesized click never comes with one, so a new press is always a real new tap.
let lastTap: { x: number; y: number; t: number } | null = null
let guarding = false
const disarmGhostGuard = () => { lastTap = null }
function dropGhostClick(e: MouseEvent) {
  const g = lastTap
  if (!g) return
  if (e.timeStamp - g.t >= CLICK_AFTER_TAP_MS) { lastTap = null; return }
  if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > SLOP_PX) return
  lastTap = null
  e.preventDefault()
  e.stopImmediatePropagation()
}

/**
 * `v-tap="fn"`: the button runs fn on a touch tap or a click (see above), in place of `@click="fn"`.
 * Import it as `vTap` in <script setup>. Not for parts or the tray: they handle their own pointers.
 */
export const vTap: Directive<HTMLElement, () => void> = {
  mounted(el, binding) {
    if (!guarding) {
      document.addEventListener('click', dropGhostClick, true)
      document.addEventListener('pointerdown', disarmGhostGuard, true)
      guarding = true
    }
    const state: Tapped = { fn: binding.value, listeners: [] }
    let lifting: PointerEvent | null = null
    const h = tap(() => {
      // A disabled button never acts (Chrome still sends it pointer events, though not clicks).
      if ((el as HTMLButtonElement).disabled) return
      if (lifting) lastTap = { x: lifting.clientX, y: lifting.clientY, t: lifting.timeStamp }
      state.fn()
    })
    state.listeners = [
      ['pointerdown', (e) => h.onPointerdown(e as PointerEvent)],
      ['pointerup', (e) => { lifting = e as PointerEvent; h.onPointerup(lifting); lifting = null }],
      ['pointercancel', () => h.onPointercancel()],
      ['click', (e) => h.onClick(e as MouseEvent)],
    ]
    for (const [type, fn] of state.listeners) el.addEventListener(type, fn)
    tapped.set(el, state)
  },
  updated(el, binding) {
    const state = tapped.get(el)
    if (state) state.fn = binding.value
  },
  beforeUnmount(el) {
    const state = tapped.get(el)
    if (!state) return
    for (const [type, fn] of state.listeners) el.removeEventListener(type, fn)
    tapped.delete(el)
  },
}
