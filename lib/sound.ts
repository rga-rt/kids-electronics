export type SoundName = 'zap' | 'ding' | 'pop' | 'cheer' | 'click' | 'tick'

interface Note { type: OscillatorType; from: number; to: number; at: number; dur: number; vol: number }

// Every sound ends within 400 ms (at + dur <= 0.4).
const RECIPES: Record<SoundName, Note[]> = {
  zap: [{ type: 'sawtooth', from: 1400, to: 300, at: 0, dur: 0.15, vol: 0.12 }],
  ding: [
    { type: 'sine', from: 880, to: 880, at: 0, dur: 0.4, vol: 0.18 },
    { type: 'sine', from: 1760, to: 1760, at: 0, dur: 0.25, vol: 0.05 },
  ],
  pop: [
    { type: 'triangle', from: 520, to: 90, at: 0, dur: 0.16, vol: 0.25 },
    { type: 'square', from: 200, to: 60, at: 0, dur: 0.06, vol: 0.08 },
  ],
  cheer: [
    { type: 'triangle', from: 523, to: 523, at: 0, dur: 0.12, vol: 0.14 },
    { type: 'triangle', from: 659, to: 659, at: 0.1, dur: 0.12, vol: 0.14 },
    { type: 'triangle', from: 784, to: 784, at: 0.2, dur: 0.2, vol: 0.14 },
  ],
  click: [{ type: 'square', from: 700, to: 500, at: 0, dur: 0.04, vol: 0.07 }],
  // The knob's soft detent: short and quiet, since a quick turn plays many in a row.
  tick: [{ type: 'triangle', from: 1900, to: 1300, at: 0, dur: 0.02, vol: 0.06 }],
}

let ctx: AudioContext | null = null

/** The app's one AudioContext, made on first use; null where there is no Web Audio. May throw. */
export function sharedAudioContext(): AudioContext | null {
  if (ctx) return ctx
  const g = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  const Ctor = g.AudioContext ?? g.webkitAudioContext
  if (!Ctor) return null
  ctx = new Ctor()
  // Autoplay policy: a context made outside a gesture starts suspended; wake it on the first tap.
  const wake = () => { if (ctx && ctx.state === 'suspended') void ctx.resume?.()?.catch?.(() => {}) }
  globalThis.addEventListener?.('pointerdown', wake, { once: true, capture: true })
  return ctx
}

export function playSound(name: SoundName, muted: boolean): void {
  if (muted) return
  try {
    const c = sharedAudioContext()
    if (!c) return
    if (c.state === 'suspended') void c.resume?.()?.catch?.(() => {})
    const t0 = c.currentTime
    for (const n of RECIPES[name]) {
      const osc = c.createOscillator()
      const gain = c.createGain()
      osc.type = n.type
      const s = t0 + n.at
      const e = s + n.dur
      osc.frequency.setValueAtTime(n.from, s)
      if (n.to !== n.from) osc.frequency.exponentialRampToValueAtTime(n.to, e)
      gain.gain.setValueAtTime(0.0001, s)
      gain.gain.linearRampToValueAtTime(n.vol, s + Math.min(0.01, n.dur / 4))
      gain.gain.exponentialRampToValueAtTime(0.0001, e)
      osc.connect(gain)
      gain.connect(c.destination)
      osc.start(s)
      osc.stop(e)
    }
  } catch {
    // Sound is decoration: never break the workbench.
  }
}
