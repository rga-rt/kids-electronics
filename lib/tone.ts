// The buzzer's continuous tone: one oscillator per sounding buzzer, retuned as its level (0..1) changes.
// Like every sound it is decoration: without an AudioContext it does nothing, and it never throws.
import { resumeIfSuspended } from './audio'

export const MAX_TONE_GAIN = 0.15
const PITCH_BASE_HZ = 600
const PITCH_SPAN_HZ = 400
/** Time constants (s): level changes glide; a stop fades out and is over within one frame. */
const GLIDE_S = 0.01
const RELEASE_S = 0.003
const STOP_AFTER_S = 0.015
/** The most all the voices may add up to: one shared master gain scales them down past it, so many buzzers never clip. */
const HEADROOM = 0.9

interface Voice { ctx: AudioContext; osc: OscillatorNode; gain: GainNode }

export function createToneBank(ctxFactory: () => AudioContext | null): {
  /** Make what sounds match `levels` (buzzer id -> level): ids that are gone or at 0, and everything when muted, stop. */
  update(levels: Record<string, number>, muted: boolean): void
  stopAll(): void
} {
  const voices = new Map<string, Voice>()
  let master: { ctx: AudioContext; gain: GainNode } | null = null

  function masterFor(ctx: AudioContext): GainNode {
    if (master?.ctx !== ctx) {
      const gain = ctx.createGain()
      gain.connect(ctx.destination)
      master = { ctx, gain }
    }
    return master.gain
  }

  function stop(id: string) {
    const v = voices.get(id)
    if (!v) return
    voices.delete(id)
    try {
      const t = v.ctx.currentTime
      v.gain.gain.setTargetAtTime(0, t, RELEASE_S)
      v.osc.stop(t + STOP_AFTER_S)
    } catch { /* already stopped, or the context is closed */ }
  }

  function start(ctx: AudioContext, hz: number): Voice {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle' // buzzy enough to notice, without a square wave's harshness on a held tone
    osc.frequency.setValueAtTime(hz, ctx.currentTime)
    gain.gain.setValueAtTime(0, ctx.currentTime)
    osc.connect(gain)
    gain.connect(masterFor(ctx))
    osc.start()
    return { ctx, osc, gain }
  }

  return {
    update(levels, muted) {
      const wanted = muted ? [] : Object.entries(levels).filter(([, level]) => level > 0)
      const keep = new Set(wanted.map(([id]) => id))
      for (const id of voices.keys()) if (!keep.has(id)) stop(id)
      if (!wanted.length) return
      try {
        const ctx = ctxFactory()
        if (!ctx) return
        resumeIfSuspended(ctx)
        let total = 0
        for (const [id, raw] of wanted) {
          const level = Math.min(1, raw)
          total += MAX_TONE_GAIN * level
          const hz = PITCH_BASE_HZ + PITCH_SPAN_HZ * level
          let v = voices.get(id)
          if (v) v.osc.frequency.setTargetAtTime(hz, v.ctx.currentTime, GLIDE_S)
          else voices.set(id, (v = start(ctx, hz)))
          v.gain.gain.setTargetAtTime(MAX_TONE_GAIN * level, v.ctx.currentTime, GLIDE_S)
        }
        masterFor(ctx).gain.setTargetAtTime(Math.min(1, HEADROOM / total), ctx.currentTime, GLIDE_S)
      } catch { /* never break the workbench */ }
    },
    stopAll() {
      for (const id of voices.keys()) stop(id)
    },
  }
}
