import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useWorkbenchStore } from '../../stores/workbench'

let s: ReturnType<typeof useWorkbenchStore>
beforeEach(() => {
  setActivePinia(createPinia())
  s = useWorkbenchStore()
})
const snap = () => JSON.parse(JSON.stringify(s.doc))

function twoParts() {
  const r = s.addPart('resistor', 100, 100, { ohms: 100 })
  const l = s.addPart('led', 300, 100, { color: 'red' })
  return { r, l }
}

describe('connect', () => {
  it('rejects self-connection without history', () => {
    const { r } = twoParts()
    const before = snap()
    const undoCount = s.canUndo
    expect(s.connect(`${r}:a`, `${r}:a`)).toBeNull()
    expect(snap()).toEqual(before)
    expect(s.canUndo).toBe(undoCount)
    s.undo(); s.undo()
    expect(s.canUndo).toBe(false)
  })
  it('rejects duplicates in either direction', () => {
    const { r, l } = twoParts()
    const id = s.connect(`${r}:a`, `${l}:b`)
    expect(id).toBeTruthy()
    expect(s.connect(`${r}:a`, `${l}:b`)).toBeNull()
    expect(s.connect(`${l}:b`, `${r}:a`)).toBeNull()
    expect(s.doc.wires).toHaveLength(1)
    expect(s.connect(`${r}:a`, 'nope:b')).toBeNull()
    expect(s.undoStack).toHaveLength(3) // two addPart + one wire
    s.undo()
    expect(s.doc.wires).toHaveLength(0)
    expect(s.doc.parts).toHaveLength(2)
  })
  it('rejects missing parts', () => {
    const { r } = twoParts()
    expect(s.connect(`${r}:a`, 'nope:b')).toBeNull()
    expect(s.doc.wires).toHaveLength(0)
  })
})

describe('history', () => {
  it('undo/redo restore exact docs', () => {
    const { r, l } = twoParts()
    const d1 = snap()
    s.connect(`${r}:a`, `${l}:b`)
    const d2 = snap()
    s.undo()
    expect(snap()).toEqual(d1)
    s.redo()
    expect(snap()).toEqual(d2)
    expect(s.canRedo).toBe(false)
  })
  it('new edit clears redo', () => {
    twoParts()
    s.undo()
    expect(s.canRedo).toBe(true)
    s.addPart('lamp', 0, 0)
    expect(s.canRedo).toBe(false)
  })
  it('live moves add no history; commit records one entry restoring pre-drag position', () => {
    const r = s.addPart('resistor', 100, 100)
    s.movePart(r, 110, 100, false)
    s.movePart(r, 150, 120, false)
    s.movePart(r, 160, 130, true)
    expect(s.doc.parts[0]).toMatchObject({ x: 160, y: 130 })
    s.undo()
    expect(s.doc.parts[0]).toMatchObject({ x: 100, y: 100 })
    s.undo()
    expect(s.doc.parts).toHaveLength(0)
  })
  it('caps undo at 50', () => {
    for (let i = 0; i < 60; i++) s.addPart('lamp', i, i)
    let n = 0
    while (s.canUndo) { s.undo(); n++ }
    expect(n).toBe(50)
    expect(s.doc.parts).toHaveLength(10)
  })
  it('loadDoc deep-copies and resets history and health', () => {
    twoParts()
    s.health = { x: { overloadedMs: 1, popped: true } }
    const d = { parts: [{ id: 'a', kind: 'lamp' as const, x: 1, y: 2, rotation: 0 as const, params: {} }], wires: [] }
    s.loadDoc(d)
    d.parts[0]!.x = 99
    expect(s.doc.parts[0]!.x).toBe(1)
    expect(s.canUndo).toBe(false)
    expect(s.canRedo).toBe(false)
    expect(s.health).toEqual({})
  })
})

