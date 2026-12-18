import { describe, it, expect } from 'vitest'
import { createTimeWatch } from '../../lib/timeChecks'
import { ProjectSchema, CheckSchema } from '../../content/schema'
import type { TimeCheck } from '../../content/schema'
import { WORLD_1 } from '../../content/world-1'

const STEP = 0.01
/** Feeds one output `level(t)` every 10 ms from `from` up to `to` seconds. */
function run(w: ReturnType<typeof createTimeWatch>, level: (t: number) => number, to: number, from = 0) {
  for (let k = Math.round(from / STEP); k <= Math.round(to / STEP); k++) w.feed([level(k * STEP)], k * STEP, true)
}
/** A square wave of `hz`, on for the first half of each period (or off first with `offFirst`). */
const square = (hz: number, offFirst = false) => (t: number) => ((Math.floor(t * hz * 2 + 1e-9) % 2 === 0) !== offFirst ? 1 : 0)
const blinks = (min?: number, max?: number): TimeCheck => ({ type: 'blinks', kind: 'led', min, max })
const holds = (min: number, max: number): TimeCheck => ({ type: 'holds', kind: 'led', min, max })

describe('blinks', () => {
  it.each([false, true])('passes a 2 Hz square wave over 3 s with 1.6..2.6 (offFirst %s)', (offFirst) => {
    const w = createTimeWatch(blinks(1.6, 2.6))
    run(w, square(2, offFirst), 3)
    expect(w.passed()).toBe(true)
  })
  it('passes with no bounds', () => {
    const w = createTimeWatch(blinks())
    run(w, square(2), 3)
    expect(w.passed()).toBe(true)
  })
  it('fails at 1 Hz with 1.6..2.6', () => {
    const w = createTimeWatch(blinks(1.6, 2.6))
    run(w, square(1), 8)
    expect(w.passed()).toBe(false)
  })
  it('needs 3 full cycles', () => {
    const w = createTimeWatch(blinks())
    run(w, square(2), 1.4) // starts on: rising edges at 0.5 and 1.0 only
    expect(w.passed()).toBe(false)
    run(w, square(2), 2.6, 1.41)
    expect(w.passed()).toBe(true)
  })
  it('ignores a wobble between 0.06 and 0.14 (hysteresis)', () => {
    const w = createTimeWatch(blinks())
    run(w, (t) => (Math.floor(t * 20) % 2 ? 0.14 : 0.06), 5)
    expect(w.passed()).toBe(false)
    // on, then a wobble that never falls below 0.05: it never turned off, so it never blinked
    const v = createTimeWatch(blinks())
    run(v, (t) => (t < 0.2 ? 0.5 : Math.floor(t * 20) % 2 ? 0.2 : 0.06), 5)
    expect(v.passed()).toBe(false)
    // off, then a wobble that never rises above 0.15
    const u = createTimeWatch(blinks())
    run(u, (t) => (t < 0.2 ? 0 : Math.floor(t * 20) % 2 ? 0.14 : 0.06), 5)
    expect(u.passed()).toBe(false)
  })
  it('does not count the first, shorter cycle in the rate', () => {
    // On from 0, off at 0.1, then a 1 Hz wave (period 1 s): an astable's short first cycle must not lift the rate to ~2+ Hz.
    const wave = (t: number) => (t < 0.1 ? 1 : t < 0.2 ? 0 : Math.floor((t - 0.2) * 2) % 2 === 0 ? 1 : 0)
    const w = createTimeWatch(blinks(0.9, 1.1))
    run(w, wave, 6)
    expect(w.passed()).toBe(true)
    const fast = createTimeWatch(blinks(1.2))
    run(fast, wave, 2.4) // the short first cycle would lift the rate over 1.2 Hz here
    expect(fast.passed()).toBe(false)
  })
  it('ignores ok:false frames', () => {
    const w = createTimeWatch(blinks())
    for (let k = 0; k <= 400; k++) w.feed([square(2)(k * STEP)], k * STEP, false)
    expect(w.passed()).toBe(false)
  })
  it('ignores a frame whose t is earlier than one already seen', () => {
    // Reference: 2 Hz wave, 1.2 s then silence-free continuation to 2.6 s passes only after 2 s (4 rising edges).
    const clean = createTimeWatch(blinks())
    run(clean, square(2), 1.4)
    expect(clean.passed()).toBe(false)
    const w = createTimeWatch(blinks())
    run(w, square(2), 1.4)
    // Frames earlier than 1.4 s would add fake rising edges (1.1 s, 1.3 s) and pass if accepted.
    w.feed([1], 1.1, true)
    w.feed([0], 1.2, true)
    w.feed([1], 1.3, true)
    expect(w.passed()).toBe(false)
    // and the later timeline is unaffected: it passes exactly as a clean one does
    run(w, square(2), 2.6, 1.41)
    run(clean, square(2), 2.6, 1.41)
    expect(w.passed()).toBe(clean.passed())
    expect(w.passed()).toBe(true)
  })
  it('reset forgets everything', () => {
    const w = createTimeWatch(blinks())
    run(w, square(2), 3)
    expect(w.passed()).toBe(true)
    w.reset()
    expect(w.passed()).toBe(false)
    run(w, square(2), 1.2)
    expect(w.passed()).toBe(false)
  })
  it('passes when any one of several outputs blinks', () => {
    const w = createTimeWatch(blinks())
    for (let k = 0; k <= 300; k++) w.feed([1, square(2)(k * STEP)], k * STEP, true)
    expect(w.passed()).toBe(true)
  })
})

