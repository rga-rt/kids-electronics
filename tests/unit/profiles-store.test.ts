import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const g = globalThis as { indexedDB?: unknown; navigator?: unknown }

async function freshStore() {
  vi.resetModules()
  g.indexedDB = undefined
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

  it('setMuted persists on the profile; remove deletes profile and progress', async () => {
    const s = await freshStore()
    const p = (await s.create('A', 9, 'chispa'))!
    await s.setMuted(true)
    expect(s.profiles[0]!.muted).toBe(true)
    await s.recordProject('p1', 1, 0)
    await s.remove(p.id)
    expect(s.profiles).toHaveLength(0)
    expect(s.activeId).toBeNull()
    expect(s.progress).toBeNull()
  })
})
