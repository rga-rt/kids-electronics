import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { forceCloseDatabase, IDBFactory } from 'fake-indexeddb'
import { openDB, unwrap, type IDBPDatabase } from 'idb'
import { reactive } from 'vue'
import { openStorage, type Profile, type Progress, type SavedCircuit } from '../../lib/storage'

const profile: Profile = { id: 'p1', name: 'Sofi', age: 10, avatar: 'lumi', muted: false, createdAt: 1 }
const g = globalThis as { indexedDB?: unknown }
const original = g.indexedDB

const progress: Progress = { profileId: 'p1', projects: { 'w1-p1': { stars: 3, completedAt: 5, hintsUsed: 0 } } }
const circuit = (id: string, profileId = 'p1', updatedAt = 10): SavedCircuit => ({
  id,
  profileId,
  name: `Mi circuito ${id}`,
  doc: {
    parts: [
      { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 3 } },
      { id: 'led', kind: 'led', x: 100, y: 0, rotation: 90, params: { color: 'red' } },
    ],
    wires: [{ id: 'w1', from: 'bat:a', to: 'led:a' }],
  },
  schemaVersion: 1,
  createdAt: 1,
  updatedAt,
})
const ids = (list: SavedCircuit[]) => list.map((c) => c.id)
/** The database exactly as Release 0 created it, with a kid's data in it. */
async function openRelease0(): Promise<IDBPDatabase> {
  const db = await openDB('chispa', 1, {
    upgrade(d) {
      d.createObjectStore('profiles', { keyPath: 'id' })
      d.createObjectStore('progress', { keyPath: 'profileId' })
    },
  })
  await db.put('profiles', profile)
  await db.put('progress', progress)
  return db
}
/** What a later release would do; rejects instead of hanging if an older connection stays open. */
function openNewerVersion(): Promise<IDBPDatabase> {
  let refuse: (e: Error) => void = () => {}
  const blocked = new Promise<never>((_, reject) => { refuse = reject })
  return Promise.race([openDB('chispa', 3, { blocked: () => refuse(new Error('upgrade blocked')) }), blocked])
}
const failWrites = () =>
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
    throw new DOMException('disk full', 'QuotaExceededError')
  })

afterEach(() => {
  g.indexedDB = original
  vi.restoreAllMocks()
})

describe('openStorage fallback', () => {
  it('falls back to memory when indexedDB is missing', async () => {
    g.indexedDB = undefined
    const s = await openStorage()
    expect(s.persistent).toBe(false)
  })

  it('falls back to memory when indexedDB.open throws, and still round-trips', async () => {
    g.indexedDB = { open: () => { throw new Error('denied') } }
    const s = await openStorage()
    expect(s.persistent).toBe(false)
    await s.saveProfile(profile)
    expect(await s.listProfiles()).toEqual([profile])
    await s.saveProgress({ profileId: 'p1', projects: { a: { stars: 2, completedAt: 5, hintsUsed: 1 } } })
    expect((await s.getProgress('p1')).projects.a!.stars).toBe(2)
    await s.deleteProfile('p1')
    expect(await s.listProfiles()).toEqual([])
    expect((await s.getProgress('p1')).projects).toEqual({})
  })
})

describe('openStorage with IndexedDB', () => {
  it('persists across opens', async () => {
    g.indexedDB = new IDBFactory()
    const s = await openStorage()
    expect(s.persistent).toBe(true)
    await s.saveProfile(profile)
    await s.saveProgress({ profileId: 'p1', projects: { a: { stars: 3, completedAt: 5, hintsUsed: 0 } } })
    const again = await openStorage()
    expect(await again.listProfiles()).toEqual([profile])
    expect((await again.getProgress('p1')).projects.a!.stars).toBe(3)
    await again.deleteProfile('p1')
    expect((await openStorage()).persistent).toBe(true)
    expect(await (await openStorage()).listProfiles()).toEqual([])
  })

  it('keeps working in memory (persistent=false) when a write fails', async () => {
    g.indexedDB = new IDBFactory()
    const s = await openStorage()
    // Break the underlying database so the next write rejects.
    g.indexedDB = undefined
    const db = (s as unknown as { _db: { close(): void } })._db
    db.close()
    await s.saveProfile(profile)
    expect(s.persistent).toBe(false)
    expect(await s.listProfiles()).toEqual([profile])
  })
})