describe('flicker frames', () => {
  const feedAll = (w: ReturnType<typeof createTimeWatch>, level: (t: number) => number, to: number, flicker: (t: number) => boolean, from = 0) => {
    for (let k = Math.round(from / STEP); k <= Math.round(to / STEP); k++) w.feed([level(k * STEP)], k * STEP, true, flicker(k * STEP))
  }
  it('a flickering stretch is never a blink, even when its samples look like a slow one', () => {
    const w = createTimeWatch(blinks())
    feedAll(w, square(2), 12, () => true)
    expect(w.passed()).toBe(false)
  })
  it('a flicker frame in the middle of a good blink starts the count again, and the next clean frames count afresh', () => {
    const w = createTimeWatch(blinks())
    feedAll(w, square(2), 1.6, (t) => t > 1.1 && t < 1.12) // 2 edges before, one flicker, nothing yet after
    expect(w.passed()).toBe(false)
    feedAll(w, square(2), 2.2, () => false, 1.61) // would have passed on the old edges (4 by 2.0): it must not
    expect(w.passed()).toBe(false)
    feedAll(w, square(2), 5, () => false, 2.21)
    expect(w.passed()).toBe(true)
  })
  it('the default (no flag) is unchanged', () => {
    const w = createTimeWatch(blinks(1.6, 2.6))
    for (let k = 0; k <= 300; k++) w.feed([square(2)(k * STEP)], k * STEP, true)
    expect(w.passed()).toBe(true)
  })
  it('holds skips a flicker frame: it neither starts an episode nor ends one', () => {
    const w = createTimeWatch(holds(2, 4))
    w.feed([1], 0, true)
    w.feed([0], 1, true, true) // a flicker frame that reads off: not the end
    w.feed([1], 1.5, true)
    w.feed([0], 3, true)
    expect(w.passed()).toBe(true)
  })
})

