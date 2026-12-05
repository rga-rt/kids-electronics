// Taller libre: the kid's saved circuits and the autosave of the one on the bench.
//
// Autosave binds each edit, as it happens, to the circuit it was made in: the pending save holds that
// circuit's id and a copy of the doc at that moment, never "whatever is open now". So opening another
// circuit, starting a new one or leaving the page (all of which flush first) can never write one circuit's
// edit into another. A circuit or profile that is removed drops its pending save, so nothing is written back.
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { AUTO_NAME } from '../content/sandbox'
import { uuid } from '../lib/id'
import { fitName, sanitizeName } from '../lib/name'
import type { CircuitDoc } from '../lib/circuit/doc'
import type { SavedCircuit, Storage } from '../lib/storage'
import type { Locale } from '../lib/locale'
import { useProfilesStore } from './profiles'
import { useWorkbenchStore } from './workbench'

export const AUTOSAVE_MS = 1000
export const CIRCUIT_NAME_MAX = 30

const fill = (template: string, n: number) => template.replace('{n}', String(n))
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** "Mi circuito {n}" and "My circuit {n}" → patterns that read n back, whatever language named it. */
const AUTO_NAMES = Object.values(AUTO_NAME).map((x) => new RegExp(`^${escape(x).replace(escape('{n}'), '(\\d+)')}$`))
function autoNumber(name: string): number {
  for (const re of AUTO_NAMES) {
    const m = re.exec(name)
    if (m) return Number(m[1])
  }
  return 0
}

/** A plain copy that is safe to store: no Vue proxies, and buttons released (a press is never saved). */
function cleanDoc(d: CircuitDoc): CircuitDoc {
  const doc = JSON.parse(JSON.stringify(d)) as CircuitDoc
  for (const p of doc.parts) if (p.kind === 'button' && p.params.closed) p.params.closed = false
  return doc
}
const sameDoc = (a: CircuitDoc, b: CircuitDoc) => JSON.stringify(a) === JSON.stringify(b)

interface PendingSave { circuitId: string; profileId: string; doc: CircuitDoc }

