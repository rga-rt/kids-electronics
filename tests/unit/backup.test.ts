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
    expect(reason('hola')).toBe('format')
    expect(reason('C')).toBe('format')
    expect(reason('https://x.org/restaurar')).toBe('format')
    expect(reason('CHISPA2-')).toBe('version')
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

  describe('pinned format (codes users already saved must keep restoring)', () => {
    const GOLDEN_FULL = 'CHISPA1-BQFVB-JHP8F-6YRGA-TVVUQ-X29F2-5VFPW-AK6WJ-25AKU-9DTQW-DMQ6T-DECWR-M3KSR-ET9QM-SR7XV-GDX4B-HFU53-4TJDC-FV6RB-PJUK2'
    const GOLDEN_MIN = 'CHISPA1-KQJWC-TKGT4-7VB5G-W2CNP-T9N47-CM'
    const fullData = {
      id: ID, name: 'Sofi', age: 10, avatar: 'lumi', world1Choice: 'skip',
      projects: { 'w1-p1': { stars: 3, hintsUsed: 0 }, 'w1-p2': { stars: 2, hintsUsed: 4 }, 'w2-p1': { stars: 1, hintsUsed: 63 }, 'w3-p6': { stars: 0, hintsUsed: 1 } },
      badges: { pop: 1790000000000, meter: 1700000123456 },
    }
    const fullIn: Progress = {
      profileId: ID, world1Choice: 'skip',
      projects: Object.fromEntries(Object.entries(fullData.projects).map(([k, v]) => [k, { ...v, completedAt: 1 }])) as Progress['projects'],
      badges: fullData.badges,
    }
    const minData = { id: 'p1', name: 'Ana', age: 8, avatar: 'zum', projects: {}, badges: {} }

    it('decodes the golden codes to exact data', () => {
      expect(ok(GOLDEN_FULL)).toEqual(fullData)
      expect(ok(GOLDEN_MIN)).toEqual(minData)
    })

    it('an old code that does not know clock still decodes to the same earned set, and clock round-trips beside the old ids', () => {
      expect(Object.keys(ok(GOLDEN_FULL).badges).sort()).toEqual(['meter', 'pop'])
      const old = DISCOVERY_IDS.slice(0, DISCOVERY_IDS.indexOf('clock'))
      expect(old).toHaveLength(12)
      const badges = Object.fromEntries(DISCOVERY_IDS.map((id, i) => [id, 5 + i]))
      expect(ok(encodeBackup(profile, { profileId: ID, projects: {}, badges })).badges).toEqual(badges)
      const withClock = ok(encodeBackup(profile, { ...fullIn, badges: { ...fullIn.badges, clock: 9 } }))
      expect(withClock.badges).toEqual({ ...fullData.badges, clock: 9 })
      expect(withClock.projects).toEqual(fullData.projects)
    })

    // Made before 2c (13 discoveries, the last one `clock`) with all 13 earned and w4-p5 at 3 stars.
    const GOLDEN_13 = 'CHISPA1-AE8CS-6KB26-C6N9M-TXKCK-H5VQA-T3FYY-C8E6D-4HPG4-6RFB9-U2E4F-6CMSP-7ER83-MFC8H-2CHSW-PPYQ3-DVZWS-6XR7D-7GFK4-MTUD7-3KX6X-G879C-V5JJE-ZAK8V-N4NMB-HVZ8A-ZV3W6-XSBG8-BF8AR-Q4GKD-PSST2-ZAVJE-KNQMA-Y5USU-WZD6M-CKAGY-TMDRW-MMHRE-8VSVF-F33FR-4HX76'
    it('a code with all 13 discoveries from before 2c decodes with count unearned, and all 14 round-trip', () => {
      const old = DISCOVERY_IDS.filter((id) => id !== 'count')
      expect(old).toHaveLength(13)
      const data = ok(GOLDEN_13)
      expect(data.badges).toEqual(Object.fromEntries(old.map((id, i) => [id, 1_790_000_000_000 + i * 1000])))
      expect('count' in data.badges).toBe(false)
      expect(data.projects).toEqual({ 'w4-p5': { stars: 3, hintsUsed: 0 } })
      const all = Object.fromEntries(DISCOVERY_IDS.map((id, i) => [id, 7 + i]))
      expect(Object.keys(all)).toHaveLength(14)
      const back = ok(encodeBackup(profile, { profileId: ID, projects: { 'w4-p6': { stars: 2, completedAt: 1, hintsUsed: 1 }, 'w4-p7': { stars: 3, completedAt: 1, hintsUsed: 0 } }, badges: all }))
      expect(back.badges).toEqual(all)
      expect(back.projects).toEqual({ 'w4-p6': { stars: 2, hintsUsed: 1 }, 'w4-p7': { stars: 3, hintsUsed: 0 } })
    })

    it('w4-p8 round-trips beside older projects, and the codes from before it still decode without it', () => {
      const back = ok(encodeBackup(profile, { ...fullIn, projects: { ...fullIn.projects, 'w4-p8': { stars: 3, completedAt: 1, hintsUsed: 2 } } }))
      expect(back.projects).toEqual({ ...fullData.projects, 'w4-p8': { stars: 3, hintsUsed: 2 } })
      expect(back.badges).toEqual(fullData.badges)
      expect(ok(GOLDEN_FULL).projects).toEqual(fullData.projects)
      expect(ok(GOLDEN_13).projects).toEqual({ 'w4-p5': { stars: 3, hintsUsed: 0 } })
    })

    it('encodes that data to exactly the golden codes', () => {
      expect(encodeBackup(profile, fullIn)).toBe(GOLDEN_FULL)
      expect(encodeBackup({ ...profile, id: 'p1', name: 'Ana', age: 8, avatar: 'zum' }, { profileId: 'p1', projects: {} })).toBe(GOLDEN_MIN)
    })
  })

  it('never throws on seeded random strings and always fails them', () => {
    let seed = 12345
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
    const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZabc01OIL -#/\n\u0000💥'
    const chunks = Array.from(chars)
    for (let i = 0; i < 3000; i++) {
      let body = ''
      for (let n = Math.floor(rnd() * 120); n > 0; n--) body += chunks[Math.floor(rnd() * chunks.length)]
      for (const text of [body, `CHISPA1-${body}`]) {
        expect(() => decodeBackup(text)).not.toThrow()
        expect(reason(text)).not.toBe('ok')
      }
    }
  })

  it('reads extreme badge times as finite, non-negative numbers', () => {
    const pop = encodeBackup(profile, { profileId: ID, projects: {}, badges: { pop: 1 } })
    expect(ok(pop).badges).toEqual({ pop: 1 })
    const h = ok(encodeBackup(profile, { profileId: ID, projects: {}, badges: { pop: 0 } })).badges
    expect(h).toEqual({ pop: 0 })
    const huge = ok(encodeBackup(profile, { profileId: ID, projects: {}, badges: { pop: 2 ** 60 } })).badges.pop!
    expect(Number.isFinite(huge) && huge >= 0).toBe(true)
    expect(huge).toBe(2 ** 48 - 1)
  })
})
