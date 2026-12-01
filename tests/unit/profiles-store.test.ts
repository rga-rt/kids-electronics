import { describe, it, expect, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { setActivePinia, createPinia } from 'pinia'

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
})
