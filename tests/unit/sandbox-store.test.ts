import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { CircuitDoc } from '../../lib/circuit/doc'

const g = globalThis as { indexedDB?: unknown }

// Memory-only storage (no IndexedDB): every write lands in the in-memory copy, which is what we read back.
async function setup() {
  vi.resetModules()
  g.indexedDB = undefined
  setActivePinia(createPinia())
  const { useProfilesStore } = await import('../../stores/profiles')
  const { useSandboxStore, AUTOSAVE_MS } = await import('../../stores/sandbox')
  const { useWorkbenchStore } = await import('../../stores/workbench')
  const profiles = useProfilesStore()
  await profiles.load()
  const kid = (await profiles.create('Sofi', 10, 'lumi'))!
  const sandbox = useSandboxStore()
  const wb = useWorkbenchStore()
  const token = sandbox.attach()
  await sandbox.load(kid.id)
  const stop = sandbox.track()
  const st = await profiles.store()
  const stored = async (id: string) => (await st.listCircuits(kid.id)).find((c) => c.id === id)
  return { profiles, sandbox, wb, kid, st, stored, stop, token, AUTOSAVE_MS }
}

describe('sandbox store', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('autosaves 1000 ms after the last edit, not at 999 ms', async () => {
    const { sandbox, wb, stored, AUTOSAVE_MS } = await setup()
    expect(AUTOSAVE_MS).toBe(1000)
    const id = await sandbox.newCircuit()
    wb.addPart('lamp', 100, 100)
    await vi.advanceTimersByTimeAsync(999)
    expect((await stored(id))!.doc.parts).toHaveLength(0)
    expect(sandbox.savedAt).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect((await stored(id))!.doc.parts).toHaveLength(1)
    expect(sandbox.savedAt).not.toBeNull()
  })

  it('each edit restarts the wait', async () => {
    const { sandbox, wb, stored } = await setup()
    const id = await sandbox.newCircuit()
    wb.addPart('lamp', 100, 100)
    await vi.advanceTimersByTimeAsync(800)
    wb.addPart('led', 300, 100)
    await vi.advanceTimersByTimeAsync(800)
    expect((await stored(id))!.doc.parts).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(200)
    expect((await stored(id))!.doc.parts).toHaveLength(2)
  })

  it('opening another circuit within the second saves the edit to the circuit it belongs to (Review Focus 4)', async () => {
    const { sandbox, wb, stored } = await setup()
    const a = await sandbox.newCircuit()
    const b = await sandbox.newCircuit()
    await sandbox.open(a)
    wb.addPart('lamp', 100, 100)
    await vi.advanceTimersByTimeAsync(500)
    await sandbox.open(b)
    expect((await stored(a))!.doc.parts.map((p) => p.kind)).toEqual(['lamp'])
    expect((await stored(b))!.doc.parts).toHaveLength(0)
    expect(sandbox.currentId).toBe(b)
    expect(wb.doc.parts).toHaveLength(0)
    // Nothing left over that could land in B later.
    await vi.advanceTimersByTimeAsync(3000)
    expect((await stored(b))!.doc.parts).toHaveLength(0)
    expect((await stored(a))!.doc.parts).toHaveLength(1)
  })

  it('newCircuit also saves the pending edit first', async () => {
    const { sandbox, wb, stored } = await setup()
    const a = await sandbox.newCircuit()
    wb.addPart('lamp', 100, 100)
    const b = await sandbox.newCircuit()
    expect((await stored(a))!.doc.parts).toHaveLength(1)
    expect((await stored(b))!.doc.parts).toHaveLength(0)
  })

  it('an edit made while a new circuit is still being written stays with the circuit it was made in', async () => {
    const { sandbox, wb, stored, st } = await setup()
    const a = await sandbox.newCircuit()
    // A slow device: the new circuit's write takes a while, and the kid keeps building on A meanwhile.
    const real = st.saveCircuit.bind(st)
    const slow = vi.spyOn(st, 'saveCircuit').mockImplementation(async (c) => {
      await new Promise((r) => setTimeout(r, 50))
      await real(c)
    })
    const making = sandbox.newCircuit()
    await vi.advanceTimersByTimeAsync(10)
    wb.addPart('lamp', 100, 100)
    await vi.advanceTimersByTimeAsync(100)
    const b = await making
    slow.mockRestore()
    await vi.advanceTimersByTimeAsync(3000)
    await sandbox.flush()
    expect((await stored(a))!.doc.parts.map((p) => p.kind)).toEqual(['lamp'])
    expect((await stored(b))!.doc.parts).toHaveLength(0)
  })

  it('an edit is only ever recorded against a circuit that is on the bench: a skipped load never lets the bench overwrite it', async () => {
    const { sandbox, wb, stored } = await setup()
    let owns = true
    sandbox.attach(() => owns)
    const a = await sandbox.newCircuit()
    wb.addPart('lamp', 100, 100)
    await sandbox.flush()
    const b = await sandbox.newCircuit()
    // Not the bench's owner now: opening A cannot load it, so A must not become the circuit edits go to.
    owns = false
    await sandbox.open(a)
    expect(sandbox.currentId).not.toBe(a)
    wb.loadDoc({ parts: [], wires: [] }) // someone else's bench
    wb.addPart('led', 300, 100)
    owns = true
    wb.addPart('motor', 500, 100)
    await vi.advanceTimersByTimeAsync(2000)
    await sandbox.flush()
    expect((await stored(a))!.doc.parts.map((p) => p.kind)).toEqual(['lamp'])
    expect((await stored(b))!.doc.parts).toHaveLength(0)
  })

  it('a circuit loaded while owned is not overwritten after the bench changed hands and ownership came back', async () => {
    const { sandbox, wb, stored } = await setup()
    let owns = true
    sandbox.attach(() => owns)
    const a = await sandbox.newCircuit()
    wb.addPart('lamp', 100, 100)
    await sandbox.flush()
    owns = false
    wb.loadDoc({ parts: [], wires: [] })
    owns = true
    wb.addPart('led', 300, 100)
    await vi.advanceTimersByTimeAsync(2000)
    await sandbox.flush()
    expect((await stored(a))!.doc.parts.map((p) => p.kind)).toEqual(['lamp'])
    // Opening it again puts it back on the bench, and edits count again.
    await sandbox.open(a)
    wb.addPart('buzzer', 300, 300)
    await vi.advanceTimersByTimeAsync(1000)
    expect((await stored(a))!.doc.parts.map((p) => p.kind)).toEqual(['lamp', 'buzzer'])
  })

  it('once released, bench changes are not edits and a late newCircuit does not load onto the bench', async () => {
    const { sandbox, wb, stored, token } = await setup()
    const a = await sandbox.newCircuit()
    sandbox.release(token)
    wb.loadDoc({ parts: [], wires: [] })
    wb.addPart('lamp', 100, 100) // another page's bench now
    await vi.advanceTimersByTimeAsync(2000)
    expect((await stored(a))!.doc.parts).toHaveLength(0)
    await sandbox.newCircuit()
    expect(wb.doc.parts.map((p) => p.kind)).toEqual(['lamp'])
  })

  it('flush saves a pending edit at once (leaving the page)', async () => {
    const { sandbox, wb, stored } = await setup()
    const id = await sandbox.newCircuit()
    wb.addPart('lamp', 100, 100)
    await vi.advanceTimersByTimeAsync(200)
    await sandbox.flush()
    expect((await stored(id))!.doc.parts).toHaveLength(1)
  })

  it('the pending save keeps the doc as it was at the edit, bound to its circuit', async () => {
    const { sandbox, wb, stored, stop } = await setup()
    const a = await sandbox.newCircuit()
    wb.addPart('lamp', 100, 100)
    stop() // no longer tracking: what the bench does next is not A's
    wb.addPart('led', 300, 100)
    await vi.advanceTimersByTimeAsync(1000)
    expect((await stored(a))!.doc.parts.map((p) => p.kind)).toEqual(['lamp'])
  })

  it('opening a circuit is not an edit: it keeps its date and its place', async () => {
    const { sandbox, stored } = await setup()
    const a = await sandbox.newCircuit()
    await vi.advanceTimersByTimeAsync(10)
    await sandbox.newCircuit()
    const before = (await stored(a))!.updatedAt
    await sandbox.open(a)
    await vi.advanceTimersByTimeAsync(3000)
    expect((await stored(a))!.updatedAt).toBe(before)
    expect(sandbox.savedAt).toBeNull()
  })

  it('saves buttons released, never pressed', async () => {
    const { sandbox, wb, stored } = await setup()
    const id = await sandbox.newCircuit()
    const btn = wb.addPart('button', 100, 100, { closed: false })
    wb.setPressed(btn, true)
    await vi.advanceTimersByTimeAsync(1000)
    expect((await stored(id))!.doc.parts[0]!.params.closed).toBe(false)
  })

  it('names circuits Mi circuito 1, 2, and after deleting 1 the next is 3', async () => {
    const { sandbox } = await setup()
    const one = await sandbox.newCircuit()
    const two = await sandbox.newCircuit()
    const name = (id: string) => sandbox.circuits.find((c) => c.id === id)?.name
    expect(name(one)).toBe('Mi circuito 1')
    expect(name(two)).toBe('Mi circuito 2')
    await sandbox.remove(one)
    expect(name(await sandbox.newCircuit())).toBe('Mi circuito 3')
  })

  it('counts auto names in both languages', async () => {
    const { sandbox } = await setup()
    await sandbox.newCircuit()
    await sandbox.newCircuit()
    sandbox.locale = 'en'
    const id = await sandbox.newCircuit()
    expect(sandbox.circuits.find((c) => c.id === id)?.name).toBe('My circuit 3')
    sandbox.locale = 'es'
    const next = await sandbox.newCircuit()
    expect(sandbox.circuits.find((c) => c.id === next)?.name).toBe('Mi circuito 4')
  })

  it('rename: a blank name keeps the old one; a 40-character name is cut to 30', async () => {
    const { sandbox, stored } = await setup()
    const id = await sandbox.newCircuit()
    await sandbox.rename(id, '   ')
    expect((await stored(id))!.name).toBe('Mi circuito 1')
    await sandbox.rename(id, '  Mi   cohete  ')
    expect((await stored(id))!.name).toBe('Mi cohete')
    await sandbox.rename(id, 'x'.repeat(40))
    expect((await stored(id))!.name).toBe('x'.repeat(30))
    expect(sandbox.circuits.find((c) => c.id === id)!.name).toBe('x'.repeat(30))
  })

  it('removing a circuit with a pending edit never writes it back', async () => {
    const { sandbox, wb, stored, st, kid } = await setup()
    const a = await sandbox.newCircuit()
    const b = await sandbox.newCircuit()
    await sandbox.open(a)
    wb.addPart('lamp', 100, 100)
    await sandbox.remove(a)
    await vi.advanceTimersByTimeAsync(3000)
    await sandbox.flush()
    expect(await stored(a)).toBeUndefined()
    expect((await st.listCircuits(kid.id)).map((c) => c.id)).toEqual([b])
    // The bench moved on to another circuit.
    expect(sandbox.currentId).toBe(b)
  })

  it('removing the last circuit starts a fresh one', async () => {
    const { sandbox } = await setup()
    const a = await sandbox.newCircuit()
    await sandbox.remove(a)
    expect(sandbox.circuits).toHaveLength(1)
    expect(sandbox.currentId).toBe(sandbox.circuits[0]!.id)
    expect(sandbox.currentId).not.toBe(a)
  })

  it('removing the profile drops its pending save: no orphan circuits', async () => {
    const { sandbox, wb, st, kid, profiles } = await setup()
    await sandbox.newCircuit()
    wb.addPart('lamp', 100, 100)
    await profiles.remove(kid.id)
    await vi.advanceTimersByTimeAsync(3000)
    await sandbox.flush()
    expect(await st.listCircuits(kid.id)).toEqual([])
  })

  it('starts with no popped parts: health is not saved', async () => {
    const { sandbox, wb } = await setup()
    const a = await sandbox.newCircuit()
    const lamp = wb.addPart('lamp', 100, 100)
    wb.health[lamp] = { overloadedMs: 999, popped: true }
    await sandbox.newCircuit()
    await sandbox.open(a)
    expect(wb.doc.parts).toHaveLength(1)
    expect(wb.health).toEqual({})
  })

  it('importDoc copies a project circuit into a new saved circuit named after it', async () => {
    const { sandbox, stored } = await setup()
    const doc: CircuitDoc = {
      parts: [
        { id: 'b1', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
        { id: 'k1', kind: 'button', x: 200, y: 0, rotation: 90, params: { closed: true } },
      ],
      wires: [{ id: 'w1', from: 'b1:a', to: 'k1:a' }],
    }
    const id = await sandbox.importDoc(doc, 'Circuito de El foco')
    const c = (await stored(id))!
    expect(c.name).toBe('Circuito de El foco')
    expect(c.doc.parts.map((p) => p.kind)).toEqual(['battery', 'button'])
    expect(c.doc.parts[1]!.params.closed).toBe(false)
    expect(c.doc.wires).toHaveLength(1)
    expect(sandbox.circuits[0]!.id).toBe(id)
  })

  it('a long imported name is cut at a word, with an ellipsis, to fit 30 characters', async () => {
    const { sandbox } = await setup()
    const id = await sandbox.importDoc({ parts: [], wires: [] }, 'Circuito de En fila o lado a lado')
    const name = sandbox.circuits.find((c) => c.id === id)!.name
    expect(name).toBe('Circuito de En fila o lado a…')
    expect(Array.from(name).length).toBeLessThanOrEqual(30)
  })

  it('keeps profiles.storageOk in step with storage after saves and deletes', async () => {
    const { sandbox, wb, profiles } = await setup()
    const id = await sandbox.newCircuit()
    profiles.storageOk = true
    wb.addPart('lamp', 100, 100)
    await vi.advanceTimersByTimeAsync(1000)
    expect(profiles.storageOk).toBe(false) // memory only
    profiles.storageOk = true
    await sandbox.remove(id)
    expect(profiles.storageOk).toBe(false)
  })
})
