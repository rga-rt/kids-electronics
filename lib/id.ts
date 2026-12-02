// crypto.randomUUID exists only in secure contexts (https, localhost). On a plain-http LAN address
// it is missing, so fall back to a v4 UUID built from crypto.getRandomValues (available everywhere).
type Crypto = { randomUUID?: () => string; getRandomValues: <T extends Uint8Array>(a: T) => T }

export function uuid(c: Crypto = globalThis.crypto): string {
  if (typeof c.randomUUID === 'function') return c.randomUUID()
  const b = c.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40 // version 4
  b[8] = (b[8]! & 0x3f) | 0x80 // RFC 4122 variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** Short id for circuit parts and wires. */
export const shortId = (c?: Crypto) => uuid(c).slice(0, 8)
