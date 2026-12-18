// The project player state machine: intro → guided(i) → challenge → done.
// "done" is not a lock: the kid keeps building with every World 1 part (free play); nothing is checked.
// Pure logic over a workbench-like store and plain timers, so it is unit-testable with fake timers.
import { computed, getCurrentScope, onScopeDispose, ref, toRaw, watch } from 'vue'
import { counterTick, evaluate as defaultEvaluate, findChecks, keepsPresses, netKey, outputLevels, readingMeets, walkChecks } from '../lib/checks'
import { lookAt, testsIn, type TestCheck, type TestState } from '../lib/controlTest'
import { FREE_PLAY_TRAY } from '../content/parts'
import { isActive, type OutputKind } from '../engine/derive'
import { createTimeWatch, type TimeWatch } from '../lib/timeChecks'
import type { Check, Project, TimeCheck } from '../content/schema'
import type { CircuitDoc, TrayItem } from '../lib/circuit/doc'
import type { PartHealth } from '../engine/health'
import type { Reading } from '../lib/meter'
import type { Netlist, SolveResult } from '../engine/types'

export type Phase = 'intro' | 'guided' | 'challenge' | 'done'
export type Stars = 0 | 1 | 2 | 3
export type PlayerEvent =
  | { type: 'step'; step: number }
  | { type: 'challenge' }
  | { type: 'hint'; n: number }
  | { type: 'done'; stars: Stars }
  | { type: 'firstLight' }
  /**
   * The switch/button/knob circuit is right but the kid hasn't tried it yet (not a hint): both ways for a
   * switch or button, from one side to the other for a knob. `kind` is the output it drives.
   */
  | { type: 'nudge'; control: 'switch' | 'button' | 'knob' | 'light' | 'magnetAway' | 'touch'; kind: OutputKind }
  /** A `controls` check with a minimum level is built right but the output stays below it (a weak motor): once per goal. */
  | { type: 'weak'; kind: OutputKind }

/** A goal counts as met once it has stayed true this long without a break. */
export const HOLD_MS = 500
/** Hint n unlocks after HINT_MS × n in the challenge without the goal met. */
export const HINT_MS = 40_000
/** A right-but-untested switch/button/knob circuit gets one nudge after this long (after the first-light cheer). */
export const NUDGE_MS = 4_000
const EMPTY: CircuitDoc = { parts: [], wires: [] }

export interface PlayerStore {
  doc: CircuitDoc
  health: Record<string, PartHealth>
  readonly netlist: Netlist
  /** The popped part ids as one string (see poppedKeyOf). */
  readonly poppedKey: string
  loadDoc(doc: CircuitDoc): void
  repair(id: string): void
  /** Remove a part's wires and its health: a fresh, unwired part. */
  unwire(id: string): void
}

export interface PlayerOptions {
  project: Project
  store: PlayerStore
  record: (stars: Stars, hintsUsed: number) => void
  evaluate?: (check: Check, doc: CircuitDoc, health: Record<string, PartHealth>, result?: SolveResult | null, readings?: readonly Reading[], time?: (c: TimeCheck) => boolean) => boolean
  onEvent?: (e: PlayerEvent) => void
}

const sameItem = (a: TrayItem, b: TrayItem) => a.kind === b.kind && JSON.stringify(a.params ?? {}) === JSON.stringify(b.params ?? {})

/** The i18n key of a nudge's text: the lamp wording for a switch that drives lights, a neutral one otherwise. */
export function nudgeKey(e: Extract<PlayerEvent, { type: 'nudge' }>): string {
  if (e.control === 'knob') return 'play.nudgeKnob'
  if (e.control === 'light' || e.control === 'magnetAway' || e.control === 'touch') return `play.nudgeSensor.${e.control}`
  if (e.control === 'button') return 'play.nudgeButton'
  return e.kind === 'lamp' || e.kind === 'led' ? 'play.nudgeSwitch' : 'play.nudgeSwitchAny'
}

/** The i18n key of a weak-output nudge: the motor wording, or a neutral one. */
export const weakKey = (e: Extract<PlayerEvent, { type: 'weak' }>): string => (e.kind === 'motor' ? 'play.nudgeWeak' : 'play.nudgeWeakAny')

