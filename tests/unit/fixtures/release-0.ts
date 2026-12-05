import { openDB, type IDBPDatabase } from 'idb'
import type { Profile, Progress } from '../../../lib/storage'

/**
 * The database exactly as Release 0 created it, with whatever of a kid's data is handed in. The schema is frozen:
 * it must not follow lib/storage.ts. Opens on the current globalThis.indexedDB; the caller closes the connection.
 */
export async function openRelease0(seed: { profile?: Profile; progress?: Progress } = {}): Promise<IDBPDatabase> {
  const db = await openDB('chispa', 1, {
    upgrade(d) {
      d.createObjectStore('profiles', { keyPath: 'id' })
      d.createObjectStore('progress', { keyPath: 'profileId' })
    },
  })
  if (seed.profile) await db.put('profiles', seed.profile)
  if (seed.progress) await db.put('progress', seed.progress)
  return db
}