describe('blinks must be regular', () => {
  /** Pulses of 0.1 s starting at each of `starts`. */
  const pulses = (starts: number[]) => (t: number) => (starts.some((s) => t >= s && t < s + 0.1) ? 1 : 0)
  it('does not pass pulses whose gaps differ by more than 35 % of their mean, however the rate would average out', () => {
    // Gaps 0.3, 1.1 and 0.4 s average 0.6 s (1.67 Hz): inside 1.6..2.6 if it were taken at face value.
    const w = createTimeWatch(blinks(1.5, 2.6))
    run(w, pulses([0, 0.3, 1.4, 1.8, 3, 3.2, 3.9]), 6)
    expect(w.passed()).toBe(false)
  })
  it('does pass gaps within 35 %, and waits while the last gaps are irregular', () => {
    const w = createTimeWatch(blinks())
    run(w, pulses([0, 0.3, 1.4, 1.8]), 2) // irregular so far
    expect(w.passed()).toBe(false)
    run(w, pulses([0, 0.3, 1.4, 1.8, 2.3, 2.8, 3.3, 3.8, 4.3]), 5, 2.01) // then a steady 0.5 s: three regular gaps
    expect(w.passed()).toBe(true)
  })
  it('a rate with frame-sized jitter (gaps of 4 and 5 frames, 6.5 Hz) still passes', () => {
    const w = createTimeWatch(blinks(5, 8))
    const starts: number[] = []
    for (let k = 0, t = 0; k < 12; k++, t += k % 3 === 0 ? 0.165 : 0.132) starts.push(t)
    run(w, pulses(starts), 2)
    expect(w.passed()).toBe(true)
  })
})

describe('holds', () => {
  const on = (until: number, from = 0) => (t: number) => (t >= from && t < until ? 1 : 0)
  it.each([[3.2, true], [2.0, false], [5.5, false]])('on at the reset, off after %s s: %s', (off, want) => {
    const w = createTimeWatch(holds(3, 5))
    run(w, on(off), 7)
    expect(w.passed()).toBe(want)
  })
  it('fails when never on', () => {
    const w = createTimeWatch(holds(3, 5))
    run(w, () => 0, 8)
    expect(w.passed()).toBe(false)
  })
  it('still on after 10 s has not passed, and does not pass later', () => {
    const w = createTimeWatch(holds(3, 5))
    run(w, () => 1, 10)
    expect(w.passed()).toBe(false)
    run(w, () => 0, 12, 10.01)
    expect(w.passed()).toBe(false)
  })
  it('counts an output that turns on within 50 ms of the reset', () => {
    const w = createTimeWatch(holds(3, 5))
    run(w, (t) => (t >= 0.02 && t < 3.2 ? 1 : 0), 5)
    expect(w.passed()).toBe(true)
  })
  it('does not count an output that turns on later than 50 ms', () => {
    const w = createTimeWatch(holds(1, 5))
    run(w, (t) => (t >= 0.5 && t < 3 ? 1 : 0), 5)
    expect(w.passed()).toBe(false)
  })
  it('ignores a second on-episode', () => {
    const w = createTimeWatch(holds(3, 5))
    run(w, (t) => (t < 2 || (t >= 3 && t < 7) ? 1 : 0), 9)
    expect(w.passed()).toBe(false)
  })
  it('stays passed until reset', () => {
    const w = createTimeWatch(holds(3, 5))
    run(w, on(3.2), 4)
    expect(w.passed()).toBe(true)
    run(w, () => 1, 9, 4.01)
    expect(w.passed()).toBe(true)
    w.reset()
    expect(w.passed()).toBe(false)
  })
  it('ignores ok:false', () => {
    const w = createTimeWatch(holds(3, 5))
    for (let k = 0; k <= 700; k++) w.feed([k * STEP < 3.2 ? 1 : 0], k * STEP, false)
    expect(w.passed()).toBe(false)
  })
})

const seq = (min = 3): TimeCheck => ({ type: 'sequence', kind: 'led', min })
/** Feeds 3-LED frames every 10 ms: `frame(k)` gives the levels of frame k. */
function runN(w: ReturnType<typeof createTimeWatch>, frame: (k: number) => number[], frames: number, from = 0, flickerAt = -1) {
  for (let k = from; k < from + frames; k++) w.feed(frame(k), k * STEP, true, k === flickerAt)
}
/** One LED lit at a time, round robin, 50 frames each. */
const chase = (n = 3) => (k: number) => Array.from({ length: n }, (_, i) => (Math.floor(k / 50) % n === i ? 1 : 0))

