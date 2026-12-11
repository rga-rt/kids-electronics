import { describe, it, expect, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { setActivePinia, createPinia } from 'pinia'
import { openRelease0 } from './fixtures/release-0'

const g = globalThis as { indexedDB?: unknown; navigator?: unknown }

async function freshStore(withIdb = false) {
  vi.resetModules()
  g.indexedDB = withIdb ? new IDBFactory() : undefined
  setActivePinia(createPinia())
  const { useProfilesStore } = await import('../../stores/profiles')
  const s = useProfilesStore()
  await s.load()
  return s
}

describe('profiles store', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  })

  it('create sanitizes, activates, and flags unsaved storage', async () => {
    const s = await freshStore()
    const p = await s.create('  Sofi  ', 10, 'lumi')
    expect(p?.name).toBe('Sofi')
    expect(s.activeId).toBe(p!.id)
    expect(s.storageOk).toBe(false)
  })

  it('refuses blank names', async () => {
    const s = await freshStore()
    expect(await s.create('   ', 10, 'lumi')).toBeNull()
    expect(s.profiles).toHaveLength(0)
  })

  it('asks for persistent storage once, on the first profile only', async () => {
    const persist = vi.fn().mockResolvedValue(true)
    vi.stubGlobal('navigator', { storage: { persist }, language: 'es-MX' })
    const s = await freshStore()
    await s.create('A', 9, 'chispa')
    await s.create('B', 9, 'zum')
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('does not break when navigator.storage is missing', async () => {
    vi.stubGlobal('navigator', { language: 'es-MX' })
    const s = await freshStore()
    await expect(s.create('A', 9, 'chispa')).resolves.toBeTruthy()
  })

  it('recordProject keeps the best result', async () => {
    const s = await freshStore()
    await s.create('A', 9, 'chispa')
    await s.recordProject('p1', 2, 3)
    await s.recordProject('p1', 1, 0)
    expect(s.progress!.projects.p1!.stars).toBe(2)
    await s.recordProject('p1', 2, 1)
    expect(s.progress!.projects.p1!.hintsUsed).toBe(1)
    await s.recordProject('p1', 2, 5)
    expect(s.progress!.projects.p1!.hintsUsed).toBe(1)
    await s.recordProject('p1', 3, 9)
    expect(s.progress!.projects.p1!.stars).toBe(3)
  })

  it('setMuted persists on the profile (checked against storage)', async () => {
    const s = await freshStore(true)
    await s.create('A', 9, 'chispa')
    await s.setMuted(true)
    expect(s.profiles[0]!.muted).toBe(true)
    const { openStorage } = await import('../../lib/storage')
    const saved = await (await openStorage()).listProfiles()
    expect(saved).toHaveLength(1)
    expect(saved[0]!.muted).toBe(true)
  })

  it('remove deletes the profile and its progress from storage', async () => {
    const s = await freshStore(true)
    const p = (await s.create('A', 9, 'chispa'))!
    await s.recordProject('p1', 1, 0)
    const { openStorage } = await import('../../lib/storage')
    expect((await (await openStorage()).getProgress(p.id)).projects.p1!.stars).toBe(1)
    await s.remove(p.id)
    expect(s.profiles).toHaveLength(0)
    expect(s.activeId).toBeNull()
    expect(s.progress).toBeNull()
    const st = await openStorage()
    expect(await st.listProfiles()).toEqual([])
    expect((await st.getProgress(p.id)).projects).toEqual({})
  })

  it('create before load keeps existing profiles and does not ask for persistence', async () => {
    vi.resetModules()
    g.indexedDB = new IDBFactory()
    const persist = vi.fn().mockResolvedValue(true)
    vi.stubGlobal('navigator', { storage: { persist }, language: 'es-MX' })
    // Seed one profile directly in IndexedDB.
    const { openStorage } = await import('../../lib/storage')
    await (await openStorage()).saveProfile({ id: 'old', name: 'Ana', age: 9, avatar: 'zum', muted: false, createdAt: 1 })
    vi.resetModules()
    setActivePinia(createPinia())
    const { useProfilesStore } = await import('../../stores/profiles')
    const s = useProfilesStore()
    // No explicit load(): create() and load() race.
    await Promise.all([s.create('Leo', 11, 'robi'), s.load()])
    expect(s.profiles.map((p) => p.name)).toEqual(['Ana', 'Leo'])
    expect(persist).not.toHaveBeenCalled()
    expect(s.storageOk).toBe(true)
  })

  describe('a Release 0 tab still open during the upgrade', { timeout: 10_000 }, () => {
    /** IndexedDB as Release 0 left it, with a kid in it, and the Release 0 tab's connection still open. */
    async function release0Tab() {
      vi.resetModules()
      g.indexedDB = new IDBFactory()
      const db = await openRelease0({ profile: { id: 'old', name: 'Ana', age: 9, avatar: 'zum', muted: false, createdAt: 1 } })
      setActivePinia(createPinia())
      const { useProfilesStore } = await import('../../stores/profiles')
      return { db, s: useProfilesStore() }
    }

    it('held past the gate: blocked, no memory fallback, no profile made meanwhile; once it closes, the profiles load', async () => {
      const { db, s } = await release0Tab()
      let loaded = false
      const loading = s.load().then(() => { loaded = true })
      const creating = s.create('Leo', 11, 'robi')
      await new Promise((r) => setTimeout(r, 2800))
      expect(s.blocked).toBe(true)
      expect(loaded).toBe(false)
      expect(s.profiles).toEqual([])

      db.close()
      await loading
      await creating
      expect(s.blocked).toBe(false)
      expect(s.storageOk).toBe(true)
      expect(s.profiles.map((p) => p.name)).toEqual(['Ana', 'Leo'])
    })

    it('held briefly: never blocked, and loads as usual', async () => {
      const { db, s } = await release0Tab()
      setTimeout(() => db.close(), 300)
      const seen: boolean[] = []
      const watching = setInterval(() => seen.push(s.blocked), 50)
      await s.load()
      clearInterval(watching)
      expect(seen.every((b) => !b)).toBe(true)
      expect(s.blocked).toBe(false)
      expect(s.profiles.map((p) => p.name)).toEqual(['Ana'])
    })
  })
  describe('discoveries', () => {
    it('first discover is true and survives reload; the second is false', async () => {
      const s = await freshStore(true)
      const a = await s.create('A', 9, 'chispa')
      expect(await s.discover('pop')).toBe(true)
      expect(await s.discover('pop')).toBe(false)
      await s.reload()
      await s.select(a!.id) // the stubbed session storage remembers no active profile
      expect(s.found.has('pop')).toBe(true)
      expect(s.found.size).toBe(1)
    })

    it('two calls in a row give exactly one true', async () => {
      const s = await freshStore()
      await s.create('A', 9, 'chispa')
      const r = await Promise.all([s.discover('band'), s.discover('band')])
      expect(r.filter(Boolean)).toHaveLength(1)
    })

    it('with no active profile found is empty and discover is false', async () => {
      const s = await freshStore()
      expect(s.found.size).toBe(0)
      expect(await s.discover('pop')).toBe(false)
    })

    it('recordProject keeps badges and discover keeps projects', async () => {
      const s = await freshStore()
      await s.create('A', 9, 'chispa')
      await s.discover('pop')
      await s.recordProject('p1', 2, 0)
      expect(s.found.has('pop')).toBe(true)
      await s.discover('meter')
      expect(s.progress!.projects.p1!.stars).toBe(2)
      expect([...s.found].sort()).toEqual(['meter', 'pop'])
    })

    it('progress saved without badges loads as an empty set; unknown ids are ignored', async () => {
      const s = await freshStore()
      await s.create('A', 9, 'chispa')
      expect(s.progress!.badges).toBeUndefined()
      expect(s.found.size).toBe(0)
      s.progress!.badges = { pop: 1, nonsense: 2 }
      expect([...s.found]).toEqual(['pop'])
    })

    it('switching profile switches found', async () => {
      const s = await freshStore()
      const a = await s.create('A', 9, 'chispa')
      await s.discover('pop')
      const b = await s.create('B', 9, 'zum')
      expect(s.found.size).toBe(0)
      await s.select(a!.id)
      expect(s.found.has('pop')).toBe(true)
      await s.select(b!.id)
      expect(s.found.size).toBe(0)
    })

    it('a failing write keeps the find in memory and flags storageOk', async () => {
      const s = await freshStore(true)
      await s.create('A', 9, 'chispa')
      expect(s.storageOk).toBe(true)
      const st = (await s.store()) as unknown as { _db: unknown }
      st._db = { put: () => Promise.reject(new Error('quota')), close() {} }
      expect(await s.discover('magnet')).toBe(true)
      expect(s.found.has('magnet')).toBe(true)
      expect(s.storageOk).toBe(false)
    })
  })
})
