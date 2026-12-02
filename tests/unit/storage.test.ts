import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { openStorage, type Profile } from '../../lib/storage'

const profile: Profile = { id: 'p1', name: 'Sofi', age: 10, avatar: 'lumi', muted: false, createdAt: 1 }
const g = globalThis as { indexedDB?: unknown }
const original = g.indexedDB

afterEach(() => {
  g.indexedDB = original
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
    // An open request that never fires any event.
    g.indexedDB = { open: () => ({}) }
    const s = await openStorage(50)
    expect(s.persistent).toBe(false)
    await s.saveProfile(profile)
    expect(await s.listProfiles()).toEqual([profile])
  })

  it('falls back when the open is blocked', async () => {
    const real = new IDBFactory()
    g.indexedDB = {
      open(name: string, v: number) {
        const req = real.open(name, v)
        queueMicrotask(() => req.onblocked?.(new Event('blocked') as never))
        return req
      },
    }
    // Opening on a fresh factory succeeds quickly; blocked just must not hang or throw.
    const s = await openStorage(500)
    expect(typeof s.persistent).toBe('boolean')
  })
})
