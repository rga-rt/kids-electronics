import { defineStore } from 'pinia'
import type { Netlist, PartParams } from '../engine/types'
import type { PartHealth } from '../engine/health'
import { knobPosition } from '../engine/parts/potentiometer'
import { toNetlist, partIdOf, poppedKeyOf } from '../lib/circuit/doc'
import type { CircuitDoc, PlaceableKind, TerminalId } from '../lib/circuit/doc'
import { terminalOf } from '../lib/circuit/geometry'
import { nextValue } from '../lib/circuit/values'
import { shortId as newId } from '../lib/id'

const MAX_HISTORY = 50
// A plain structural copy (parts, their params and wires hold only primitives).
// Buttons are momentary: snapshots never carry a press.
const clone = (d: CircuitDoc): CircuitDoc => ({
  parts: d.parts.map((p) => {
    const params = { ...p.params }
    if (p.kind === 'button' && params.closed) params.closed = false
    return { ...p, params }
  }),
  wires: d.wires.map((w) => ({ ...w })),
})

export const useWorkbenchStore = defineStore('workbench', {
  state: () => ({
    doc: { parts: [], wires: [] } as CircuitDoc,
    health: {} as Record<string, PartHealth>,
    selectedId: null as string | null,
    undoStack: [] as CircuitDoc[],
    redoStack: [] as CircuitDoc[],
    dragStart: null as CircuitDoc | null,
  }),
  getters: {
    canUndo: (s) => s.undoStack.length > 0,
    canRedo: (s) => s.redoStack.length > 0,
    /** Health ticks replace `health` every frame while something is overloaded; this only changes on a pop or repair. */
    poppedKey: (s) => poppedKeyOf(s.health),
    /** Depends on the doc and the popped set only, so health ticks don't rebuild it. */
    netlist(): Netlist {
      return toNetlist(this.doc, new Set(this.poppedKey ? this.poppedKey.split(',') : []))
    },
    /** The netlist's content as a string: watch this to re-solve only when the circuit really changed. */
    netlistKey(): string {
      return JSON.stringify(this.netlist)
    },
    partsById: (s) => new Map(s.doc.parts.map((p) => [p.id, p])),
  },
  actions: {
    // Call before every recorded edit.
    record(snapshot?: CircuitDoc) {
      snapshot ??= clone(this.doc)
      this.undoStack.push(snapshot)
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift()
      this.redoStack = []
    },
    addPart(kind: PlaceableKind, x: number, y: number, params: PartParams = {}): string {
      this.record()
      const id = newId()
      this.doc.parts.push({ id, kind, x, y, rotation: 0, params: { ...params } })
      return id
    },
    movePart(id: string, x: number, y: number, commit: boolean) {
      const p = this.partsById.get(id)
      if (!p) return
      if (!this.dragStart) this.dragStart = clone(this.doc)
      p.x = x
      p.y = y
      if (commit) {
        this.record(this.dragStart)
        this.dragStart = null
      }
    },
    rotatePart(id: string) {
      const p = this.partsById.get(id)
      if (!p) return
      this.record()
      p.rotation = ((p.rotation + 90) % 360) as 0 | 90 | 180 | 270
    },
    removePart(id: string) {
      if (!this.doc.parts.some((p) => p.id === id)) return
      // Removing mid-drag (dropped on the tray) records the pre-drag state so undo restores the original spot.
      this.record(this.dragStart ?? undefined)
      this.dragStart = null
      this.doc.parts = this.doc.parts.filter((p) => p.id !== id)
      this.doc.wires = this.doc.wires.filter((w) => partIdOf(w.from) !== id && partIdOf(w.to) !== id)
      delete this.health[id]
      if (this.selectedId === id) this.selectedId = null
    },
    connect(from: TerminalId, to: TerminalId): string | null {
      if (from === to) return null
      // Both ends must be pins that parts on the bench actually have.
      if (!terminalOf(this.partsById, from) || !terminalOf(this.partsById, to)) return null
      if (this.doc.wires.some((w) => (w.from === from && w.to === to) || (w.from === to && w.to === from))) return null
      this.record()
      const id = newId()
      this.doc.wires.push({ id, from, to })
      return id
    },
    removeWire(id: string) {
      if (!this.doc.wires.some((w) => w.id === id)) return
      this.record()
      this.doc.wires = this.doc.wires.filter((w) => w.id !== id)
    },
    setParam(id: string, params: PartParams) {
      const p = this.partsById.get(id)
      if (!p) return
      this.record()
      p.params = { ...p.params, ...params }
    },
    /**
     * Turn a knob. Live; a whole turn is one history entry, recorded on commit with the pre-turn snapshot
     * (like movePart), and none if it ends where it began.
     */
    setPosition(id: string, position: number, commit: boolean) {
      const p = this.partsById.get(id)
      if (p?.kind !== 'knob') return
      if (!Number.isNaN(position)) {
        // Rounded so repeated 0.05 steps don't drift.
        const next = Math.round(Math.min(1, Math.max(0, position)) * 1e6) / 1e6
        if (next !== knobPosition(p)) {
          this.dragStart ??= clone(this.doc)
          p.params.position = next
        }
      }
      if (!commit || !this.dragStart) return
      const before = this.dragStart.parts.find((q) => q.id === id)
      if (before && knobPosition(before) !== knobPosition(p)) this.record(this.dragStart)
      this.dragStart = null
    },
    /** The turn is over (finger lifted, key released): record it. */
    commitPosition(id: string) {
      this.setPosition(id, Number.NaN, true)
    },
    /** One tap on the value button: battery 1.5/3/9 V, resistor 330 Ω / 1 kΩ. An ordinary undoable edit. */
    cycleValue(id: string) {
      const p = this.partsById.get(id)
      const next = p && nextValue(p.kind, p.params)
      if (next) this.setParam(id, next)
    },
    toggleSwitch(id: string) {
      const p = this.doc.parts.find((q) => q.id === id && q.kind === 'switch')
      if (!p) return
      this.record()
      p.params.closed = !p.params.closed
    },
    setPressed(id: string, pressed: boolean) {
      const p = this.doc.parts.find((q) => q.id === id && q.kind === 'button')
      if (p) p.params.closed = pressed
    },
    repair(id: string) {
      if (this.health[id]) this.health[id] = { overloadedMs: 0, popped: false }
    },
    /** A fresh, unwired part: its wires go and its health resets (used when a challenge starts after a pop). */
    unwire(id: string) {
      if (!this.doc.parts.some((p) => p.id === id)) return
      this.record()
      this.doc.wires = this.doc.wires.filter((w) => partIdOf(w.from) !== id && partIdOf(w.to) !== id)
      delete this.health[id]
    },
    undo() {
      const prev = this.undoStack.pop()
      if (!prev) return
      this.redoStack.push(clone(this.doc))
      this.doc = prev // snapshots are private copies: no need to copy again
      this.dragStart = null
    },
    redo() {
      const next = this.redoStack.pop()
      if (!next) return
      this.undoStack.push(clone(this.doc))
      this.doc = next
      this.dragStart = null
    },
    loadDoc(doc: CircuitDoc) {
      this.doc = clone(doc)
      this.health = {}
      this.undoStack = []
      this.redoStack = []
      this.dragStart = null
      this.selectedId = null
    },
  },
})
