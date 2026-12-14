import { openDB, type IDBPDatabase } from 'idb'
import type { CircuitDoc } from './circuit/doc'

export type AvatarId = 'chispa' | 'lumi' | 'volti' | 'robi' | 'ajo' | 'zum'
export interface Profile { id: string; name: string; age: number; avatar: AvatarId; muted: boolean; createdAt: number }
export interface ProjectProgress { stars: 0 | 1 | 2 | 3; completedAt: number; hintsUsed: number }
export type World1Choice = 'skip' | 'start'

/** `badges` maps a discovery id to when it was found (ms). Progress saved before it existed has none. `world1Choice` is what an 11+ kid said about World 1 on the map (unset until they answer). */
export interface Progress { profileId: string; projects: Record<string, ProjectProgress>; badges?: Record<string, number>; world1Choice?: World1Choice;
  /** When the progress code was last copied or the Save screen opened (ms). */
  backupAt?: number }
export interface SavedCircuit { id: string; profileId: string; name: string; doc: CircuitDoc; schemaVersion: 1; createdAt: number; updatedAt: number }
export interface Storage {
  listProfiles(): Promise<Profile[]>
  saveProfile(p: Profile): Promise<void>
  deleteProfile(id: string): Promise<void>
  getProgress(profileId: string): Promise<Progress>
  saveProgress(p: Progress): Promise<void>
  /** Newest updatedAt first. */
  listCircuits(profileId: string): Promise<SavedCircuit[]>
  saveCircuit(c: SavedCircuit): Promise<void>
  deleteCircuit(id: string): Promise<void>
  persistent: boolean
}

const DB_NAME = 'chispa'
const DB_VERSION = 2
// JSON, not structuredClone: callers may hand in Vue proxies, which structuredClone rejects.
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/**
 * Reads and writes go to an in-memory copy first, so the app is always playable. When an
 * IndexedDB handle is present each write is mirrored to it; if that fails (quota, closed), or
 * the connection has to go, we drop to memory only and set persistent=false.
 */
class MemoryFirstStorage implements Storage {
  persistent: boolean
  private profiles = new Map<string, Profile>()
  private progress = new Map<string, Progress>()
  private circuits = new Map<string, SavedCircuit>()

  constructor(private _db: IDBPDatabase | null) {
    this.persistent = _db !== null
  }

  async load(): Promise<void> {
    if (!this._db) return
    // One transaction, opened before any await: it still completes if detach() closes the handle meanwhile.
    const tx = this._db.transaction(['profiles', 'progress', 'circuits'])
    const [profiles, progress, circuits] = await Promise.all([
      tx.objectStore('profiles').getAll() as Promise<Profile[]>,
      tx.objectStore('progress').getAll() as Promise<Progress[]>,
      tx.objectStore('circuits').getAll() as Promise<SavedCircuit[]>,
      tx.done,
    ])
    for (const p of profiles) this.profiles.set(p.id, p)
    for (const p of progress) this.progress.set(p.profileId, p)
    for (const c of circuits) this.circuits.set(c.id, c)
  }

  /** Closes the handle, so it can never hold up a later upgrade, and carries on in memory. */
  detach(): void {
    this.persistent = false
    this._db?.close()
    this._db = null
  }