describe('sequence', () => {
  it('passes when each of 3 LEDs is the only one lit at least twice', () => {
    const w = createTimeWatch(seq())
    runN(w, chase(), 50 * 3 * 2 + 1)
    expect(w.passed()).toBe(true)
  })
  it('passes in any order', () => {
    const w = createTimeWatch(seq())
    const order = [2, 0, 1]
    runN(w, (k) => [0, 1, 2].map((i) => (order[Math.floor(k / 50) % 3] === i ? 1 : 0)), 50 * 3 * 2 + 1)
    expect(w.passed()).toBe(true)
  })
  it('stays false when two LEDs overlap on in every frame', () => {
    const w = createTimeWatch(seq())
    runN(w, (k) => { const a = Math.floor(k / 50) % 3; return [0, 1, 2].map((i) => (i === a || i === (a + 1) % 3 ? 0.8 : 0)) }, 1200)
    expect(w.passed()).toBe(false)
  })
  it('stays false when only 2 LEDs ever light', () => {
    const w = createTimeWatch(seq())
    runN(w, (k) => { const l = chase(2)(k); return [...l, 0] }, 1200)
    expect(w.passed()).toBe(false)
  })
  it('stays false when each LED lights only once', () => {
    const w = createTimeWatch(seq())
    runN(w, chase(), 50 * 3)
    expect(w.passed()).toBe(false)
  })
  it('a flicker frame clears progress', () => {
    const w = createTimeWatch(seq())
    // Frames 0..249: LEDs 0 and 1 have 2 laps each, LED 2 only one. The flicker lands on the last of them.
    runN(w, chase(), 250, 0, 249)
    expect(w.passed()).toBe(false)
    // LED 2's second lap comes at frame 250: without the clear this would pass.
    runN(w, chase(), 60, 250)
    expect(w.passed()).toBe(false)
    // All three need 2 laps counted since the flicker (done at frame 500).
    runN(w, chase(), 211, 310)
    expect(w.passed()).toBe(true)
  })
  it('one LED held sole-lit for 5000 frames is one lap, never a pass', () => {
    const w = createTimeWatch(seq(1))
    runN(w, () => [1, 0, 0], 5000)
    expect(w.passed()).toBe(false)
  })
  it('a changed output count forgets the earlier laps', () => {
    const w = createTimeWatch(seq(2))
    runN(w, chase(3), 200) // LED 0 has 2 laps, LED 1 one
    expect(w.passed()).toBe(false)
    // Two LEDs now: kept laps would pass at frame 250; forgotten, it needs its own full laps (done at frame 350).
    runN(w, chase(2), 150, 200)
    expect(w.passed()).toBe(false)
    runN(w, chase(2), 20, 350)
    expect(w.passed()).toBe(true)
  })
  it('reset clears and passed latches until reset', () => {
    const w = createTimeWatch(seq())
    runN(w, chase(), 50 * 3 * 2 + 1)
    expect(w.passed()).toBe(true)
    runN(w, () => [0, 0, 0], 10, 400)
    expect(w.passed()).toBe(true)
    w.reset()
    expect(w.passed()).toBe(false)
    runN(w, chase(), 50 * 3)
    expect(w.passed()).toBe(false)
  })
  it('a level between 0.05 and 0.15 keeps the LED last state', () => {
    // LED 0 on, then wobbles at 0.1 (still on) while LED 1 is on: not sole-lit; the 0.1 on LED 0 is not below LEVEL_OFF
    const w = createTimeWatch(seq(2))
    const f = (k: number) => { const a = Math.floor(k / 50) % 3; return [0, 1, 2].map((i) => (a === i ? 1 : (i === (a + 2) % 3 ? 0.1 : 0))) }
    runN(w, f, 1200)
    expect(w.passed()).toBe(false)
  })
  it('ignores ok:false frames', () => {
    const w = createTimeWatch(seq())
    for (let k = 0; k < 1200; k++) w.feed(chase()(k), k * STEP, false)
    expect(w.passed()).toBe(false)
  })
})