describe('openStorage with a hung open', () => {
  it('falls back to memory when the open never answers', async () => {
    // A real open request that never fires any event: no success, no error, no blocked.
    g.indexedDB = { open: () => new IDBOpenDBRequest() }
    const onBlocked = vi.fn()
    const started = Date.now()
    const s = await openStorage(80, onBlocked)
    expect(Date.now() - started).toBeGreaterThanOrEqual(70)
    expect(s.persistent).toBe(false)
    expect(onBlocked).not.toHaveBeenCalled()
    await s.saveProfile(profile)
    expect(await s.listProfiles()).toEqual([profile])
  })

  it('falls back to memory when a blocked open then fails', async () => {
    const req = new IDBOpenDBRequest()
    g.indexedDB = { open: () => req }
    const onBlocked = vi.fn()
    setTimeout(() => req.dispatchEvent(new IDBVersionChangeEvent('blocked', { oldVersion: 1, newVersion: 2 })), 10)
    setTimeout(() => {
      // Fail it the way a browser does: done, with an error, then an 'error' event (any fake-indexeddb event type will do).
      Object.assign(req, { readyState: 'done', error: new DOMException('aborted', 'AbortError') })
      req.dispatchEvent(new IDBVersionChangeEvent('error'))
    }, 150)
    const s = await openStorage(50, onBlocked)
    expect(onBlocked).toHaveBeenCalledTimes(1)
    expect(s.persistent).toBe(false)
  })

  it('clears its timeout once the open answers', async () => {
    g.indexedDB = new IDBFactory()
    const set = vi.spyOn(globalThis, 'setTimeout')
    const clear = vi.spyOn(globalThis, 'clearTimeout')
    ;(await openStorage(4321)).persistent
    const gate = set.mock.calls.findIndex((c) => c[1] === 4321)
    expect(gate).toBeGreaterThanOrEqual(0)
    expect(clear).toHaveBeenCalledWith(set.mock.results[gate]!.value)
  })

  it('closes the database when the first read fails, and carries on in memory', async () => {
    g.indexedDB = new IDBFactory()
    ;(await openRelease0()).close()
    vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(() => {
      throw new DOMException('broken', 'UnknownError')
    })
    const close = vi.spyOn(IDBDatabase.prototype, 'close')
    const s = await openStorage()
    expect(s.persistent).toBe(false)
    expect(close).toHaveBeenCalled()
  })
})

