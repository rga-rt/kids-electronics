import { defineStore } from 'pinia'
import { uuid } from '../lib/id'
import { sanitizeName } from '../lib/name'
import { WORLD_1_IDS } from '../content/worlds'
import { DISCOVERY_IDS } from '../content/discoveries'
import type { DiscoveryId } from '../content/discoveries'
import { encodeBackup } from '../lib/backup'
import type { BackupData } from '../lib/backup'
import { openStorage } from '../lib/storage'
import type { AvatarId, Profile, Progress, Storage, World1Choice } from '../lib/storage'

const ACTIVE_KEY = 'chispa-active'
let opening: Promise<Storage> | null = null
let loading: Promise<void> | null = null
/** `select` and `mergeBackup` run one after another in call order, so the last one called leaves the kid in play and no merge overwrites another. */
let turn: Promise<unknown> = Promise.resolve()
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const run = turn.then(fn, fn)
  turn = run.catch(() => {})
  return run
}

function readActive(): string | null {
  try { return sessionStorage.getItem(ACTIVE_KEY) } catch { return null }
}
function writeActive(id: string | null) {
  try { id ? sessionStorage.setItem(ACTIVE_KEY, id) : sessionStorage.removeItem(ACTIVE_KEY) } catch { /* session storage unavailable */ }
}

/** Asks the browser to keep our data; best effort, wanted when the first profile appears. */
async function requestPersistent() {
  // Callers must not await this: in some browsers persist() waits on a permission prompt.
  try { await navigator.storage?.persist?.() } catch { /* best effort */ }
}