describe('sequence with a counter tick', () => {
  /** Feeds chase frames with a tick: `tick(k)` is the counters' outputs joined, as the player passes it. */
  const runTick = (w: ReturnType<typeof createTimeWatch>, frame: (k: number) => number[], tick: (k: number) => string, frames: number) => {
    for (let k = 0; k < frames; k++) w.feed(frame(k), k * STEP, true, false, tick(k))
  }
  it('LEDs taking turns while the tick never moves count one lap only: no pass (three buttons pressed in turn)', () => {
    const w = createTimeWatch(seq())
    runTick(w, chase(), () => '0', 1200)
    expect(w.passed()).toBe(false)
    // An empty tick (no counter on the bench) is the same.
    const none = createTimeWatch(seq())
    runTick(none, chase(), () => '', 1200)
    expect(none.passed()).toBe(false)
  })
  it('a tick that moves with each turn passes, even though a full lap brings the tick back to the same value', () => {
    const w = createTimeWatch(seq())
    runTick(w, chase(), (k) => String(Math.floor(k / 50) % 3), 50 * 3 * 2 + 1)
    expect(w.passed()).toBe(true)
  })
  it('a dark step between turns (an output with no LED) still counts as the counter moving', () => {
    // Counter 0..3: LEDs on 0..2, step 3 dark. The tick moves every 50 frames.
    const w = createTimeWatch(seq())
    const step = (k: number) => Math.floor(k / 50) % 4
    runTick(w, (k) => [0, 1, 2].map((i) => (step(k) === i ? 1 : 0)), (k) => String(step(k)), 50 * 4 * 2 + 1)
    expect(w.passed()).toBe(true)
  })
  it('a sole-lit change with no tick move in between is not a lap (a button swapping LEDs beside a running counter that has not stepped)', () => {
    const w = createTimeWatch(seq(2))
    // The tick moves only once, early; afterwards the LEDs swap by themselves many times.
    runTick(w, chase(2), (k) => (k < 10 ? '0' : '1'), 1200)
    expect(w.passed()).toBe(false)
  })
})

describe('schema', () => {
  it('accepts sequence with a positive integer min', () => {
    expect(CheckSchema.safeParse({ type: 'sequence', kind: 'led', min: 3 }).success).toBe(true)
    expect(CheckSchema.safeParse({ type: 'sequence', kind: 'led', min: 0 }).success).toBe(false)
    expect(CheckSchema.safeParse({ type: 'sequence', kind: 'led', min: 1.5 }).success).toBe(false)
  })
  it('accepts both checks', () => {
    expect(CheckSchema.safeParse({ type: 'blinks', kind: 'led', min: 1, max: 3 }).success).toBe(true)
    expect(CheckSchema.safeParse({ type: 'blinks', kind: 'led' }).success).toBe(true)
    expect(CheckSchema.safeParse({ type: 'holds', kind: 'led', min: 4, max: 6 }).success).toBe(true)
  })
  it('rejects holds with min > max, and bad numbers', () => {
    expect(CheckSchema.safeParse({ type: 'holds', kind: 'led', min: 6, max: 4 }).success).toBe(false)
    expect(CheckSchema.safeParse({ type: 'holds', kind: 'led', min: 0, max: 4 }).success).toBe(false)
    expect(CheckSchema.safeParse({ type: 'blinks', kind: 'led', min: 3, max: 1 }).success).toBe(false)
  })
  it.each([
    [{ type: 'blinks', kind: 'led', min: 1, max: 3 }],
    [{ type: 'holds', kind: 'led', min: 4, max: 6 }],
  ] as const)('a whole project with a %o challenge parses', (check) => {
    const p = { ...WORLD_1[0]!, challenge: { ...WORLD_1[0]!.challenge, check } }
    expect(ProjectSchema.parse(p).challenge.check).toEqual(check)
  })
})
