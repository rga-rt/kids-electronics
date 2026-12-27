import { ref, type Ref } from 'vue'
import type { useWorkbenchStore } from '~/stores/workbench'
import type { useMeterStore } from '~/stores/meter'
import type { useCanvasView, Pt } from '~/composables/useCanvasView'
import { pinOf, terminalOf, terminalPosition, terminalsOf } from '~/lib/circuit/geometry'
import { dialTurn } from '~/lib/circuit/knob'
import { trackLight } from '~/lib/circuit/slide'
import { capturePointer } from '~/lib/dom'
import { isMomentary, type TerminalId } from '~/lib/circuit/doc'

export const TAP_THRESHOLD = 6
const NEAR_RADIUS = 80
const SETTLE_MS = 300

type Mode =
  | { t: 'none' }
  | { t: 'part'; finger: number; id: string; kind: string; off: Pt; sx: number; sy: number; moved: boolean; pressed: boolean; x: number; y: number }
  | { t: 'turn'; id: string; read: (at: Pt) => number | null; sx: number; sy: number; moved: boolean }
  | { t: 'wire'; from: TerminalId; sx: number; sy: number; moved: boolean }
  | { t: 'probe'; color: ProbeColor; sx: number; sy: number; moved: boolean }
  | { t: 'wiretap'; id: string; anchor: Pt; sx: number; sy: number }
  | { t: 'pan'; anchor: Pt; sx: number; sy: number; moved: boolean }
  | { t: 'pinch'; d0: number; zoom0: number; anchor: Pt }

export type ProbeColor = 'red' | 'black'
/** A multimeter probe being dragged: where it is, and the terminal it would land on. */
export interface ProbeDrag { color: ProbeColor; at: Pt; snap: TerminalId | null }
export interface WireDraft { from: Pt; to: Pt; snap: TerminalId | null }

interface Deps {
  store: ReturnType<typeof useWorkbenchStore>
  view: ReturnType<typeof useCanvasView>
  svg: Ref<SVGSVGElement | null>
  overTray: (cx: number, cy: number) => boolean
  /** The multimeter, on screens that have one: its probes drag onto terminals and a tapped wire is read. */
  meter?: ReturnType<typeof useMeterStore>
}