/** The part kinds a check (or any check inside an allOf) asks to pop. */
const poppedKinds = (c: Check | null | undefined): string[] => findChecks(c, 'popped').map((p) => p.kind)
/** Does this check (or any check inside an allOf) ask for a popped part? */
export const hasPop = (c: Check | null | undefined): boolean => poppedKinds(c).length > 0

/** The kind a check is "about" (the output for lit/popped/controls/knobControls, a motor for launched/spins), for hint highlights: its first leaf's. */
function goalKind(c: Check): string {
  for (const x of walkChecks(c)) {
    if (x.type === 'allOf') continue
    if (x.type === 'measured') continue
    return x.type === 'launched' || x.type === 'spins' ? 'motor' : x.kind
  }
  return ''
}

/** A timer that fires at most once until `reset`: `arm` it while its condition holds, `clear` it when that stops. */
function onceTimer(ms: number) {
  let timer: ReturnType<typeof setTimeout> | null = null
  let fired = false
  const clear = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }
  return {
    get fired() { return fired },
    /** Start waiting, unless it is already waiting or has fired. */
    arm(fire: () => void) {
      if (fired || timer) return
      timer = setTimeout(() => {
        timer = null
        fired = true
        fire()
      }, ms)
    },
    clear,
    reset() {
      fired = false
      clear()
    },
  }
}

