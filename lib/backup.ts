// The progress code: a profile's progress as text a parent can keep, type or scan on another device.
// Pure and deterministic (no clock, no randomness). Decoding is total and treats everything as untrusted.
import { ALL_PROJECTS } from '../content/worlds'
import { DISCOVERY_IDS } from '../content/discoveries'
import { AVATAR_IDS } from '../components/avatars/avatars'
import { sanitizeName } from './name'
import type { AvatarId, Profile, Progress, World1Choice } from './storage'

export interface BackupData {
  id: string
  name: string
  age: number
  avatar: AvatarId
  projects: Record<string, { stars: 0 | 1 | 2 | 3; hintsUsed: number }>
  badges: Record<string, number>
  world1Choice?: World1Choice
}

export type BackupFailure = 'empty' | 'version' | 'checksum' | 'format' | 'tooLong'
export type BackupResult = { ok: true; data: BackupData } | { ok: false; reason: BackupFailure }

// FORMAT FREEZE: the prefix, alphabet, CRC, check character, byte layout and hash16 below are what every saved
// code depends on. Never change any of them without moving to CHISPA2 and keeping a CHISPA1 decoder.
// Project and badge ids must never be reused for a different project or badge (see the golden tests).
const PREFIX = 'CHISPA1-'
// No 0/O, 1/I/L: 31 symbols. The number is written in base 31.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const BASE = BigInt(ALPHABET.length)
const GROUP = 5
// A full profile is ~350 characters and the longest valid code stays well under 1000; anything past this is not a code.
const MAX_INPUT = 2000
const MAX_HINTS = 63
const MAX_TIME = 2 ** 48 - 1
const NAME_BYTES = 100
const ID_MAX = 64

const WORLD1: (World1Choice | undefined)[] = [undefined, 'skip', 'start']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/

// --- ids are written as a 16-bit hash, so the order of the content never matters ---

// Frozen (see FORMAT FREEZE): ids are stored as this hash, with the 'p:' / 'b:' prefixes used below.
function hash16(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return ((h >>> 16) ^ h) & 0xffff
}
const table = (prefix: string, ids: readonly string[]) => new Map(ids.map((id) => [hash16(prefix + id), id] as const))
let known: { projects: Map<number, string>; badges: Map<number, string> } | undefined
const knownIds = () => (known ??= { projects: table('p:', ALL_PROJECTS.map((p) => p.id)), badges: table('b:', DISCOVERY_IDS) })

// --- bytes <-> text ---

function crc32(bytes: ArrayLike<number>): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i]!
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return (c ^ 0xffffffff) >>> 0
}

/** Luhn mod 31: catches every single wrong character, and swapped neighbours. */
function checkChar(body: string): string | undefined {
  let sum = 0
  let factor = 2
  for (let i = body.length - 1; i >= 0; i--) {
    const code = ALPHABET.indexOf(body[i]!)
    if (code < 0) return undefined
    const add = factor * code
    sum += Math.floor(add / ALPHABET.length) + (add % ALPHABET.length)
    factor = factor === 2 ? 1 : 2
  }
  return ALPHABET[(ALPHABET.length - (sum % ALPHABET.length)) % ALPHABET.length]
}

/** Payload bytes -> payload + CRC-32 -> base 31 (a leading 1 byte keeps zero bytes) -> check character -> groups. */
function seal(payload: ArrayLike<number>): string {
  const crc = crc32(payload)
  const bytes = [1, ...Array.from(payload), crc >>> 24, (crc >>> 16) & 255, (crc >>> 8) & 255, crc & 255]
  let n = 0n
  for (const b of bytes) n = (n << 8n) | BigInt(b)
  let body = ''
  while (n > 0n) {
    body = ALPHABET[Number(n % BASE)] + body
    n /= BASE
  }
  body += checkChar(body)
  return PREFIX + (body.match(/.{1,5}/g) ?? []).join('-')
}

/** The payload inside a code body, or 'checksum' / 'format' when it cannot be trusted. */
function unseal(body: string): Uint8Array | BackupFailure {
  if (body.length < 3) return 'format'
  for (const ch of body) if (!ALPHABET.includes(ch)) return 'format'
  if (checkChar(body.slice(0, -1)) !== body.slice(-1)) return 'checksum'
  let n = 0n
  for (const ch of body.slice(0, -1)) n = n * BASE + BigInt(ALPHABET.indexOf(ch))
  const bytes: number[] = []
  while (n > 0n) {
    bytes.push(Number(n & 255n))
    n >>= 8n
  }
  bytes.reverse()
  if (bytes.length < 6 || bytes[0] !== 1) return 'checksum'
  const payload = Uint8Array.from(bytes.slice(1, -4))
  const crc = bytes.slice(-4).reduce((a, b) => a * 256 + b, 0)
  return crc32(payload) === crc ? payload : 'checksum'
}

/** Text a person typed or pasted (a full link or a code, any case, any spaces or dashes) -> the canonical code. */
export function codeFromLink(text: string): string {
  if (typeof text !== 'string') return ''
  const tail = text.slice(text.lastIndexOf('#') + 1)
  const compact = tail.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const head = /^CHISPA\d/.exec(compact)
  if (!head) return compact
  return `${compact.slice(0, 7)}-${(compact.slice(7).match(/.{1,5}/g) ?? []).join('-')}`.replace(/-$/, '')
}

export const backupLink = (code: string, origin: string): string => `${origin}/restaurar#${code}`

// --- the payload ---

