import { ref } from 'vue'
import type { useWorkbenchStore } from '~/stores/workbench'
import type { useMeterStore } from '~/stores/meter'
import { isMomentary, type TerminalId } from '~/lib/circuit/doc'
import { SLIDE_STEP } from '~/lib/circuit/slide'
import { PART_DEFS, slideValue } from '~/lib/circuit/parts'

const STEP = 8
// What a key adds to a slider's value. On the focused part with a slider only ← / → turn (↑ / ↓ move it, as do Shift+← / →);
// its slider takes the usual slider keys, with Home / End overshooting to the ends.
const KNOB_TURN: Record<string, number> = { ArrowLeft: -SLIDE_STEP, ArrowRight: SLIDE_STEP }
const SLIDER_TURN: Record<string, number> = { ...KNOB_TURN, ArrowDown: -SLIDE_STEP, ArrowUp: SLIDE_STEP, Home: -1, End: 1 }

// Keyboard handling for the workbench (focus lives on part and terminal elements).
export function useWorkbenchKeys(store: ReturnType<typeof useWorkbenchStore>, meter?: ReturnType<typeof useMeterStore>) {
  const pending = ref<TerminalId | null>(null)
  // Buttons held down with Space; released on keyup or when focus leaves (the keyup would never arrive).
  const held = new Set<string>()
  // Sliders being moved from the keyboard: live while the key is down, one history entry per press.
  const turning = new Set<string>()

  function turnBy(id: string, delta: number) {
    const part = store.partsById.get(id)
    if (!part) return
    turning.add(id)
    store.setPosition(id, (slideValue(part) ?? 0) + delta)
  }

  function endTurns() {
    for (const id of turning) store.commitPosition(id)
    turning.clear()
  }

  function onKeydown(e: KeyboardEvent) {
    const key = e.key
    if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) store.redo()
      else store.undo()
      return
    }
    if (key === 'Escape') { pending.value = null; store.selectedId = null; return }
    const el = e.target as Element | null
    const slider = el?.closest?.('[data-part-slider]')?.getAttribute('data-part-slider')
    if (slider) {
      const turn = SLIDER_TURN[key]
      if (turn !== undefined) { e.preventDefault(); turnBy(slider, turn) }
      return
    }
    const term = el?.closest?.('[data-terminal]')?.getAttribute('data-terminal') as TerminalId | null | undefined
    if (term) {
      // With the multimeter on, 1 puts the red probe on this terminal and 2 the black one.
      if (meter?.on && (key === '1' || key === '2')) {
        e.preventDefault()
        meter.place(key === '1' ? 'red' : 'black', term)
        return
      }
      if (key !== 'Enter' && key !== ' ') return
      e.preventDefault()
      if (e.repeat) return
      if (!pending.value) pending.value = term
      else {
        if (pending.value !== term) store.connect(pending.value, term)
        pending.value = null
      }
      return
    }
    const wire = meter?.on ? el?.closest?.('[data-wire-id]')?.getAttribute('data-wire-id') : null
    if (wire && (key === 'Enter' || key === ' ')) {
      e.preventDefault()
      store.selectedId = wire
      meter!.tapWire(wire)
      return
    }
    const id = el?.closest?.('[data-part-id]')?.getAttribute('data-part-id')
    const part = id ? store.doc.parts.find((p) => p.id === id) : undefined
    if (part) {
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }
      const mv = arrows[key]
      const turn = PART_DEFS[part.kind].slide && !e.shiftKey ? KNOB_TURN[key] : undefined
      if (turn !== undefined) { e.preventDefault(); turnBy(part.id, turn) }
      else if (mv) { e.preventDefault(); store.movePart(part.id, part.x + mv[0], part.y + mv[1], true) }
      else if (key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) store.rotatePart(part.id)
      else if (key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey && !e.altKey) store.cycleValue(part.id)
      else if (key === 'Delete' || key === 'Backspace') { e.preventDefault(); store.removePart(part.id) }
      else if (key === 'Enter') { e.preventDefault(); store.selectedId = part.id }
      else if (key === ' ') {
        e.preventDefault()
        // A held Space auto-repeats: toggle / press once per real press.
        if (e.repeat) return
        if (isMomentary(part.kind)) { held.add(part.id); store.setPressed(part.id, true) }
        else if (part.kind === 'switch') store.toggleSwitch(part.id)
      }
    } else if ((key === 'Delete' || key === 'Backspace') && store.selectedId) {
      const sel = store.selectedId
      if (store.doc.wires.some((w) => w.id === sel)) store.removeWire(sel)
      store.selectedId = null
    }
  }

  function onKeyup(e: KeyboardEvent) {
    if (e.key in SLIDER_TURN) return endTurns()
    if (e.key !== ' ') return
    const id = (e.target as Element | null)?.closest?.('[data-part-id]')?.getAttribute('data-part-id')
    if (id) { held.delete(id); store.setPressed(id, false) }
  }

  function releaseAll() {
    for (const id of held) store.setPressed(id, false)
    held.clear()
    endTurns()
  }

  return { pending, onKeydown, onKeyup, releaseAll }
}
