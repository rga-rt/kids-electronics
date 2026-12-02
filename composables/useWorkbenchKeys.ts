import { ref } from 'vue'
import type { useWorkbenchStore } from '~/stores/workbench'
import type { TerminalId } from '~/lib/circuit/doc'

const STEP = 8

// Keyboard handling for the workbench (focus lives on part and terminal elements).
export function useWorkbenchKeys(store: ReturnType<typeof useWorkbenchStore>) {
  const pending = ref<TerminalId | null>(null)
  // Buttons held down with Space; released on keyup or when focus leaves (the keyup would never arrive).
  const held = new Set<string>()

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
    const term = el?.closest?.('[data-terminal]')?.getAttribute('data-terminal') as TerminalId | null | undefined
    if (term) {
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
    const id = el?.closest?.('[data-part-id]')?.getAttribute('data-part-id')
    const part = id ? store.doc.parts.find((p) => p.id === id) : undefined
    if (part) {
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }
      const mv = arrows[key]
      if (mv) { e.preventDefault(); store.movePart(part.id, part.x + mv[0], part.y + mv[1], true) }
      else if (key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) store.rotatePart(part.id)
      else if (key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey && !e.altKey) store.cycleValue(part.id)
      else if (key === 'Delete' || key === 'Backspace') { e.preventDefault(); store.removePart(part.id) }
      else if (key === 'Enter') { e.preventDefault(); store.selectedId = part.id }
      else if (key === ' ') {
        e.preventDefault()
        // A held Space auto-repeats: toggle / press once per real press.
        if (e.repeat) return
        if (part.kind === 'button') { held.add(part.id); store.setPressed(part.id, true) }
        else if (part.kind === 'switch') store.toggleSwitch(part.id)
      }
    } else if ((key === 'Delete' || key === 'Backspace') && store.selectedId) {
      const sel = store.selectedId
      if (store.doc.wires.some((w) => w.id === sel)) store.removeWire(sel)
      store.selectedId = null
    }
  }

  function onKeyup(e: KeyboardEvent) {
    if (e.key !== ' ') return
    const id = (e.target as Element | null)?.closest?.('[data-part-id]')?.getAttribute('data-part-id')
    if (id) { held.delete(id); store.setPressed(id, false) }
  }

  function releaseAll() {
    for (const id of held) store.setPressed(id, false)
    held.clear()
  }

  return { pending, onKeydown, onKeyup, releaseAll }
}