describe('upgrading a Release 0 device (IndexedDB v1)', () => {
  it('keeps the profile and progress, and starts with no circuits', async () => {
    g.indexedDB = new IDBFactory()
    ;(await openRelease0()).close()

    const s = await openStorage()
    expect(s.persistent).toBe(true)
    expect(await s.listProfiles()).toEqual([profile])
    expect(await s.getProgress('p1')).toEqual(progress)
    expect(await s.listCircuits('p1')).toEqual([])

    await s.saveCircuit(circuit('c1'))
    expect(s.persistent).toBe(true)
    const again = await openStorage()
    expect(await again.listProfiles()).toEqual([profile])
    expect(await again.getProgress('p1')).toEqual(progress)
    expect(await again.listCircuits('p1')).toEqual([circuit('c1')])
  })

  it('waits out an old connection that is about to close, as when tabs reload together after an update', async () => {
    g.indexedDB = new IDBFactory()
    const oldTab = await openRelease0()
    setTimeout(() => oldTab.close(), 100)

    const onBlocked = vi.fn()
    const s = await openStorage(undefined, onBlocked)
    expect(s.persistent).toBe(true)
    expect(onBlocked).not.toHaveBeenCalled() // closed before the gate: no message
    expect(await s.listProfiles()).toEqual([profile])
    expect(await s.getProgress('p1')).toEqual(progress)
  })

  it('a second tab whose open is queued behind the blocked upgrade (no blocked event of its own) waits too', async () => {
    g.indexedDB = new IDBFactory()
    const oldTab = await openRelease0()
    const first = vi.fn()
    const second = vi.fn()
    const tabs = [openStorage(100, first)]
    await new Promise((r) => setTimeout(r, 20))
    let settled = false
    tabs.push(openStorage(100, second).then((s) => { settled = true; return s }))
    await new Promise((r) => setTimeout(r, 800))
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
    expect(settled).toBe(false)

    oldTab.close()
    for (const s of await Promise.all(tabs)) {
      expect(s.persistent).toBe(true)
      expect(await s.listProfiles()).toEqual([profile])
    }
  })

  it('falls back to memory when an open hangs on a device with no Release 0 database to upgrade', async () => {
    const fresh = new IDBFactory()
    g.indexedDB = { open: () => new IDBOpenDBRequest(), databases: () => fresh.databases() }
    const onBlocked = vi.fn()
    expect((await openStorage(50, onBlocked)).persistent).toBe(false)
    expect(onBlocked).not.toHaveBeenCalled()
  })

  it('keeps waiting while an old Release 0 tab blocks the upgrade past the gate, then loads everything once it closes', async () => {
    g.indexedDB = new IDBFactory()
    const oldTab = await openRelease0() // like Release 0, it ignores versionchange

    const onBlocked = vi.fn()
    let settled: Awaited<ReturnType<typeof openStorage>> | null = null
    const opening = openStorage(100, onBlocked).then((s) => (settled = s))
    await new Promise((r) => setTimeout(r, 400))
    // Past the gate: no memory fallback, the caller is told to show the "close the other tabs" message.
    expect(settled).toBeNull()
    expect(onBlocked).toHaveBeenCalledTimes(1)

    oldTab.close()
    const s = await opening
    expect(s.persistent).toBe(true)
    expect(await s.listProfiles()).toEqual([profile])
    expect(await s.getProgress('p1')).toEqual(progress)
    await s.saveCircuit(circuit('c1'))
    expect(await (await openStorage()).listCircuits('p1')).toEqual([circuit('c1')])
  })
})