export const useProfilesStore = defineStore('profiles', {
  state: () => ({
    profiles: [] as Profile[],
    activeId: null as string | null,
    progress: null as Progress | null,
    storageOk: true,
    loaded: false,
    /** An older Chispa tab holds the database past the open's gate: the app asks the kid to close it, and waits. */
    blocked: false,
  }),
  getters: {
    active: (s) => s.profiles.find((p) => p.id === s.activeId) ?? null,
    /** The kid in play turned the sound off. */
    muted(): boolean {
      return this.active?.muted === true
    },
    /** From 11 on, component cards show the units too. */
    showUnits(): boolean {
      return (this.active?.age ?? 0) >= 11
    },
    /** The discoveries the kid in play has made; saved ids this release does not know are ignored. */
    found(s): ReadonlySet<DiscoveryId> {
      const saved = s.progress?.badges ?? {}
      return new Set(DISCOVERY_IDS.filter((id) => id in saved))
    },
    /** What the kid in play said about World 1, if anything. */
    world1Choice: (s): World1Choice | undefined => s.progress?.world1Choice,
    /** From 11 on, a kid who has not answered and has not touched World 1 is asked whether to skip it. */
    offerSkip(): boolean {
      // While the profile's progress is still loading there is nothing to judge yet.
      if (!this.progress || (this.active?.age ?? 0) < 11 || this.world1Choice) return false
      const done = this.progress.projects
      return ![...WORLD_1_IDS].some((id) => (done[id]?.stars ?? 0) > 0)
    },
    /** The active profile's progress code; '' without a profile or its progress. */
    backupCode(s): () => string {
      return () => {
        const p = s.profiles.find((x) => x.id === s.activeId)
        return p && s.progress ? encodeBackup(p, s.progress) : ''
      }
    },
    /** iPhone/iPad only: the kid has finished something and the code was never saved. */
    needsBackupReminder(s): (ios: boolean) => boolean {
      return (ios) => {
        if (!ios || !s.loaded || !s.activeId || !s.progress || s.progress.backupAt) return false
        return Object.values(s.progress.projects).some((p) => p.stars > 0)
      }
    },
  },
  actions: {
    store(): Promise<Storage> {
      return (opening ??= openStorage(undefined, () => { this.blocked = true }).finally(() => { this.blocked = false }))
    },
    /** Loads once; concurrent and later callers share the same promise. */
    load(): Promise<void> {
      return (loading ??= this.doLoad())
    },
    /** Re-reads everything from storage (used after the storage layer changed underneath). */
    reload(): Promise<void> {
      return (loading = this.doLoad())
    },
    async doLoad() {
      const st = await this.store()
      this.profiles = await st.listProfiles()
      this.storageOk = st.persistent
      const remembered = readActive()
      this.activeId = this.profiles.some((p) => p.id === remembered) ? remembered : null
      this.progress = this.activeId ? await st.getProgress(this.activeId) : null
      this.loaded = true
    },
    async create(name: string, age: number, avatar: AvatarId): Promise<Profile | null> {
      const clean = sanitizeName(name)
      if (!clean) return null
      await this.load()
      const st = await this.store()
      const first = this.profiles.length === 0
      const p: Profile = { id: uuid(), name: clean, age, avatar, muted: false, createdAt: Date.now() }
      await st.saveProfile(p)
      this.profiles.push(p)
      this.storageOk = st.persistent
      if (first) void requestPersistent()
      // Never wrap create in inTurn: it calls select, which takes the same turn (deadlock).
      await this.select(p.id)
      return p
    },
    select(id: string): Promise<void> {
      return inTurn(async () => {
        if (!this.profiles.some((p) => p.id === id)) return
        const st = await this.store()
        this.progress = await st.getProgress(id)
        this.activeId = id
        writeActive(id)
      })
    },
    async remove(id: string) {
      const st = await this.store()
      await st.deleteProfile(id)
      this.profiles = this.profiles.filter((p) => p.id !== id)
      this.storageOk = st.persistent
      if (this.activeId === id) {
        this.activeId = null
        this.progress = null
        writeActive(null)
      }
    },
    /** The record in play, or an empty one for this profile. */
    progressOf(profileId: string): Progress {
      return this.progress ?? { profileId, projects: {} }
    },
    /** Makes `progress` the record in play (synchronously), then saves it; storage keeps its own copy. */
    async persist(progress: Progress) {
      this.progress = progress
      const st = await this.store()
      await st.saveProgress(progress)
      this.storageOk = st.persistent
    },
    async recordProject(projectId: string, stars: 0 | 1 | 2 | 3, hintsUsed: number) {
      if (!this.activeId) return
      const progress = this.progressOf(this.activeId)
      const old = progress.projects[projectId]
      const better = !old || stars > old.stars || (stars === old.stars && hintsUsed < old.hintsUsed)
      if (!better) return
      progress.projects[projectId] = { stars, hintsUsed, completedAt: Date.now() }
      await this.persist(progress)
    },
    /** True only the first time this kid makes the discovery. The record changes before the first await, so a second call in a row sees it. */
    async discover(id: DiscoveryId): Promise<boolean> {
      if (!this.activeId) return false
      const progress = this.progressOf(this.activeId)
      if (progress.badges && id in progress.badges) return false
      progress.badges = { ...progress.badges, [id]: Date.now() }
      await this.persist(progress)
      return true
    },
    /** Remembers the answer; the record changes before the first await. Nothing else is written. */
    async chooseWorld1(choice: World1Choice) {
      if (!this.activeId) return
      const progress = this.progressOf(this.activeId)
      progress.world1Choice = choice
      await this.persist(progress)
    },
    /** Notes the code was saved; the record changes before the first await. */
    async markBackedUp() {
      if (!this.activeId) return
      const progress = this.progressOf(this.activeId)
      progress.backupAt = Date.now()
      await this.persist(progress)
    },
    /**
     * Adds or merges the profile in a code and makes it the active one. Never deletes or lowers anything.
     * Runs in turn with `select`, so two imports of one profile add up and the call made last is the one in play.
     * A restored profile gets no `backupAt` on purpose: the new device is not backed up yet.
     */
    mergeBackup(data: BackupData): Promise<{ created: boolean }> {
      return inTurn(async () => {
        const now = Date.now()
        const st = await this.store()
        const existing = this.profiles.find((p) => p.id === data.id)
        const progress: Progress = !existing
          ? { profileId: data.id, projects: {} }
          : existing.id === this.activeId ? this.progressOf(data.id) : await st.getProgress(data.id)
        for (const [id, n] of Object.entries(data.projects)) {
          const old = progress.projects[id]
          if (!old ? n.stars > 0 : n.stars > old.stars || (n.stars === old.stars && n.hintsUsed < old.hintsUsed)) {
            progress.projects[id] = { stars: n.stars, hintsUsed: n.hintsUsed, completedAt: now }
          }
        }
        const badges = { ...progress.badges }
        for (const [id, at] of Object.entries(data.badges)) {
          if (!(id in badges) || at < badges[id]!) badges[id] = at
        }
        if (Object.keys(badges).length) progress.badges = badges
        if (!progress.world1Choice && data.world1Choice) progress.world1Choice = data.world1Choice
        if (!existing) {
          const p: Profile = { id: data.id, name: data.name, age: data.age, avatar: data.avatar, muted: false, createdAt: now }
          this.profiles.push(p)
          this.activate(progress)
          try { await st.saveProfile(p) } catch { this.storageOk = false }
        } else {
          this.activate(progress)
        }
        await this.persist(progress)
        // After the save, and never awaited: the browser may wait on a prompt, and the progress is already safe.
        if (!existing && this.profiles.length === 1) void requestPersistent()
        return { created: !existing }
      })
    },
    /** Makes the profile of `progress` the one in play, synchronously. */
    activate(progress: Progress) {
      this.activeId = progress.profileId
      this.progress = progress
      writeActive(progress.profileId)
    },
    async setMuted(muted: boolean) {
      const p = this.active
      if (!p) return
      p.muted = muted
      const st = await this.store()
      await st.saveProfile(p)
      this.storageOk = st.persistent
    },
  },
})