const utf8 = new TextEncoder()
const hex = (b: number) => b.toString(16).padStart(2, '0')
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)

function encodeName(raw: string): number[] {
  for (let max = 20; max > 0; max--) {
    const bytes = utf8.encode(sanitizeName(String(raw ?? ''), max))
    if (bytes.length <= NAME_BYTES) return [bytes.length, ...bytes]
  }
  return [0]
}

function pushTime(out: number[], t: number): void {
  let v = Math.floor(Number.isFinite(t) ? Math.min(Math.max(t, 0), MAX_TIME) : 0)
  const six: number[] = []
  for (let i = 0; i < 6; i++) {
    six.unshift(v % 256)
    v = Math.floor(v / 256)
  }
  out.push(...six)
}

/** `muted`, completion times and saved circuits stay on the device. */
export function encodeBackup(profile: Profile, progress: Progress): string {
  const out: number[] = []
  const uuid = UUID.test(profile.id)
  const choice = Math.max(0, WORLD1.indexOf(progress.world1Choice))
  out.push((uuid ? 1 : 0) | (choice << 1))
  out.push(Math.min(Math.max(Math.round(Number(profile.age)) || 8, 8), 14))
  out.push(Math.max(0, AVATAR_IDS.indexOf(profile.avatar)))
  if (uuid) {
    for (const part of profile.id.replace(/-/g, '').match(/../g)!) out.push(parseInt(part, 16))
  } else {
    const id = (String(profile.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, ID_MAX) || 'x')
    out.push(id.length, ...utf8.encode(id))
  }
  out.push(...encodeName(profile.name))

  const projects = ALL_PROJECTS.filter((p) => own(progress.projects, p.id))
  out.push(projects.length)
  for (const p of projects) {
    const e = progress.projects[p.id]!
    const stars = Math.min(Math.max(Math.floor(Number(e.stars)) || 0, 0), 3)
    const hints = Math.min(Math.max(Math.floor(Number(e.hintsUsed)) || 0, 0), MAX_HINTS)
    const h = hash16('p:' + p.id)
    out.push(h >>> 8, h & 255, (stars << 6) | hints)
  }

  const badges = DISCOVERY_IDS.filter((id) => progress.badges && own(progress.badges, id))
  out.push(badges.length)
  for (const id of badges) {
    const h = hash16('b:' + id)
    out.push(h >>> 8, h & 255)
    pushTime(out, progress.badges![id]!)
  }
  return seal(out)
}

class Reader {
  pos = 0
  constructor(private b: Uint8Array) {}
  byte(): number {
    if (this.pos >= this.b.length) throw new Error('short')
    return this.b[this.pos++]!
  }
  take(n: number): Uint8Array {
    if (this.pos + n > this.b.length) throw new Error('short')
    const s = this.b.subarray(this.pos, this.pos + n)
    this.pos += n
    return s
  }
}

function parse(payload: Uint8Array): BackupData | undefined {
  const r = new Reader(payload)
  const flags = r.byte()
  const age = Math.min(Math.max(r.byte(), 8), 14)
  const avatar = AVATAR_IDS[r.byte()] ?? AVATAR_IDS[0]!
  let id: string
  if (flags & 1) {
    const h = Array.from(r.take(16), hex).join('')
    id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  } else {
    id = new TextDecoder().decode(r.take(r.byte()))
    if (!SAFE_ID.test(id)) return undefined
  }
  const name = sanitizeName(new TextDecoder().decode(r.take(r.byte())))
  if (!name) return undefined

  const ids = knownIds()
  const projects: BackupData['projects'] = {}
  for (let i = 0, n = r.byte(); i < n; i++) {
    const h = (r.byte() << 8) | r.byte()
    const v = r.byte()
    const pid = ids.projects.get(h)
    if (pid) projects[pid] = { stars: (v >>> 6) as 0 | 1 | 2 | 3, hintsUsed: v & 63 }
  }
  const badges: BackupData['badges'] = {}
  for (let i = 0, n = r.byte(); i < n; i++) {
    const h = (r.byte() << 8) | r.byte()
    const t = Array.from(r.take(6)).reduce((a, b) => a * 256 + b, 0)
    const bid = ids.badges.get(h)
    if (bid && Number.isFinite(t) && t >= 0) badges[bid] = t
  }
  const data: BackupData = { id, name, age, avatar, projects, badges }
  const choice = WORLD1[(flags >>> 1) & 3]
  if (choice) data.world1Choice = choice
  return data
}

/** Never throws, whatever it is given. */
export function decodeBackup(text: string): BackupResult {
  try {
    if (text === null || text === undefined) return { ok: false, reason: 'empty' }
    if (typeof text !== 'string') return { ok: false, reason: 'format' }
    if (text.length > MAX_INPUT) return { ok: false, reason: 'tooLong' }
    const code = codeFromLink(text)
    if (!code) return { ok: false, reason: 'empty' }
    if (!code.startsWith('CHISPA1')) return { ok: false, reason: /^CHISPA\d/.test(code) ? 'version' : 'format' }
    const payload = unseal(code.slice(7).replace(/-/g, ''))
    if (typeof payload === 'string') return { ok: false, reason: payload }
    const data = parse(payload)
    return data ? { ok: true, data } : { ok: false, reason: 'format' }
  } catch {
    return { ok: false, reason: 'format' }
  }
}

/** For tests: wraps hand-built payload bytes in a valid code, so hostile payloads can be tried. */
export const sealPayload = (payload: ArrayLike<number>): string => seal(payload)
