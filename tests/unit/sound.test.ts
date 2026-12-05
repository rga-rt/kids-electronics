import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

function install(state = 'running') {
  const made = { resumed: 0, ctx: 0, osc: 0, stops: [] as number[], starts: [] as number[] }
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  })
  class Ctx {
    currentTime = 0
    state = state
    destination = {}
    constructor() { made.ctx++ }
    resume() { made.resumed++; return Promise.resolve() }
    createOscillator() {
      made.osc++
      return {
        type: 'sine', frequency: param(), connect: vi.fn(),
        start: (t = 0) => { made.starts.push(t) }, stop: (t = 0) => { made.stops.push(t) },
      }
    }
    createGain() { return { gain: param(), connect: vi.fn() } }
  }
  ;(globalThis as Record<string, unknown>).AudioContext = Ctx
  return made
}

describe('playSound', () => {
  it('resumes a suspended context on the first pointerdown', async () => {
    const made = install('suspended')
    const listeners: Record<string, () => void> = {}
    ;(globalThis as Record<string, unknown>).addEventListener = (n: string, fn: () => void) => { listeners[n] = fn }
    const { playSound } = await import('../../lib/sound')
    playSound('click', false)
    const afterPlay = made.resumed
    expect(listeners.pointerdown).toBeTypeOf('function')
    listeners.pointerdown!()
    expect(made.resumed).toBe(afterPlay + 1)
    delete (globalThis as Record<string, unknown>).addEventListener
  })

  beforeEach(() => { vi.resetModules() })
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).AudioContext
    delete (globalThis as Record<string, unknown>).webkitAudioContext
  })

  it('never constructs an AudioContext when muted', async () => {
    const made = install()
    const { playSound } = await import('../../lib/sound')
    for (const n of ['zap', 'ding', 'pop', 'cheer', 'click', 'tick'] as const) playSound(n, true)
    expect(made.ctx).toBe(0)
  })

  it('is a silent no-op without any AudioContext', async () => {
    const { playSound } = await import('../../lib/sound')
    expect(() => playSound('pop', false)).not.toThrow()
  })

  it('shares one lazily created context and keeps every sound within 400 ms', async () => {
    const made = install()
    const { playSound } = await import('../../lib/sound')
    expect(made.ctx).toBe(0)
    for (const n of ['zap', 'ding', 'pop', 'cheer', 'click', 'tick'] as const) {
      made.stops.length = 0
      made.starts.length = 0
      playSound(n, false)
      expect(made.stops.length).toBeGreaterThan(0)
      for (const s of made.stops) expect(s).toBeLessThanOrEqual(0.4 + 1e-9)
    }
    expect(made.ctx).toBe(1)
  })

  it('falls back to webkitAudioContext and swallows errors', async () => {
    const made = install()
    const Ctor = (globalThis as Record<string, unknown>).AudioContext
    delete (globalThis as Record<string, unknown>).AudioContext
    ;(globalThis as Record<string, unknown>).webkitAudioContext = Ctor
    const { playSound } = await import('../../lib/sound')
    playSound('click', false)
    expect(made.ctx).toBe(1)
    ;(globalThis as Record<string, unknown>).webkitAudioContext = class { constructor() { throw new Error('nope') } }
    vi.resetModules()
    const again = await import('../../lib/sound')
    expect(() => again.playSound('click', false)).not.toThrow()
  })
})