describe('edits', () => {
  it('rotatePart cycles', () => {
    const r = s.addPart('resistor', 0, 0)
    const seq: number[] = []
    for (let i = 0; i < 4; i++) { s.rotatePart(r); seq.push(s.doc.parts[0]!.rotation) }
    expect(seq).toEqual([90, 180, 270, 0])
  })
  it('removePart removes attached wires and health', () => {
    const { r, l } = twoParts()
    s.connect(`${r}:a`, `${l}:b`)
    s.health = { [r]: { overloadedMs: 1, popped: true } }
    s.removePart(r)
    expect(s.doc.parts.map((p) => p.id)).toEqual([l])
    expect(s.doc.wires).toHaveLength(0)
    expect(s.health[r]).toBeUndefined()
  })
  it('toggleSwitch is recorded, setPressed is not', () => {
    const sw = s.addPart('switch', 0, 0, { closed: false })
    const bt = s.addPart('button', 50, 0, { closed: false })
    expect(s.undoStack).toHaveLength(2)
    s.setPressed(bt, true)
    expect(s.doc.parts[1]!.params.closed).toBe(true)
    expect(s.undoStack).toHaveLength(2)
    s.toggleSwitch(sw)
    expect(s.undoStack).toHaveLength(3)
    expect(s.doc.parts[0]!.params.closed).toBe(true)
    s.undo()
    expect(s.doc.parts[0]!.params.closed).toBe(false)
  })
  it('undo and redo restore buttons as released', () => {
    const bt = s.addPart('button', 0, 0, { closed: false })
    s.addPart('lamp', 10, 10)
    s.setPressed(bt, true)
    s.undo()
    expect(s.doc.parts[0]!.params.closed).toBe(false)
    s.setPressed(bt, true)
    s.redo()
    expect(s.doc.parts[0]!.params.closed).toBe(false)
    // a press held during a recorded edit is not captured in the snapshot
    s.setPressed(bt, true)
    s.rotatePart(bt)
    s.undo()
    expect(s.doc.parts[0]!.params.closed).toBe(false)
  })
  it('undo during an uncommitted drag clears the drag state', () => {
    const r = s.addPart('resistor', 100, 100)
    s.movePart(r, 120, 120, false)
    s.undo()
    expect(s.dragStart).toBeNull()
  })
  it('setParam merges and is recorded', () => {
    const r = s.addPart('resistor', 0, 0, { ohms: 100 })
    s.setParam(r, { ohms: 470 })
    expect(s.doc.parts[0]!.params.ohms).toBe(470)
    s.undo()
    expect(s.doc.parts[0]!.params.ohms).toBe(100)
  })
  it('repair clears popped without history', () => {
    const r = s.addPart('led', 0, 0)
    s.health = { [r]: { overloadedMs: 700, popped: true } }
    const depth = s.undoStack.length
    s.repair(r)
    expect(s.health[r]).toEqual({ overloadedMs: 0, popped: false })
    expect(s.undoStack).toHaveLength(depth)
    expect(s.canRedo).toBe(false)
  })
  it('netlist getter omits popped', () => {
    const r = s.addPart('led', 0, 0)
    s.health = { [r]: { overloadedMs: 0, popped: true } }
    expect(s.netlist.parts).toHaveLength(0)
  })
})

describe('removePart during a drag', () => {
  it('records the pre-drag snapshot and clears the drag', () => {
    const id = s.addPart('lamp', 100, 100)
    s.movePart(id, 300, 300, false)
    s.removePart(id)
    expect(s.dragStart).toBeNull()
    s.undo()
    expect(s.doc.parts[0]).toMatchObject({ x: 100, y: 100 })
  })
})

describe('history after removals', () => {
  it('records snapshots after a wire was removed (filtered arrays hold proxies)', () => {
    setActivePinia(createPinia())
    const s = useWorkbenchStore()
    const a = s.addPart('battery', 0, 0, { voltage: 3 })
    const b = s.addPart('lamp', 300, 0)
    const w = s.connect(`${a}:a`, `${b}:a`)!
    s.connect(`${a}:b`, `${b}:b`)
    s.removeWire(w)
    expect(() => s.connect(`${a}:a`, `${b}:a`)).not.toThrow()
    s.undo()
    expect(s.doc.wires).toHaveLength(1)
  })
})