export function createProjectPlayer(opts: PlayerOptions) {
  const { project, store, record, onEvent } = opts
  const check$ = opts.evaluate ?? defaultEvaluate
  const phase = ref<Phase>('intro')
  const step = ref(0)
  const hintsShown = ref(0)
  const stars = ref<Stars>(0)
  let hold: ReturnType<typeof setTimeout> | null = null
  let hintTimers: Array<ReturnType<typeof setTimeout>> = []
  let sawLight = false
  // Switch/button/knob goals: what the kid has done with the real circuit (per test check), and the once-per-goal nudge.
  let lastResult: SolveResult | null = null
  /** The netlist object `lastResult` answers, when known. */
  let lastNet: Netlist | null = null
  const seen = new Map<TestCheck, { state: TestState; passed: boolean }>()
  const nudge = onceTimer(NUDGE_MS)
  const weak = onceTimer(NUDGE_MS)
  /** What the kid has measured with the multimeter for the current goal. */
  let readings: Reading[] = []
  // Checks that need time: one watch per time check of the current goal, reset on every netlist change (a chaser's
  // not on a press: see `keepsPresses`). Each remembers the key of the netlist it is measuring.
  const watches = new Map<TimeCheck, { watch: TimeWatch; key: string }>()
  /** The netlist object the watches were last keyed by. */
  let keyedNet: Netlist | null = null
  const watchOf = (c: TimeCheck): TimeWatch => {
    let w = watches.get(c)
    if (!w) watches.set(c, (w = { watch: createTimeWatch(c), key: '' }))
    return w.watch
  }
  const timeChecks = (): TimeCheck[] => walkChecks(goal.value).filter((c): c is TimeCheck => c.type === 'blinks' || c.type === 'holds' || c.type === 'sequence')
  const timePassed = (c: TimeCheck) => watchOf(c).passed()

  const goal = computed<Check | null>(() => {
    if (phase.value === 'guided') return project.guided[step.value]?.check ?? null
    if (phase.value === 'challenge') return project.challenge.check
    return null
  })
  const tray = computed(() =>
    phase.value === 'done' ? FREE_PLAY_TRAY : phase.value === 'challenge' ? project.challenge.tray : project.tray)

  /** Tray indices to ring: the guided step's part, or (after a hint) what the challenge is about. */
  const highlight = computed<number[]>(() => {
    if (phase.value === 'guided') {
      const kind = project.guided[step.value]?.highlight
      return kind ? project.tray.flatMap((it, i) => (it.kind === kind ? [i] : [])) : []
    }
    if (phase.value !== 'challenge' || hintsShown.value === 0) return []
    const items = project.challenge.tray
    const fresh = items.flatMap((it, i) => (project.tray.some((g) => sameItem(g, it)) ? [] : [i]))
    if (fresh.length) return fresh
    const kind = goalKind(project.challenge.check)
    return items.flatMap((it, i) => (it.kind === kind ? [i] : []))
  })

  function clearHold() {
    if (hold) clearTimeout(hold)
    hold = null
  }
  function clearHints() {
    for (const h of hintTimers) clearTimeout(h)
    hintTimers = []
  }
  /** A new goal: nothing seen yet, and it may nudge (and say "weak") once. */
  function newGoal() {
    seen.clear()
    readings = []
    nudge.reset()
    weak.reset()
    watches.clear() // rebuilt on demand by `watchOf`
    keyedNet = null
  }

  /** The first of the goal's tests the kid hasn't done yet, as a nudge. */
  function nudgeFor(tests: TestCheck[]): PlayerEvent | null {
    const t = tests.find((x) => !seen.get(x)?.passed)
    if (!t) return null
    const control = t.type === 'controls' ? t.control : t.type === 'responds' ? (t.to === 'dark' ? 'light' : t.to) : 'knob'
    return { type: 'nudge', control, kind: t.kind }
  }

  /**
   * Re-evaluate the current goal; start (or keep) the hold timer while true, drop it when false.
   * Every switch/button/knob check in the goal also needs the kid to have tried it on the real circuit
   * (lib/controlTest): each is tracked against its own structure, since the whole goal may be false
   * meanwhile (allOf[controls switch motor, spins forward] is false while the switch is open).
   */
  function check() {
    const g = goal.value
    if (!g) return clearHold()
    // The latest result spares a re-solve only when it answers the very netlist the store holds now.
    const fresh = lastNet !== null && lastNet === toRaw(store.netlist) ? lastResult : undefined
    const ok = check$(g, store.doc, store.health, fresh, readings, timePassed)
    const tests = testsIn(g)
    if (tests.length) {
      const look = { doc: store.doc, health: store.health, net: lastNet ?? store.netlist, result: lastResult, known: fresh, evaluate: check$ }
      let built = true
      let tried = true
      let weakKind: OutputKind | null = null
      for (const t of tests) {
        // A goal that is just one controls or responds check is its own structure: reuse its answer.
        const r = lookAt(t, seen.get(t)?.state, look, t === g ? ok : undefined)
        seen.set(t, { state: r.state, passed: r.passed })
        built &&= r.structure
        tried &&= r.passed
        // Wired right, but the output stays under the level asked: it would pass at the default one.
        // Not asked once "weak" has been said: the answer could no longer change anything.
        if (!weak.fired && t.type === 'controls' && t.min !== undefined && !r.structure && !weakKind && check$({ ...t, min: undefined }, store.doc, store.health, fresh)) weakKind = t.kind
      }
      if (!weakKind) weak.clear()
      else {
        const kind = weakKind
        weak.arm(() => onEvent?.({ type: 'weak', kind }))
      }
      // A nudge (once per goal) waits only while everything is built right but something is still untried.
      if (!built || tried) nudge.clear()
      else {
        nudge.arm(() => {
          const e = nudgeFor(testsIn(goal.value))
          if (e) onEvent?.(e)
        })
      }
      if (!tried) return clearHold()
    }
    if (!ok) return clearHold()
    if (!hold) hold = setTimeout(met, HOLD_MS)
  }

  function enterChallenge() {
    // Keep the circuit; every popped part gets a fresh start. A part the guided build popped on purpose
    // (w1-p4) is also unwired: repaired in place it would pop again, and the kid rewires it for the challenge.
    const popGoal = poppedKinds(project.guided[step.value]?.check)
    phase.value = 'challenge'
    for (const [id, h] of Object.entries(store.health)) {
      if (!h.popped) continue
      const kind = store.doc.parts.find((p) => p.id === id)?.kind
      if (kind && popGoal.includes(kind)) store.unwire(id)
      else store.repair(id)
    }
    stars.value = 1
    record(1, 0)
    for (let n = 1; n <= 3; n++) {
      hintTimers.push(setTimeout(() => {
        hintsShown.value = n
        onEvent?.({ type: 'hint', n })
      }, HINT_MS * n))
    }
    onEvent?.({ type: 'challenge' })
  }

  function met() {
    hold = null
    newGoal()
    if (phase.value === 'guided') {
      if (step.value + 1 < project.guided.length) {
        step.value++
        onEvent?.({ type: 'step', step: step.value })
      } else enterChallenge()
      check()
    } else if (phase.value === 'challenge') {
      clearHints()
      stars.value = hintsShown.value <= 1 ? 3 : 2
      phase.value = 'done'
      record(stars.value, hintsShown.value)
      onEvent?.({ type: 'done', stars: stars.value })
    }
  }

  /**
   * Reset the time watches when the circuit changed, then feed them this result's output levels (computed once per kind).
   * A `jumped` frame (fast-forward) is no time: every watch starts over and the frame is not fed.
   */
  function feedWatches(result: SolveResult | null, net: Netlist | null, t: number | undefined, flicker = false, jumped = false) {
    const checks = timeChecks()
    if (!checks.length) return
    const answered = net ?? store.netlist
    // Frames arrive ~30 times a second with the same netlist object: key it once per object (and per kind of key).
    const raw = toRaw(answered)
    if (raw !== keyedNet) {
      keyedNet = raw
      const keys = new Map<boolean, string>() // with presses, and without
      for (const c of checks) {
        watchOf(c)
        const w = watches.get(c)!
        const ignore = keepsPresses(c)
        let key = keys.get(ignore)
        if (key === undefined) keys.set(ignore, (key = netKey(raw, ignore)))
        if (key !== w.key) {
          w.watch.reset() // the circuit changed: the measurement starts over
          w.key = key
        }
      }
    }
    if (jumped) {
      for (const w of watches.values()) w.watch.reset()
      return
    }
    if (t === undefined) return
    const good = result?.ok ? result : null
    const ok = good !== null
    const levels = new Map<OutputKind, number[]>()
    // A chaser counts a turn only when a counter has stepped (see `TimeWatch.feed`).
    let tick: string | undefined
    for (const c of checks) {
      if (!levels.has(c.kind)) {
        levels.set(c.kind, outputLevels(answered, c.kind, good))
      }
      if (c.type === 'sequence') tick ??= counterTick(answered, good)
      watchOf(c).feed(levels.get(c.kind)!, t, ok, flicker, c.type === 'sequence' ? tick : undefined)
    }
  }

  /** Feed every new simulation result (and, when known, the netlist it answers): fires firstLight and re-checks the goal. */
  function onResult(result: SolveResult | null, net: Netlist | null = null, t?: number, flicker = false, jumped = false) {
    lastResult = result
    lastNet = net
    feedWatches(result, net, t, flicker, jumped)
    if (!sawLight && result?.ok && phase.value !== 'intro') {
      if (store.netlist.parts.some((p) => isActive(p, result))) {
        sawLight = true
        onEvent?.({ type: 'firstLight' })
      }
    }
    check()
  }

  /**
   * A multimeter reading (null: nothing readable). It is kept, and the goal re-checked, only when it is one the
   * current goal asks to measure and nothing kept answers yet: nothing else a reading says can change the goal.
   */
  function onReading(r: Reading | null) {
    if (!r) return
    const news = findChecks(goal.value, 'measured').some((c) => readingMeets(r, c) && !readings.some((x) => readingMeets(x, c)))
    if (!news) return
    readings = [...readings, r]
    check()
  }

  function reset() {
    clearHold()
    clearHints()
    newGoal()
    lastResult = null
    lastNet = null
    store.loadDoc(EMPTY)
    step.value = 0
    hintsShown.value = 0
    stars.value = 0
    sawLight = false
  }
  function start() {
    reset()
    phase.value = 'guided'
    check()
  }
  function dispose() {
    clearHold()
    clearHints()
    nudge.clear()
    weak.clear()
  }

  // Popped goals change with health, not with the solve result.
  watch(() => store.poppedKey, () => check())
  if (getCurrentScope()) onScopeDispose(dispose)

  return { phase, step, hintsShown, stars, goal, tray, highlight, check, onResult, onReading, start, replay: start, dispose }
}

export type ProjectPlayer = ReturnType<typeof createProjectPlayer>
