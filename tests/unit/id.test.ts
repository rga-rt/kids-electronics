import { describe, it, expect } from 'vitest'
import { randomBytes } from 'node:crypto'
import { shortId, uuid } from '../../lib/id'

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
// An insecure context (plain http on a LAN address): no randomUUID, only getRandomValues.
const insecure = { getRandomValues: <T extends Uint8Array>(a: T) => { a.set(randomBytes(a.length)); return a } }

describe('ids', () => {
  it('uses crypto.randomUUID when the context has it', () => {
    expect(uuid({ ...insecure, randomUUID: () => 'from-random-uuid' })).toBe('from-random-uuid')
    expect(uuid()).toMatch(V4)
  })

  it('falls back to a getRandomValues v4 UUID in an insecure context', () => {
    const ids = new Set(Array.from({ length: 200 }, () => uuid(insecure)))
    expect(ids.size).toBe(200)
    for (const id of ids) expect(id).toMatch(V4)
  })

  it('short ids are 8 hex characters, with or without randomUUID', () => {
    expect(shortId()).toMatch(/^[0-9a-f]{8}$/)
    expect(shortId(insecure)).toMatch(/^[0-9a-f]{8}$/)
  })
})