  private async mirror(fn: (db: IDBPDatabase) => Promise<unknown>): Promise<void> {
    if (!this._db) return
    try {
      await fn(this._db)
    } catch {
      this.detach()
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
    for (const c of this.circuits.values()) if (c.profileId === id) this.circuits.delete(c.id)
    await this.mirror(async (db) => {
      const tx = db.transaction(['profiles', 'progress', 'circuits'], 'readwrite')
      const circuits = tx.objectStore('circuits')
      await Promise.all([
        tx.objectStore('profiles').delete(id),
        tx.objectStore('progress').delete(id),
        circuits.index('profileId').getAllKeys(id).then((keys) => Promise.all(keys.map((k) => circuits.delete(k)))),
        tx.done,
      ])
    })
  }
  async getProgress(profileId: string) {
    return clone(this.progress.get(profileId) ?? { profileId, projects: {} })
  }
  async saveProgress(p: Progress) {
    this.progress.set(p.profileId, clone(p))
    await this.mirror((db) => db.put('progress', clone(p)))
  }
  async listCircuits(profileId: string) {
    return [...this.circuits.values()].filter((c) => c.profileId === profileId).sort((a, b) => b.updatedAt - a.updatedAt).map(clone)
  }
  async saveCircuit(c: SavedCircuit) {
    this.circuits.set(c.id, clone(c))
    await this.mirror(async (db) => {
      const tx = db.transaction('circuits', 'readwrite')
      const put = tx.store.put(clone(c))
      // Commit at once: Chrome drops an uncommitted write made as the page goes away (the Taller libre saves on pagehide).
      tx.commit?.()
      await Promise.all([put, tx.done])
    })
  }
  async deleteCircuit(id: string) {
    this.circuits.delete(id)
    await this.mirror((db) => db.delete('circuits', id))
  }
}

const OPEN_TIMEOUT_MS = 2500

/** Is an older database still waiting for our upgrade? False when unknown. */
async function upgradePending(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const list = await Promise.race([indexedDB.databases(), new Promise<undefined>((r) => { timer = setTimeout(() => r(undefined), 500) })])
    return list?.some((d) => d.name === DB_NAME && (d.version ?? 0) < DB_VERSION) ?? false
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/**
 * IndexedDB 'chispa' v2 (stores 'profiles', 'progress', 'circuits'); falls back to memory with persistent=false.
 *
 * An open that has not answered by the gate (`timeoutMs`) is one of two things:
 * - blocked: an older tab still holds the database (Release 0 never lets go of it). We keep waiting, however
 *   long, and call `onBlocked` once so the app can ask the kid to close it. Falling back to memory here would
 *   show an empty app, where a kid could make a throwaway profile, and would never recover.
 *   An open queued behind another tab's blocked upgrade gets no `blocked` event of its own: the Release 0
 *   database still at version 1 at the gate tells it apart, and it waits the same way.
 * - hung (no `blocked` event, nothing to upgrade): we fall back to memory, and close the open if it ever finishes.
 */
export async function openStorage(timeoutMs = OPEN_TIMEOUT_MS, onBlocked?: () => void): Promise<Storage> {
  const fallback = () => new MemoryFirstStorage(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  let db: IDBPDatabase | null = null
  try {
    if (typeof indexedDB === 'undefined' || !indexedDB) return fallback()
    let blocked = false
    let lose = () => {}
    const opening = openDB(DB_NAME, DB_VERSION, {
      // Only ever add: Release 0 devices arrive here with a kid's profiles and progress in v1.
      upgrade(d, oldVersion) {
        if (oldVersion < 1) {
          d.createObjectStore('profiles', { keyPath: 'id' })
          d.createObjectStore('progress', { keyPath: 'profileId' })
        }
        if (oldVersion < 2) d.createObjectStore('circuits', { keyPath: 'id' }).createIndex('profileId', 'profileId')
      },
      blocked: () => { blocked = true }, // an older connection has not closed for our upgrade (yet)
      blocking: () => lose(), // a newer version wants to open
      terminated: () => lose(), // the browser closed the connection on us
    })
    const gate = new Promise<'gate'>((resolve) => { timer = setTimeout(() => resolve('gate'), timeoutMs) })
    // Being blocked is not reason enough to give up before the gate: when tabs reload together after an
    // update, the old one is about to close.
    const first = await Promise.race([opening.catch(() => null), gate])
    clearTimeout(timer)
    let opened: IDBPDatabase | null
    if (first !== 'gate') {
      opened = first as unknown as IDBPDatabase | null
    } else if (blocked || (await upgradePending())) {
      onBlocked?.()
      opened = (await opening.catch(() => null)) as unknown as IDBPDatabase | null
    } else {
      // Hung: if the real open finishes later, close it so it cannot block anyone.
      opening.then((late) => late.close(), () => {})
      return fallback()
    }
    if (!opened) return fallback()
    db = opened
    const s = new MemoryFirstStorage(db)
    lose = () => s.detach()
    await s.load()
    return s
  } catch {
    clearTimeout(timer)
    try { db?.close() } catch { /* already closed */ }
    return fallback()
  }
}
