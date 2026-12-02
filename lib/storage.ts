import { openDB, type IDBPDatabase } from 'idb'

export type AvatarId = 'chispa' | 'lumi' | 'volti' | 'robi' | 'ajo' | 'zum'
export interface Profile { id: string; name: string; age: number; avatar: AvatarId; muted: boolean; createdAt: number }
export interface ProjectProgress { stars: 0 | 1 | 2 | 3; completedAt: number; hintsUsed: number }
export interface Progress { profileId: string; projects: Record<string, ProjectProgress> }
export interface Storage {
  listProfiles(): Promise<Profile[]>
  saveProfile(p: Profile): Promise<void>
  deleteProfile(id: string): Promise<void>
  getProgress(profileId: string): Promise<Progress>
  saveProgress(p: Progress): Promise<void>
  persistent: boolean
}

const DB_NAME = 'chispa'
// JSON, not structuredClone: callers may hand in Vue proxies, which structuredClone rejects.
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/**
 * Reads and writes go to an in-memory copy first, so the app is always playable. When an
 * IndexedDB handle is present each write is mirrored to it; if that fails (quota, blocked,
 * closed) we drop to memory only and set persistent=false.
 */
class MemoryFirstStorage implements Storage {
  persistent: boolean
  private profiles = new Map<string, Profile>()
  private progress = new Map<string, Progress>()

  constructor(private _db: IDBPDatabase | null) {
    this.persistent = _db !== null
  }

  async load(): Promise<void> {
    if (!this._db) return
    const db = this._db
    for (const p of (await db.getAll('profiles')) as Profile[]) this.profiles.set(p.id, p)
    for (const p of (await db.getAll('progress')) as Progress[]) this.progress.set(p.profileId, p)
  }

  private async mirror(fn: (db: IDBPDatabase) => Promise<unknown>): Promise<void> {
    if (!this._db) return
    try {
      await fn(this._db)
    } catch {
      this.persistent = false
      this._db = null
    }
  }

  async listProfiles() {
    return [...this.profiles.values()].sort((a, b) => a.createdAt - b.createdAt).map(clone)
  }
  async saveProfile(p: Profile) {
    this.profiles.set(p.id, clone(p))
    await this.mirror((db) => db.put('profiles', clone(p)))
  }
  async deleteProfile(id: string) {
    this.profiles.delete(id)
    this.progress.delete(id)
    await this.mirror(async (db) => {
      const tx = db.transaction(['profiles', 'progress'], 'readwrite')
      await Promise.all([tx.objectStore('profiles').delete(id), tx.objectStore('progress').delete(id), tx.done])
    })
  }
  async getProgress(profileId: string) {
    return clone(this.progress.get(profileId) ?? { profileId, projects: {} })
  }
  async saveProgress(p: Progress) {
    this.progress.set(p.profileId, clone(p))
    await this.mirror((db) => db.put('progress', clone(p)))
  }
}

const OPEN_TIMEOUT_MS = 2500

/** IndexedDB 'chispa' v1 (stores 'profiles', 'progress'); falls back to memory with persistent=false. */
export async function openStorage(timeoutMs = OPEN_TIMEOUT_MS): Promise<Storage> {
  const fallback = () => new MemoryFirstStorage(null)
  try {
    if (typeof indexedDB === 'undefined' || !indexedDB) return fallback()
    let giveUp: (v: null) => void = () => {}
    const gate = new Promise<null>((resolve) => {
      giveUp = resolve
      setTimeout(() => resolve(null), timeoutMs)
    })
    const opening = openDB(DB_NAME, 1, {
      upgrade(d) {
        d.createObjectStore('profiles', { keyPath: 'id' })
        d.createObjectStore('progress', { keyPath: 'profileId' })
      },
      blocked: () => giveUp(null),
    })
    // A hung or blocked open never settles on its own, so race it against the gate.
    const db = await Promise.race([opening.catch(() => null), gate])
    if (!db) {
      // If the real open finishes later, close it so it cannot block anyone.
      opening.then((late) => late.close(), () => {})
      return fallback()
    }
    const s = new MemoryFirstStorage(db as unknown as IDBPDatabase)
    await s.load()
    return s
  } catch {
    return fallback()
  }
}