describe('setPosition / commitPosition', () => {
  /** One whole turn: move there and let go. */
  const turnTo = (id: string, position: number) => { s.setPosition(id, position); s.commitPosition(id) }
  const knob = (params = {}) => s.addPart('knob', 100, 100, { ohms: 1000, ...params })
  const pos = (id: string) => s.partsById.get(id)!.params.position

  it('is live, and records one pre-turn snapshot on commit', () => {
    const id = knob({ position: 0.5 })
    const n = s.undoStack.length
    s.setPosition(id, 0.6)
    s.setPosition(id, 0.8)
    expect(pos(id)).toBe(0.8)
    expect(s.undoStack).toHaveLength(n)
    turnTo(id, 0.9)
    expect(s.undoStack).toHaveLength(n + 1)
    s.commitPosition(id) // a second lift records nothing more
    expect(s.undoStack).toHaveLength(n + 1)
    s.undo()
    expect(pos(id)).toBe(0.5)
    s.redo()
    expect(pos(id)).toBe(0.9)
  })
  it('clamps to 0..1 and ignores a position that is not a number', () => {
    const id = knob()
    turnTo(id, 7)
    expect(pos(id)).toBe(1)
    turnTo(id, -3)
    expect(pos(id)).toBe(0)
    turnTo(id, Number.POSITIVE_INFINITY)
    expect(pos(id)).toBe(1)
    const n = s.undoStack.length
    turnTo(id, Number.NaN)
    expect(pos(id)).toBe(1)
    expect(s.undoStack).toHaveLength(n)
  })
  it('does not drift over repeated steps', () => {
    const id = knob({ position: 0.5 })
    for (let i = 0; i < 3; i++) turnTo(id, pos(id)! + 0.05)
    expect(pos(id)).toBe(0.65)
  })
  it('records nothing, and keeps redo, when a turn ends where it began', () => {
    const id = knob()
    turnTo(id, 0.9)
    s.undo()
    const n = s.undoStack.length
    turnTo(id, 0.5) // the middle is where a knob without a position already is
    s.setPosition(id, 0.7)
    turnTo(id, 0.5)
    expect(s.undoStack).toHaveLength(n)
    expect(s.canRedo).toBe(true)
    expect(s.dragStart).toBeNull()
  })
  it('only knobs have a position', () => {
    const r = s.addPart('resistor', 0, 0, { ohms: 330 })
    const before = snap()
    turnTo(r, 0.2)
    turnTo('nope', 0.2)
    expect(snap()).toEqual(before)
    expect(s.undoStack).toHaveLength(1)
  })
  it('removing the knob mid-turn records the pre-turn snapshot', () => {
    const id = knob({ position: 0.5 })
    s.setPosition(id, 0.9)
    s.removePart(id)
    s.undo()
    expect(pos(id)).toBe(0.5)
    expect(s.dragStart).toBeNull()
  })
})

describe('the netlist and where the parts are', () => {
  it('is the same object after a move that changes nothing caught, and a new one when a reed is caught or let go', () => {
    const lampId = s.addPart('lamp', 600, 300)
    const reed = s.addPart('reed', 100, 100)
    const mg = s.addPart('magnet', 400, 100)
    const open = s.netlist
    s.movePart(lampId, 620, 320, false)
    expect(s.netlist).toBe(open)
    s.movePart(mg, 300, 100, true) // still out of reach
    expect(s.netlist).toBe(open)
    s.movePart(mg, 150, 100, true) // in reach
    const caught = s.netlist
    expect(caught).not.toBe(open)
    expect(caught.parts.find((p) => p.id === reed)!.params.closed).toBe(true)
    s.movePart(mg, 130, 100, true) // still in reach
    expect(s.netlist).toBe(caught)
    s.movePart(reed, 600, 600, true) // pulled away from the magnet
    expect(s.netlist.parts.find((p) => p.id === reed)!.params.closed).toBe(false)
  })
})
