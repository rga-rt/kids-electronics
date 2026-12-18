// Goal checks that need time (blinks, holds, sequence): small state machines fed the simulated levels of the outputs.
// Pure and engine-free: the player computes the levels and feeds them in; scripted levels test it.
import type { TimeCheck } from '../content/schema'

/** An output is "on" above this level and "off" below LEVEL_OFF (LIT_MIN: the level a part counts as lit); in between it keeps its last state (hysteresis). */
export const LEVEL_ON = 0.15
export const LEVEL_OFF = 0.05
/** The intervals between the last rising edges (up to REGULAR_GAPS of them) must each lie within this fraction of their mean: a real
 *  blinker is regular, while a wave that only aliases into a slow one (its low phase shorter than a frame) comes in bursts, and is no blink. */
export const REGULAR_TOLERANCE = 0.35
export const REGULAR_GAPS = 6
/** A blink needs this many full on/off/on cycles. */
export const BLINK_CYCLES = 3
/** A monostable's set lands one step after the press: an output that turns on this soon after the reset was on at it. */
export const HOLD_GRACE_S = 0.05

export interface TimeWatch {
  /** Does a press of a button or touch pad leave the measurement running? Only a chaser's does: a button that clocks a counter is the run itself. See `netKey`. */
  readonly ignoresPresses: boolean
  /**
   * `levels`: the 0..1 level of every unpopped output of the check's kind, in netlist order. `flicker`: the frame's latch
   * flipped too often to be seen (engine FLICKER_FLIPS): it is not a blink and not a pause either. `tick` (only a `sequence` uses
   * it): the circuit's counters' outputs joined, '' with none. Given, a new turn counts only if the tick moved since the last one,
   * so LEDs a kid swaps by hand are no chaser.
   */
  feed(levels: number[], t: number, ok: boolean, flicker?: boolean, tick?: string): void
  /** Forget everything: the circuit changed and the measurement starts over. */
  reset(): void
  /** Has any one output satisfied the check since the last reset? Latched until then. */
  passed(): boolean
}

/** One output's judge: `step` returns true once it satisfies the check (and is never asked again then). */
interface Judge {
  step(level: number, t: number): boolean
  /** A frame too fast to be seen: forget what a blink had gathered. */
  flicker?(): void
}

function blinkJudge(check: Extract<TimeCheck, { type: 'blinks' }>): Judge {
  let on: boolean | null = null
  /** The times of the last REGULAR_GAPS + 1 rising edges that followed an observed "off". */
  const rises: number[] = []
  return {
    // The collected edges are void and the next clean frame is a fresh baseline.
    flicker() {
      rises.length = 0
      on = null
    },
    step(level, t) {
      const next = level > LEVEL_ON ? true : level < LEVEL_OFF ? false : on
      // The edge that ends the first (shorter) cycle of an astable only starts the count: a start in "on" is no edge.
      if (next && on === false) {
        rises.push(t)
        if (rises.length > REGULAR_GAPS + 1) rises.shift()
      }
      on = next
      if (rises.length <= BLINK_CYCLES) return false
      const last = rises.slice(-(BLINK_CYCLES + 1))
      const span3 = last[BLINK_CYCLES]! - last[0]!
      if (span3 <= 0) return false
      const gaps = rises.slice(1).map((r, i) => r - rises[i]!)
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
      if (gaps.some((g) => Math.abs(g - mean) > REGULAR_TOLERANCE * mean)) return false
      const hz = BLINK_CYCLES / span3
      return hz >= (check.min ?? 0) && hz <= (check.max ?? Infinity)
    },
  }
}

function holdJudge(check: Extract<TimeCheck, { type: 'holds' }>): Judge & { failed: boolean } {
  let origin: number | null = null
  let state: 'pending' | 'on' | 'over' = 'pending'
  const j = {
    failed: false,
    step(level: number, t: number) {
      origin ??= t
      if (state === 'over') return false
      if (state === 'pending') {
        if (level > LEVEL_ON && t - origin <= HOLD_GRACE_S) state = 'on'
        else if (t - origin > HOLD_GRACE_S) { state = 'over'; j.failed = true }
        return false
      }
      if (level >= LEVEL_OFF) return false
      state = 'over'
      const held = t - origin
      if (held >= check.min && held <= check.max) return true
      j.failed = true
      return false
    },
  }
  return j
}

/** A chaser: each of at least `min` outputs, by turns, is the only one lit, at least twice. Judged over all outputs together. */
function sequenceWatch(check: Extract<TimeCheck, { type: 'sequence' }>): TimeWatch {
  let on: boolean[] = []
  let solo: number | null = null
  let laps: number[] = []
  let done = false
  let lastT = -Infinity
  // With a tick: has it changed since the last counted turn (not "differs from it": a full lap brings it back), and was any turn counted.
  let lastTick: string | undefined
  let moved = false
  let turned = false
  const clear = () => { on = []; solo = null; laps = []; lastTick = undefined; moved = false; turned = false }
  return {
    ignoresPresses: true,
    feed(levels, t, ok, flicker = false, tick) {
      if (!ok || t < lastT || done) return
      lastT = t
      if (flicker) return clear()
      if (tick !== undefined) {
        if (lastTick !== undefined && tick !== lastTick) moved = true
        lastTick = tick
      }
      if (levels.length !== on.length) { on = levels.map(() => false); laps = levels.map(() => 0); solo = null; turned = false }
      on = levels.map((l, i) => (l > LEVEL_ON ? true : l < LEVEL_OFF ? false : on[i]!))
      const lit = on.flatMap((o, i) => (o ? [i] : []))
      const only = lit.length === 1 && levels.every((l, i) => i === lit[0] || l < LEVEL_OFF) ? lit[0]! : null
      if (only !== null && only !== solo && (tick === undefined || !turned || moved)) {
        laps[only]!++
        turned = true
        moved = false
      }
      solo = only
      done = laps.filter((n) => n >= 2).length >= check.min
    },
    reset() { clear(); done = false; lastT = -Infinity },
    passed: () => done,
  }
}

export function createTimeWatch(check: TimeCheck): TimeWatch {
  if (check.type === 'sequence') return sequenceWatch(check)
  let judges: Judge[] = []
  let lastT = -Infinity
  let done = false
  const make = (): Judge => (check.type === 'blinks' ? blinkJudge(check) : holdJudge(check))
  return {
    ignoresPresses: false,
    feed(levels, t, ok, flicker = false) {
      if (!ok || t < lastT || done) return
      lastT = t
      while (judges.length < levels.length) judges.push(make())
      if (judges.length > levels.length) judges = judges.slice(0, levels.length)
      // A flickering frame is no blink. A hold just skips it: it neither starts an episode nor ends one.
      if (flicker) {
        for (const j of judges) j.flicker?.()
        return
      }
      // Every output is judged on every frame (no short-circuit): each keeps its own clock.
      done = levels.map((l, i) => judges[i]!.step(l, t)).some(Boolean)
    },
    reset() {
      judges = []
      lastT = -Infinity
      done = false
    },
    passed: () => done,
  }
}
