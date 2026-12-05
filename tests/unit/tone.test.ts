import { describe, it, expect, vi } from 'vitest'
import { createToneBank, MAX_TONE_GAIN } from '../../lib/tone'
import { fakeAudio } from './fixtures/fake-audio'

function bank(state: 'running' | 'suspended' = 'running') {
  const audio = fakeAudio(state)
  const factory = vi.fn(() => audio.ctx)
  return { audio, factory, tones: createToneBank(factory) }
}
/** Every oscillator ever made has been told to stop within one frame (1/60 s) of "now". */
function expectSilent(audio: ReturnType<typeof fakeAudio>) {
  expect(audio.oscillators.length).toBeGreaterThan(0)
  expect(audio.sounding()).toEqual([])
  for (const o of audio.oscillators) expect(o.stoppedAt! - audio.raw.currentTime).toBeLessThanOrEqual(1 / 60)
}

describe('tone bank', () => {
  it('plays one oscillator at 600 + 400·level Hz', () => {
    const { audio, tones } = bank()
    tones.update({ z1: 0.25 }, false)
    expect(audio.oscillators).toHaveLength(1)
    expect(audio.oscillators[0]!.started).toBe(true)
    expect(audio.oscillators[0]!.frequency.value).toBe(700)
  })

  it('makes the volume proportional to the level, capped at 0.15', () => {
    const { audio, tones } = bank()
    expect(MAX_TONE_GAIN).toBe(0.15)
    tones.update({ z1: 0.5 }, false)
    const gain = () => audio.oscillators[0]!.gain!.gain.value
    expect(gain()).toBeCloseTo(0.075)
    tones.update({ z1: 1 }, false)
    expect(gain()).toBeCloseTo(0.15)
    tones.update({ z1: 7 }, false)
    expect(gain()).toBeCloseTo(0.15)
    expect(audio.oscillators[0]!.frequency.value).toBe(1000)
  })

  it('never sums past full scale, however many buzzers sound (no clipping)', () => {
    const { audio, tones } = bank()
    /** Peak output: every sounding voice's gain times the gains after it, added up. */
    const peak = () =>
      audio.sounding().reduce((sum, o) => {
        let g = o.gain!.gain.value
        for (let node = o.gain!.to as { gain?: { value: number }; to?: unknown } | null; node?.gain; node = node.to as typeof node) g *= node.gain.value
        return sum + g
      }, 0)
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`z${i}`, 1]))
    tones.update(many, false)
    expect(audio.sounding()).toHaveLength(12)
    expect(peak()).toBeLessThanOrEqual(1)
    // One buzzer alone still plays at its full 0.15.
    tones.update({ z0: 1 }, false)
    expect(peak()).toBeCloseTo(MAX_TONE_GAIN)
  })

  it('keeps one oscillator per buzzer and retunes it instead of restarting', () => {
    const { audio, tones } = bank()
    tones.update({ z1: 0.25, z2: 1 }, false)
    tones.update({ z1: 0.5, z2: 1 }, false)
    expect(audio.oscillators).toHaveLength(2)
    expect(audio.oscillators.map((o) => o.frequency.value)).toEqual([800, 1000])
    expect(audio.sounding()).toHaveLength(2)
  })

  it.each([
    ['muting while it sounds', { z1: 0.25 }, true],
    ['the buzzer leaving the levels (popped or removed)', {}, false],
    ['its level reaching 0', { z1: 0 }, false],
  ] as const)('Review Focus 2: %s silences it', (_name, levels, muted) => {
    const { audio, tones } = bank()
    tones.update({ z1: 0.25 }, false)
    tones.update(levels, muted)
    expectSilent(audio)
  })

  it('Review Focus 2: stopAll silences every buzzer, and a later update starts fresh ones', () => {
    const { audio, tones } = bank()
    tones.update({ z1: 0.25, z2: 0.5 }, false)
    tones.stopAll()
    expectSilent(audio)
    tones.stopAll()
    tones.update({ z1: 0.25 }, false)
    expect(audio.oscillators).toHaveLength(3)
    expect(audio.sounding()).toHaveLength(1)
  })

  it('only the buzzer that left goes quiet', () => {
    const { audio, tones } = bank()
    tones.update({ z1: 0.25, z2: 0.5 }, false)
    tones.update({ z2: 0.5 }, false)
    expect(audio.sounding()).toEqual([audio.oscillators[1]])
  })

  it('asks for no audio context while there is nothing to play', () => {
    const { factory, tones } = bank()
    tones.update({}, false)
    tones.update({ z1: 0 }, false)
    tones.update({ z1: 0.5 }, true)
    tones.update({ z1: Number.NaN }, false)
    tones.stopAll()
    expect(factory).not.toHaveBeenCalled()
  })

  it('wakes a suspended context', () => {
    const { audio, tones } = bank('suspended')
    tones.update({ z1: 0.5 }, false)
    expect(audio.made.resumed).toBeGreaterThan(0)
  })

  it('is a silent no-op without an AudioContext, and never throws', () => {
    const none = createToneBank(() => null)
    expect(() => { none.update({ z1: 0.5 }, false); none.stopAll() }).not.toThrow()
    const broken = createToneBank(() => { throw new Error('nope') })
    expect(() => { broken.update({ z1: 0.5 }, false); broken.stopAll() }).not.toThrow()
    const audio = fakeAudio()
    const raw = audio.raw as unknown as { createGain: () => never }
    const half = createToneBank(() => audio.ctx)
    raw.createGain = () => { throw new Error('nope') }
    expect(() => half.update({ z1: 0.5 }, false)).not.toThrow()
    expect(audio.sounding()).toEqual([])
  })
})