export const useSandboxStore = defineStore('sandbox', () => {
  const currentId = ref<string | null>(null)
  /** The profile's circuits, newest change first. */
  const circuits = ref<SavedCircuit[]>([])
  /** When the last autosave landed (drives the "Guardado" note). */
  const savedAt = ref<number | null>(null)
  const profileId = ref<string | null>(null)
  /** Language of new automatic names; the page keeps it in step with the UI. */
  const locale = ref<Locale>('es')

  const profiles = useProfilesStore()
  const bench = useWorkbenchStore()
  let storage: Storage | null = null
  let pending: PendingSave | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  // The page that owns the bench (/taller) holds a token, with a test of whether it still owns it right now
  // (the page says: while the confirmed route is /taller). Without ownership nothing is recorded as an edit
  // and no action loads a circuit onto the bench: the next page's bench is never this circuit's.
  let owner = 0
  let tokens = 0
  let ownsNow: () => boolean = () => true
  const owned = () => owner !== 0 && ownsNow()
  // The circuit whose doc is on the bench right now, or null. Edits are only ever recorded against it: set
  // only by a load this store made while owning the bench, and cleared whenever that may no longer hold (the
  // bench changed while not owned, a new owner, a release, a skipped load).
  let onBench: string | null = null

  /** The Taller libre takes the bench; pass the token back to release(). */
  function attach(stillOwns: () => boolean = () => true): number {
    owner = ++tokens
    ownsNow = stillOwns
    onBench = null
    return owner
  }
  function release(token: number) {
    if (owner === token) {
      owner = 0
      onBench = null
    }
  }

  function cancelTimer() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  async function st(): Promise<Storage> {
    return (storage ??= await profiles.store())
  }
  function syncStorageOk(s: Storage) {
    profiles.storageOk = s.persistent
  }
  /** Puts a record first in the list (replacing its old copy). */
  function putFirst(c: SavedCircuit) {
    circuits.value = [c, ...circuits.value.filter((x) => x.id !== c.id)]
  }
  const find = (id: string) => circuits.value.find((c) => c.id === id)

  // A profile removed elsewhere (the picker) takes its pending save with it.
  profiles.$onAction(({ name, args }) => {
    if (name !== 'remove') return
    const id = args[0] as string
    if (pending?.profileId === id) {
      pending = null
      cancelTimer()
    }
    if (profileId.value === id) {
      profileId.value = null
      currentId.value = null
      circuits.value = []
    }
  })

  /** Records an edit of the open circuit; it is saved AUTOSAVE_MS after the last one. */
  function edit(doc: CircuitDoc) {
    if (!owned()) {
      onBench = null // someone else changed the bench: it no longer holds our circuit
      return
    }
    if (!onBench || onBench !== currentId.value || !profileId.value) return
    // Still holding another circuit's edit (the bench switched while a save was on its way): write that one now.
    if (pending && pending.circuitId !== currentId.value && storage) {
      const old = pending
      pending = null
      void write(storage, old)
    }
    pending = { circuitId: currentId.value, profileId: profileId.value, doc: cleanDoc(doc) }
    cancelTimer()
    timer = setTimeout(() => { timer = null; void flush() }, AUTOSAVE_MS)
  }

  /** Watches the bench and records every change as it happens (sync), so it is bound to the circuit it was made in. */
  function track(): () => void {
    return watch(() => bench.doc, (d) => edit(d), { deep: true, flush: 'sync' })
  }

  async function write(s: Storage, p: PendingSave): Promise<void> {
    const c = find(p.circuitId)
    if (!c || p.profileId !== profileId.value || !profiles.profiles.some((x) => x.id === p.profileId)) return
    if (sameDoc(c.doc, p.doc)) return // opening a circuit (or undoing back to it) is not a change
    const rec: SavedCircuit = { ...c, doc: p.doc, updatedAt: Date.now() }
    putFirst(rec)
    savedAt.value = rec.updatedAt
    await s.saveCircuit(rec)
    syncStorageOk(s)
  }

  /** Saves any pending edit now. */
  async function flush(): Promise<void> {
    cancelTimer()
    if (!pending) return
    const s = await st()
    // Each save is taken and checked in the same tick it is written: a removal can't slip in between.
    while (pending) {
      const p: PendingSave = pending
      pending = null
      await write(s, p)
    }
  }

  async function load(id: string): Promise<void> {
    await flush()
    const s = await st()
    profileId.value = id
    currentId.value = null
    circuits.value = await s.listCircuits(id)
  }

  function show(c: SavedCircuit) {
    if (!owned()) {
      // Not ours to load: nothing may name this circuit as the one on the bench.
      onBench = null
      currentId.value = null
      return
    }
    currentId.value = c.id
    onBench = c.id
    bench.loadDoc(c.doc) // fresh history, and no popped parts: health is not saved
  }

  async function open(id: string): Promise<void> {
    await flush()
    const c = find(id)
    if (c) show(c)
  }

  function nextAutoName(): string {
    const n = 1 + Math.max(0, ...circuits.value.map((c) => autoNumber(c.name)))
    return fill(AUTO_NAME[locale.value], n)
  }

  async function create(name: string, doc: CircuitDoc): Promise<SavedCircuit> {
    await flush()
    // Coming from a project, the sandbox may not be loaded yet (or still hold another kid's list).
    if (profiles.activeId && profileId.value !== profiles.activeId) await load(profiles.activeId)
    const owner = profileId.value
    if (!owner) throw new Error('no profile for the sandbox')
    const s = await st()
    const now = Date.now()
    const rec: SavedCircuit = { id: uuid(), profileId: owner, name, doc: cleanDoc(doc), schemaVersion: 1, createdAt: now, updatedAt: now }
    putFirst(rec)
    await s.saveCircuit(rec)
    syncStorageOk(s)
    return rec
  }

  /** A fresh, empty circuit with an automatic name, opened on the bench. */
  async function newCircuit(): Promise<string> {
    const rec = await create(nextAutoName(), { parts: [], wires: [] })
    show(rec)
    return rec.id
  }

  /** Copies a circuit (a finished project's) into a new saved circuit. Not opened: /taller?c=<id> does that. */
  async function importDoc(doc: CircuitDoc, name: string): Promise<string> {
    const rec = await create(fitName(name, CIRCUIT_NAME_MAX) || nextAutoName(), doc)
    return rec.id
  }

  /** Same rules as kids' names, up to 30 characters; a blank name keeps the old one. */
  async function rename(id: string, raw: string): Promise<void> {
    const name = sanitizeName(raw, CIRCUIT_NAME_MAX)
    const c = find(id)
    if (!name || !c || name === c.name) return
    await flush() // the record written below carries the latest doc
    const latest = find(id)
    if (!latest) return
    const rec: SavedCircuit = { ...latest, name }
    circuits.value = circuits.value.map((x) => (x.id === id ? rec : x))
    const s = await st()
    await s.saveCircuit(rec)
    syncStorageOk(s)
  }

  async function remove(id: string): Promise<void> {
    if (pending?.circuitId === id) {
      pending = null
      cancelTimer()
    }
    if (!find(id)) return
    circuits.value = circuits.value.filter((c) => c.id !== id)
    const s = await st()
    await s.deleteCircuit(id)
    syncStorageOk(s)
    // The bench never keeps showing a circuit that no longer exists.
    if (currentId.value === id) {
      currentId.value = null
      const next = circuits.value[0]
      if (next) await open(next.id)
      else await newCircuit()
    }
  }

  return { currentId, circuits, savedAt, profileId, locale, attach, release, load, newCircuit, open, importDoc, rename, remove, flush, edit, track }
})
