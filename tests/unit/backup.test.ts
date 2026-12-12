import { describe, it, expect } from 'vitest'
import { backupLink, codeFromLink, decodeBackup, encodeBackup, sealPayload } from '../../lib/backup'
import { ALL_PROJECTS } from '../../content/worlds'
import { DISCOVERY_IDS } from '../../content/discoveries'
import type { Profile, Progress } from '../../lib/storage'

const ID = '3f2b8c1e-7a4d-4e5f-9b6a-0c1d2e3f4a5b'
const profile: Profile = { id: ID, name: 'Sofi', age: 10, avatar: 'lumi', muted: true, createdAt: 99 }
const full = (): Progress => ({
  profileId: ID,
  projects: Object.fromEntries(ALL_PROJECTS.map((p, i) => [p.id, { stars: (i % 4) as 0 | 1 | 2 | 3, completedAt: 5, hintsUsed: i % 5 }])),
  badges: Object.fromEntries(DISCOVERY_IDS.map((id, i) => [id, 1_790_000_000_000 + i * 12345])),
  world1Choice: 'skip',
})
const expected = (p: Progress) => ({
  projects: Object.fromEntries(Object.entries(p.projects).map(([k, v]) => [k, { stars: v.stars, hintsUsed: v.hintsUsed }])),
  badges: p.badges ?? {},
})
const ALPHA = /^CHISPA1-([2-9A-HJKMNP-Z]{1,5}-)*[2-9A-HJKMNP-Z]{1,5}$/
const bytes = (s: string) => Array.from(new TextEncoder().encode(s))
const ok = (text: string) => {
  const r = decodeBackup(text)
  if (!r.ok) throw new Error(`decode failed: ${r.reason}`)
  return r.data
}
const reason = (text: unknown) => {
  const r = decodeBackup(text as string)
  return r.ok ? 'ok' : r.reason
}
/** A hand-made payload: flags, age, avatar, id string, name, then projects and badges as [hash hi, lo, value]. */
const hostile = (o: { age?: number; avatar?: number; id?: string; name?: string; projects?: number[][]; badges?: number[][] }) => {
  const id = bytes(o.id ?? 'kid1')
  const name = bytes(o.name ?? 'Kid')
  return sealPayload([0, o.age ?? 10, o.avatar ?? 0, id.length, ...id, name.length, ...name,
    (o.projects ?? []).length, ...(o.projects ?? []).flat(), (o.badges ?? []).length, ...(o.badges ?? []).flat()])
}