// Pointer gestures on the canvas: part drag/tap, two buttons held at once, multimeter probes, knob turning and light sliding, wiring, pan, pinch zoom, wheel zoom.
export function usePointerDrag({ store, view, svg, overTray, meter }: Deps) {
  const lifted = ref<string | null>(null)
  const settling = ref<string | null>(null)
  const draft = ref<WireDraft | null>(null)
  const probeDrag = ref<ProbeDrag | null>(null)
  const near = ref<Set<string>>(new Set())
  const pointers = new Map<number, Pt>()
  let mode: Mode = { t: 'none' }
  // Two hands, two buttons: which part each finger holds, once a second one has joined. Such a finger only holds and lets go: it never
  // drags, taps or pinches. A single press stays in `mode`, where it may still turn into a drag.
  const held = new Map<number, string>()
  let settleTimer: ReturnType<typeof setTimeout> | undefined

  const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
  const two = () => [...pointers.values()].slice(0, 2) as [Pt, Pt]

  function select(id: string) {
    store.selectedId = id
    ;(svg.value?.querySelector(`[data-part-id="${id}"]`) as HTMLElement | null)?.focus?.()
  }

  function settle(id: string) {
    settling.value = id
    clearTimeout(settleTimer)
    settleTimer = setTimeout(() => { if (settling.value === id) settling.value = null }, SETTLE_MS)
  }

  const terminalPos = (tid: TerminalId): Pt => terminalOf(store.partsById, tid)?.pos ?? { x: 0, y: 0 }

  /** The terminal within snap reach of canvas point `c` (the closest), and every terminal within the "near" glow. */
  function snapAt(c: Pt, skip?: TerminalId): { snap: TerminalId | null; close: Set<string> } {
    let snap: TerminalId | null = null
    let best = view.snapR.value
    const close = new Set<string>()
    for (const p of store.doc.parts) {
      for (const id of terminalsOf(p)) {
        if (id === skip) continue
        const d = dist(terminalPosition(p, pinOf(id)), c)
        if (d <= NEAR_RADIUS) close.add(id)
        if (d <= best) { best = d; snap = id }
      }
    }
    return { snap, close }
  }

  function updateDraft(from: TerminalId, cx: number, cy: number) {
    const c = view.toCanvas(cx, cy)
    const { snap, close } = snapAt(c, from)
    near.value = close
    draft.value = { from: terminalPos(from), to: snap ? terminalPos(snap) : c, snap }
  }

  function updateProbe(color: ProbeColor, cx: number, cy: number) {
    const c = view.toCanvas(cx, cy)
    const { snap, close } = snapAt(c)
    near.value = close
    probeDrag.value = { color, at: snap ? terminalPos(snap) : c, snap }
  }

  function endSingle(commitTap: boolean, e?: { clientX: number; clientY: number }) {
    const m = mode
    mode = { t: 'none' }
    if (m.t === 'part') {
      if (m.pressed) store.setPressed(m.id, false)
      if (m.moved) {
        if (e && commitTap && overTray(e.clientX, e.clientY)) store.removePart(m.id)
        else { store.movePart(m.id, m.x, m.y, true); settle(m.id) }
        lifted.value = null
      } else if (commitTap) {
        if (m.kind === 'switch') store.toggleSwitch(m.id)
        select(m.id)
      }
    } else if (m.t === 'turn') {
      if (m.moved) store.commitPosition(m.id)
      else if (commitTap) select(m.id)
    } else if (m.t === 'wire') {
      if (m.moved && commitTap && draft.value?.snap) store.connect(m.from, draft.value.snap)
      draft.value = null
      near.value = new Set()
    } else if (m.t === 'probe') {
      // Dropped on a terminal it reads there; dropped anywhere else it goes back to rest.
      if (m.moved && commitTap && meter) meter.place(m.color, probeDrag.value?.snap ?? null)
      probeDrag.value = null
      near.value = new Set()
    } else if (m.t === 'wiretap') {
      if (commitTap) {
        store.selectedId = m.id
        if (meter?.on) meter.tapWire(m.id)
      }
    } else if (m.t === 'pan') {
      if (!m.moved && commitTap) store.selectedId = null
    }
  }

  /** The button or touch pad under a new finger, if other fingers are already holding different ones: then it is pressed as well. */
  function joinPress(e: PointerEvent): boolean {
    const id = (e.target as Element | null)?.closest?.('[data-part-id]')?.getAttribute('data-part-id')
    const part = id ? store.partsById.get(id) : undefined
    if (!part || !isMomentary(part.kind)) return false
    const first = mode.t === 'part' && mode.pressed ? mode : null
    if (!first && !held.size) return false
    if (first?.id === part.id || [...held.values()].includes(part.id)) return false
    if (first) {
      held.set(first.finger, first.id)
      mode = { t: 'none' }
    }
    held.set(e.pointerId, part.id)
    store.setPressed(part.id, true)
    return true
  }

  /** Lets go of the part a finger holds beside others. False when it holds none that way. */
  function letGo(finger: number): boolean {
    const id = held.get(finger)
    if (id === undefined) return false
    held.delete(finger)
    store.setPressed(id, false)
    return true
  }

  function onDown(e: PointerEvent) {
    // Floating selection buttons handle their own click.
    if ((e.target as Element | null)?.closest?.('[data-sel-action]')) return
    view.refreshScale()
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    capturePointer(e)
    if (pointers.size >= 2) {
      if (joinPress(e)) return
      for (const finger of [...held.keys()]) letGo(finger)
      endSingle(false)
      const [a, b] = two()
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      mode = { t: 'pinch', d0: Math.max(dist(a, b), 1), zoom0: view.zoom.value, anchor: view.toCanvas(mid.x, mid.y) }
      return
    }
    const target = e.target as Element | null
    const probe = meter?.on ? target?.closest?.('[data-probe]')?.getAttribute('data-probe') : null
    const term = target?.closest?.('[data-terminal]')?.getAttribute('data-terminal')
    const partEl = target?.closest?.('[data-part-id]')
    const wireEl = target?.closest?.('[data-wire-id]')
    if (probe === 'red' || probe === 'black') {
      mode = { t: 'probe', color: probe, sx: e.clientX, sy: e.clientY, moved: false }
    } else if (term) {
      mode = { t: 'wire', from: term as TerminalId, sx: e.clientX, sy: e.clientY, moved: false }
    } else if (target?.closest?.('[data-knob-cap], [data-light-track]')) {
      // A knob's cap, or a light sensor's track, moves its slider and never drags the part.
      const id = partEl!.getAttribute('data-part-id')!
      const part = store.partsById.get(id)
      if (!part) return
      const centre = { x: part.x, y: part.y }
      const read = part.kind === 'knob'
        ? dialTurn(centre, part.rotation, view.toCanvas(e.clientX, e.clientY))
        : (at: Pt) => trackLight(centre, part.rotation, at)
      mode = { t: 'turn', id, read, sx: e.clientX, sy: e.clientY, moved: false }
    } else if (partEl) {
      const id = partEl.getAttribute('data-part-id')!
      const part = store.partsById.get(id)
      if (!part) return
      const c = view.toCanvas(e.clientX, e.clientY)
      const pressed = isMomentary(part.kind)
      if (pressed) store.setPressed(id, true)
      mode = { t: 'part', finger: e.pointerId, id, kind: part.kind, off: { x: c.x - part.x, y: c.y - part.y }, sx: e.clientX, sy: e.clientY, moved: false, pressed, x: part.x, y: part.y }
    } else if (wireEl) {
      mode = { t: 'wiretap', id: wireEl.getAttribute('data-wire-id')!, anchor: view.toCanvas(e.clientX, e.clientY), sx: e.clientX, sy: e.clientY }
    } else {
      mode = { t: 'pan', anchor: view.toCanvas(e.clientX, e.clientY), sx: e.clientX, sy: e.clientY, moved: false }
    }
  }

  function onMove(e: PointerEvent) {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const m = mode
    if (m.t === 'pinch') {
      if (pointers.size < 2) return
      const [a, b] = two()
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      view.setZoomAt(m.zoom0 * (dist(a, b) / m.d0), mid.x, mid.y, m.anchor)
      return
    }
    const far = (sx: number, sy: number) => Math.hypot(e.clientX - sx, e.clientY - sy) > TAP_THRESHOLD
    if (m.t === 'part') {
      if (!m.moved && far(m.sx, m.sy)) {
        m.moved = true
        lifted.value = m.id
        if (m.pressed) { store.setPressed(m.id, false); m.pressed = false }
      }
      if (m.moved) {
        const c = view.toCanvas(e.clientX, e.clientY)
        m.x = c.x - m.off.x
        m.y = c.y - m.off.y
        store.movePart(m.id, m.x, m.y, false)
      }
    } else if (m.t === 'turn') {
      const value = m.read(view.toCanvas(e.clientX, e.clientY))
      if (!m.moved && far(m.sx, m.sy)) m.moved = true
      if (m.moved && value !== null) store.setPosition(m.id, value)
    } else if (m.t === 'wire') {
      if (!m.moved && far(m.sx, m.sy)) m.moved = true
      if (m.moved) updateDraft(m.from, e.clientX, e.clientY)
    } else if (m.t === 'probe') {
      if (!m.moved && far(m.sx, m.sy)) m.moved = true
      if (m.moved) updateProbe(m.color, e.clientX, e.clientY)
    } else if (m.t === 'wiretap') {
      // A drag that starts on a wire is a pan, not a tap.
      if (far(m.sx, m.sy)) {
        mode = { t: 'pan', anchor: m.anchor, sx: m.sx, sy: m.sy, moved: true }
        view.anchorTo(m.anchor, e.clientX, e.clientY)
      }
    } else if (m.t === 'pan') {
      if (!m.moved && far(m.sx, m.sy)) m.moved = true
      if (m.moved) view.anchorTo(m.anchor, e.clientX, e.clientY)
    }
  }

  function onUp(e: PointerEvent) {
    pointers.delete(e.pointerId)
    if (letGo(e.pointerId)) return
    if (mode.t === 'pinch') { if (pointers.size < 2) mode = { t: 'none' }; return }
    endSingle(true, e)
  }

  function onCancel(e: PointerEvent) {
    pointers.delete(e.pointerId)
    if (letGo(e.pointerId)) return
    if (mode.t === 'pinch') { if (pointers.size < 2) mode = { t: 'none' }; return }
    endSingle(false, e)
  }

  function onWheel(e: WheelEvent) {
    view.refreshScale()
    view.setZoomAt(view.zoom.value * Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY)
  }

  return { lifted, settling, draft, probeDrag, near, onDown, onMove, onUp, onCancel, onWheel }
}