describe('saved circuits', () => {
  it('saves, lists, overwrites and deletes across opens', async () => {
    g.indexedDB = new IDBFactory()
    const s = await openStorage()
    await s.saveCircuit(circuit('c1'))
    await s.saveCircuit({ ...circuit('c1'), name: 'Alarma', updatedAt: 20 })
    const again = await openStorage()
    expect(await again.listCircuits('p1')).toEqual([{ ...circuit('c1'), name: 'Alarma', updatedAt: 20 }])
    await again.deleteCircuit('c1')
    expect(await again.listCircuits('p1')).toEqual([])
    expect(await (await openStorage()).listCircuits('p1')).toEqual([])
  })

  it('commits a circuit save at once, so a save made as the page goes away (pagehide) is kept', async () => {
    g.indexedDB = new IDBFactory()
    const s = await openStorage()
    const { IDBTransaction } = await import('fake-indexeddb')
    const commit = vi.spyOn(IDBTransaction.prototype, 'commit')
    await s.saveCircuit(circuit('c1'))
    expect(commit).toHaveBeenCalledTimes(1)
    commit.mockRestore()
    expect(s.persistent).toBe(true)
    expect(ids(await (await openStorage()).listCircuits('p1'))).toEqual(['c1'])
  })

  it("lists one profile's circuits, newest updatedAt first", async () => {
    g.indexedDB = new IDBFactory()
    const s = await openStorage()
    await s.saveCircuit(circuit('mid', 'p1', 20))
    await s.saveCircuit(circuit('new', 'p1', 30))
    await s.saveCircuit(circuit('old', 'p1', 10))
    await s.saveCircuit(circuit('other', 'p2', 40))
    expect(ids(await s.listCircuits('p1'))).toEqual(['new', 'mid', 'old'])
    expect(ids(await (await openStorage()).listCircuits('p1'))).toEqual(['new', 'mid', 'old'])
  })

  it('stores a plain copy of a Vue proxy and returns copies', async () => {
    g.indexedDB = new IDBFactory()
    const s = await openStorage()
    const live = reactive(circuit('c1'))
    await s.saveCircuit(live)
    expect(s.persistent).toBe(true)
    live.doc.parts[0]!.x = 999
    const [listed] = await s.listCircuits('p1')
    expect(listed).toEqual(circuit('c1'))
    listed!.doc.wires.length = 0
    expect(await s.listCircuits('p1')).toEqual([circuit('c1')])
    expect(await (await openStorage()).listCircuits('p1')).toEqual([circuit('c1')])
  })

  it("deleteProfile removes that profile's circuits only", async () => {
    g.indexedDB = new IDBFactory()
    const s = await openStorage()
    await s.saveProfile(profile)
    await s.saveCircuit(circuit('a', 'p1'))
    await s.saveCircuit(circuit('keep', 'p2'))
    // Written by another connection, so this one has no in-memory copy of it.
    await (await openStorage()).saveCircuit(circuit('elsewhere', 'p1'))
    await s.deleteProfile('p1')
    expect(s.persistent).toBe(true)
    expect(await s.listCircuits('p1')).toEqual([])
    expect(ids(await s.listCircuits('p2'))).toEqual(['keep'])
    const again = await openStorage()
    expect(await again.listCircuits('p1')).toEqual([])
    expect(ids(await again.listCircuits('p2'))).toEqual(['keep'])
  })

  it('keeps a circuit readable in memory (persistent=false) when the write hits the quota', async () => {
    g.indexedDB = new IDBFactory()
    const s = await openStorage()
    await s.saveCircuit(circuit('saved', 'p1', 1))
    failWrites()
    await s.saveCircuit(circuit('c1', 'p1', 2))
    expect(s.persistent).toBe(false)
    expect(ids(await s.listCircuits('p1'))).toEqual(['c1', 'saved'])
    vi.restoreAllMocks()
    expect(ids(await (await openStorage()).listCircuits('p1'))).toEqual(['saved'])
    // The abandoned handle must not hold up a later release.
    ;(await openNewerVersion()).close()
  })

  it('works in memory without IndexedDB', async () => {
    g.indexedDB = undefined
    const s = await openStorage()
    await s.saveCircuit(circuit('c1'))
    await s.saveCircuit(circuit('c2', 'p2'))
    expect(await s.listCircuits('p1')).toEqual([circuit('c1')])
    await s.deleteCircuit('c1')
    expect(await s.listCircuits('p1')).toEqual([])
    await s.deleteProfile('p2')
    expect(await s.listCircuits('p2')).toEqual([])
  })
})

describe('losing the connection', () => {
  async function filled() {
    g.indexedDB = new IDBFactory()
    const s = await openStorage()
    await s.saveProfile(profile)
    await s.saveProgress(progress)
    await s.saveCircuit(circuit('c1'))
    return s
  }
  async function expectInMemory(s: Awaited<ReturnType<typeof openStorage>>) {
    expect(s.persistent).toBe(false)
    expect(await s.listProfiles()).toEqual([profile])
    expect(await s.getProgress('p1')).toEqual(progress)
    expect(await s.listCircuits('p1')).toEqual([circuit('c1')])
    await s.saveCircuit(circuit('c2', 'p1', 20))
    expect(ids(await s.listCircuits('p1'))).toEqual(['c2', 'c1'])
  }

  it('lets a newer version upgrade, and carries on in memory', async () => {
    const s = await filled()
    const newer = await openNewerVersion()
    await expectInMemory(s)
    expect(await newer.getAll('circuits')).toEqual([circuit('c1')])
    newer.close()
  })

  it('still loads everything when a newer version asks in the middle of the first read', async () => {
    await filled()
    const getAll = IDBObjectStore.prototype.getAll
    vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementationOnce(function (this: IDBObjectStore) {
      const request = getAll.call(this)
      this.transaction.db.dispatchEvent(new IDBVersionChangeEvent('versionchange', { oldVersion: 2, newVersion: 3 }))
      return request
    })
    await expectInMemory(await openStorage())
  })

  it('carries on in memory when the browser terminates the connection', async () => {
    const s = await filled()
    const db = (s as unknown as { _db: IDBPDatabase })._db
    forceCloseDatabase(unwrap(db) as never)
    await vi.waitFor(() => expect(s.persistent).toBe(false))
    await expectInMemory(s)
  })
})