describe('backup codec', () => {
  it('round-trips a full profile and leaves local-only fields out', () => {
    const p = full()
    const code = encodeBackup(profile, p)
    expect(ok(code)).toEqual({ id: ID, name: 'Sofi', age: 10, avatar: 'lumi', world1Choice: 'skip', ...expected(p) })
    expect(ok(code)).not.toHaveProperty('muted')
  })

  it('is short, deterministic and only uses the safe alphabet', () => {
    const code = encodeBackup(profile, full())
    expect(code.length).toBeLessThan(500)
    expect(code).toMatch(ALPHA)
    expect(code).toBe(encodeBackup(profile, full()))
    expect(code.slice(8).replace(/-/g, '')).not.toMatch(/[01OIL]/)
    for (const g of code.slice(8).split('-').slice(0, -1)) expect(g).toHaveLength(5)
  })

  it('round-trips a minimal profile and old progress without badges or choice', () => {
    const d = ok(encodeBackup({ ...profile, id: 'p1', age: 8, avatar: 'zum' }, { profileId: 'p1', projects: {} }))
    expect(d).toEqual({ id: 'p1', name: 'Sofi', age: 8, avatar: 'zum', projects: {}, badges: {} })
    expect(d).not.toHaveProperty('world1Choice')
  })

  it('keeps emoji names and a start choice', () => {
    const d = ok(encodeBackup({ ...profile, name: '👩‍🚀 Ana' }, { profileId: ID, projects: {}, world1Choice: 'start' }))
    expect(d.name).toBe('👩‍🚀 Ana')
    expect(d.world1Choice).toBe('start')
  })

  it('drops unknown project and badge ids when encoding', () => {
    const p: Progress = { profileId: ID, projects: { 'w9-x': { stars: 3, completedAt: 1, hintsUsed: 0 }, '__proto__': { stars: 3, completedAt: 1, hintsUsed: 0 } }, badges: { nope: 5 } }
    const d = ok(encodeBackup(profile, p))
    expect(d.projects).toEqual({})
    expect(d.badges).toEqual({})
  })

  it('has no clashing id hashes (every known id survives)', () => {
    const d = ok(encodeBackup(profile, full()))
    expect(Object.keys(d.projects)).toHaveLength(ALL_PROJECTS.length)
    expect(Object.keys(d.badges)).toHaveLength(DISCOVERY_IDS.length)
  })

  it('accepts lower case, spaces, newlines and missing dashes', () => {
    const code = encodeBackup(profile, full())
    const want = ok(code)
    expect(ok(code.toLowerCase())).toEqual(want)
    expect(ok(code.replace(/-/g, ''))).toEqual(want)
    expect(ok(`  ${code.replace(/-/g, ' \n ')}  `)).toEqual(want)
    expect(ok(code.replace(/-/g, '- '))).toEqual(want)
  })

  it('catches every single changed character', () => {
    const code = encodeBackup(profile, full())
    const symbols = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
    for (let i = 8; i < code.length; i++) {
      if (code[i] === '-') continue
      for (const s of symbols) {
        if (s === code[i]) continue
        expect(reason(code.slice(0, i) + s + code.slice(i + 1))).toBe('checksum')
      }
    }
  })

  it('reports truncation as format or checksum', () => {
    const code = encodeBackup(profile, full())
    for (const n of [9, 20, 100, code.length - 1]) expect(['format', 'checksum']).toContain(reason(code.slice(0, n)))
  })

  it('names the kind of failure', () => {
    expect(reason('')).toBe('empty')
    expect(reason('  \n ')).toBe('empty')
    expect(reason(null)).toBe('empty')
    expect(reason(undefined)).toBe('empty')
    expect(reason('CHISPA2-ABCDE-FGHJK')).toBe('version')
    expect(reason('hola')).toBe('version')
    expect(reason(`https://x.org/restaurar#CHISPA9-${'A'.repeat(30)}`)).toBe('version')
    expect(reason('CHISPA1-00000-OOOOO')).toBe('format')
    expect(reason('x'.repeat(100_000))).toBe('tooLong')
  })

  it('never throws on odd input', () => {
    for (const v of [42, {}, [], true, Symbol('x'), () => 1, 'CHISPA1-', 'CHISPA1', '#', 'CHISPA1-2', '💥'.repeat(500), 'CHISPA1-' + '9'.repeat(1900)]) {
      expect(() => decodeBackup(v as string)).not.toThrow()
      expect(reason(v)).not.toBe('ok')
    }
  })

  it('cleans a hostile payload that has a valid checksum', () => {
    const proto = 0x1234
    const d = ok(hostile({ age: 3, avatar: 77, name: '  Ana\u0000\u0007 ​  Pérez  ', projects: [[proto >> 8, proto & 255, 0xff]] }))
    expect(d.age).toBe(8)
    expect(ok(hostile({ age: 99 })).age).toBe(14)
    expect(d.avatar).toBe('chispa')
    expect(d.name).toBe('Ana Pérez')
    expect(d.projects).toEqual({})
    expect(Object.keys(Object.prototype)).toEqual([])
    expect(({} as Record<string, unknown>).stars).toBeUndefined()
  })

  it('rejects hostile ids and blank names', () => {
    expect(reason(hostile({ id: '../etc' }))).toBe('format')
    expect(reason(hostile({ id: '' }))).toBe('format')
    expect(reason(hostile({ name: '\u0000\u0001  ' }))).toBe('format')
    expect(reason(sealPayload([0, 10, 0]))).toBe('format')
  })

  it('cuts a very long name to 20 characters', () => {
    expect(ok(hostile({ name: 'x'.repeat(90) })).name).toBe('x'.repeat(20))
  })

  it('reads a project hashed from the real id with stars and hints', () => {
    const code = encodeBackup(profile, { profileId: ID, projects: { [ALL_PROJECTS[0]!.id]: { stars: 7 as 3, completedAt: 1, hintsUsed: -4 } } })
    expect(ok(code).projects[ALL_PROJECTS[0]!.id]).toEqual({ stars: 3, hintsUsed: 0 })
    const big = encodeBackup(profile, { profileId: ID, projects: { [ALL_PROJECTS[0]!.id]: { stars: 1, completedAt: 1, hintsUsed: 9999 } }, badges: { [DISCOVERY_IDS[0]]: NaN } })
    expect(ok(big).projects[ALL_PROJECTS[0]!.id]).toEqual({ stars: 1, hintsUsed: 63 })
    expect(ok(big).badges[DISCOVERY_IDS[0]]).toBe(0)
  })

  it('builds and reads links', () => {
    const code = encodeBackup(profile, full())
    const link = backupLink(code, 'https://chispa.example')
    expect(link).toBe(`https://chispa.example/restaurar#${code}`)
    expect(codeFromLink(link)).toBe(code)
    expect(codeFromLink(code)).toBe(code)
    expect(codeFromLink(` ${code.toLowerCase().replace(/-/g, ' ')} `)).toBe(code)
    expect(codeFromLink(null as unknown as string)).toBe('')
    expect(ok(link)).toEqual(ok(code))
  })
})
