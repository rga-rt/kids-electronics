// Plays every World 4 project through the real player the way a kid following the text would: each guided step's
// circuit built up part by part, run on a real `Transient` in 33 ms frames (button presses, the switch opening and
// the knob moving are separate circuits on the same clock, the capacitors keeping their charge), then the guided
// build edited as the last hint says. It also proves no step is already met when it starts, so none is skipped
// before the kid reads it, and that the guided build alone does not meet the challenge.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { effectScope, toRaw } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useWorkbenchStore } from '../../stores/workbench'
import { createProjectPlayer, HOLD_MS } from '../../composables/useProjectPlayer'
import { WORLD_4 } from '../../content/world-4'
import type { Check, Project, TimeCheck } from '../../content/schema'
import { toNetlist, type CircuitDoc } from '../../lib/circuit/doc'
import { Transient } from '../../engine/transient'
import { LIT_MIN, derive } from '../../engine/derive'
import { evaluate } from '../../lib/checks'
import { fakeStore } from './fixtures/fake-player-store'
import { Bench, FRAME_S, RUNS, astable, blinker, chargeLed, chaser, countBench, emptyButton, judgeRun, metronome, oneShot, presses, reaction, setParams, siren, cap } from './fixtures/world4-docs'
import { GUIDED_BUILDS_4, HINT_PATHS_4, LAST_HINT_EDITS_4, afterLastHint4, dangers4, edit4 } from './fixtures/world4-hints'

/** The doc with only these parts, and the wires between them. */
const only = (doc: CircuitDoc, ...ids: string[]): CircuitDoc => ({
  parts: doc.parts.filter((p) => ids.includes(p.id)),
  wires: doc.wires.filter((w) => ids.includes(w.from.split(':')[0]!) && ids.includes(w.to.split(':')[0]!)),
})

/** The doc without one wire. */
const unwired = (doc: CircuitDoc, a: string, b: string): CircuitDoc => ({
  ...doc, wires: doc.wires.filter((w) => !((w.from === a && w.to === b) || (w.from === b && w.to === a))),
})

type Move = (show: (doc: CircuitDoc, seconds: number, until?: boolean) => Promise<void>) => Promise<void>
/** A step's moves: every circuit the kid shows while doing what the text says. `until` runs a circuit until the step is met. */
const PLAYS: Record<string, { steps: Move[]; challenge: Move }> = (() => {
  const challengeRun = (id: string): Move => async (show) => {
    const run = RUNS[id]!(afterLastHint4(id))
    for (const [i, [doc, seconds]] of run.entries()) await show(doc, seconds, i === run.length - 1)
  }
  const p2 = blinker()
  const p3 = siren()
  const p4 = metronome(0.5)
  const p5 = oneShot(false, 1, 100e-6)
  const press = (d: CircuitDoc, closed: boolean) => setParams(d, 'bt', { closed })
  const p6 = countBench(1)
  const p7 = chaser({ leds: 1, loop: false })
  const p8 = reaction()
  return {
    'w4-p1': {
      steps: [
        async (show) => show({ parts: [cap(1000e-6)], wires: [] }, 1),
        async (show) => show(chargeLed(), 6, true),
        async (show) => {
          // Fill, press (the button empties it), let go and watch it fill again.
          await show(emptyButton(false), 3)
          await show(emptyButton(true), 1)
          await show(emptyButton(false), 6, true)
        },
      ],
      challenge: challengeRun('w4-p1'),
    },
    'w4-p2': {
      steps: [
        async (show) => show(only(p2, 'u'), 1),
        async (show) => show(only(p2, 'bat', 'u', 'rl', 'led'), 1),
        async (show) => show(only(p2, 'bat', 'u', 'rl', 'led', 'r1', 'r2'), 1),
        async (show) => show(p2, 15, true),
      ],
      challenge: challengeRun('w4-p2'),
    },
    'w4-p3': {
      steps: [
        async (show) => show(only(p3, 'u', 'bz'), 1),
        async (show) => show(only(p3, 'bat', 'u', 'bz'), 1),
        async (show) => show(only(p3, 'bat', 'u', 'bz', 'r1', 'r2'), 1),
        async (show) => show(p3, 12, true),
      ],
      challenge: challengeRun('w4-p3'),
    },
    'w4-p4': {
      steps: [
        async (show) => show(only(p4, 'u', 'k'), 1),
        async (show) => show(only(p4, 'bat', 'u', 'k', 'rl', 'led'), 1),
        async (show) => show(only(p4, 'bat', 'u', 'k', 'rl', 'led', 'r1'), 1),
        async (show) => show(p4, 15, true),
        async (show) => {
          // The kid slides the knob little by little: every position is a new circuit.
          for (const position of [0.4, 0.3, 0.2, 0.1]) await show(setParams(p4, 'k', { position }), 0.3)
          await show(setParams(p4, 'k', { position: 0.05 }), 12, true)
        },
      ],
      challenge: challengeRun('w4-p4'),
    },
    'w4-p5': {
      steps: [
        async (show) => show(only(p5, 'bat', 'u'), 1),
        async (show) => show(only(p5, 'bat', 'u', 'rl', 'led'), 1),
        async (show) => show(only(p5, 'bat', 'u', 'rl', 'led', 'rt', 'bt'), 1),
        async (show) => {
          await show(press(p5, false), 1)
          await show(press(p5, true), 0.3)
          await show(press(p5, false), 8, true)
        },
      ],
      challenge: challengeRun('w4-p5'),
    },
    'w4-p6': {
      steps: [
        async (show) => show(only(p6, 'n'), 1),
        async (show) => show(only(p6, 'bat', 'n', 'rl', 'l0'), 1),
        async (show) => {
          // Six presses take the light from Q0 round to Q0 again.
          const run = presses(p6, 6)
          for (const [i, [doc, seconds]] of run.entries()) await show(doc, i === run.length - 1 ? 2 : seconds, i === run.length - 1)
        },
      ],
      challenge: challengeRun('w4-p6'),
    },
    'w4-p7': {
      steps: [
        async (show) => show(only(p7, 'u', 'n'), 1),
        async (show) => show(only(p7, 'bat', 'u', 'n', 'rl', 'l0'), 1),
        async (show) => show(only(p7, 'bat', 'u', 'n', 'rl', 'l0', 'r1'), 1),
        async (show) => show(unwired(p7, 'u:out', 'n:clk'), 1),
        async (show) => show(p7, 15, true),
      ],
      challenge: challengeRun('w4-p7'),
    },
    'w4-p8': {
      steps: [
        async (show) => show(only(p8, 'bat', 'u'), 1),
        async (show) => show(only(p8, 'bat', 'u', 'rl', 'led'), 1),
        async (show) => {
          const timer = only(p8, 'bat', 'u', 'rl', 'led', 'rt', 'bt', 'r', 'r2', 'c')
          await show(press(timer, false), 1)
          await show(press(timer, true), 0.3)
          await show(press(timer, false), 5, true)
        },
        async (show) => {
          await show(p8, 1)
          // START alone, as the text says: CATCH is left for the challenge.
          await show(reaction({ startPressed: true }), 0.2)
          await show(p8, 5, true)
        },
      ],
      challenge: async (show) => {
        await show(p8, 1)
        await show(reaction({ startPressed: true }), 0.2)
        await show(p8, 0.3)
        await show(reaction({ catchPressed: true }), 1.5, true)
      },
    },
  }
})()

describe('World 4 played through the real player', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  for (const project of WORLD_4) {
    it(`${project.id}: every step and the challenge, as the text and the last hint say`, async () => {
      const play = PLAYS[project.id]!
      expect(play.steps).toHaveLength(project.guided.length)
      const store = fakeStore()
      const scope = effectScope()
      const player = scope.run(() => createProjectPlayer({ project, store, record: vi.fn() }))!
      player.start()
      const bench = new Bench(async (result, net, t, flicker) => {
        player.onResult(result, net, t, flicker)
        await vi.advanceTimersByTimeAsync(FRAME_S * 1000)
      }, () => toRaw(store.netlist))
      let last: CircuitDoc = { parts: [], wires: [] }
      const metAt: number[] = []
      const phaseAndStep = () => `${player.phase.value}:${player.step.value}`
      const play$ = async (move: Move) => {
        const before = phaseAndStep()
        await move(async (doc, seconds, until) => {
          last = doc
          store.doc = structuredClone(doc)
          await bench.show(doc, seconds, until ? () => phaseAndStep() !== before : undefined)
        })
        // A step is met only after the check has held for HOLD_MS: let it settle.
        await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
      }
      /** The previous circuit, left running: it does not meet the step that has just started. */
      const idle = async () => {
        const before = phaseAndStep()
        await bench.show(last, 3)
        await vi.advanceTimersByTimeAsync(HOLD_MS * 3)
        expect(phaseAndStep(), `${project.id}: nothing is met before the kid does anything`).toBe(before)
      }

      for (const [i, move] of play.steps.entries()) {
        expect(player.phase.value, `${project.id} step ${i}`).toBe('guided')
        expect(player.step.value).toBe(i)
        if (i > 0) await idle()
        const t0 = bench.t
        await play$(move)
        metAt.push(bench.t - t0)
        if (i + 1 < play.steps.length) expect(player.step.value, `${project.id} step ${i} done`).toBe(i + 1)
      }
      expect(player.phase.value).toBe('challenge')
      await idle()
      expect(player.phase.value, `${project.id}: the guided build alone does not meet the challenge`).toBe('challenge')
      await play$(play.challenge)
      expect(player.phase.value, `${project.id} challenge`).toBe('done')
      scope.stop()
    })
  }
})

describe('World 4 circuits judged by their challenge checks alone', () => {
  const challengeCheck = (id: string) => WORLD_4.find((p) => p.id === id)!.challenge.check as TimeCheck | Extract<Check, { type: 'lit' }>
  /** The guided build, run. w4-p8's is the whole game (its challenge is to play it, not to change it), so a run without a catch: START alone. */
  const guidedRun = (id: string): Array<[CircuitDoc, number]> => (id === 'w4-p8' ? [[reaction(), 1], [reaction({ startPressed: true }), 0.2], [reaction(), 6]] : RUNS[id]!(GUIDED_BUILDS_4[id]!()))

  for (const project of WORLD_4) {
    const id = project.id
    it(`${id}: the last hint's edit meets the challenge, and the guided build does not`, async () => {
      expect(project.challenge.hints[2].es).toBe(LAST_HINT_EDITS_4[id]!.quote)
      expect(await judgeRun(challengeCheck(id), RUNS[id]!(afterLastHint4(id)))).toBe(true)
      expect(await judgeRun(challengeCheck(id), guidedRun(id))).toBe(false)
    })

    it(`${id}: meets the challenge from every bench and every choice the last hint leaves open`, async () => {
      const paths = HINT_PATHS_4[id]!()
      expect(paths.length).toBeGreaterThanOrEqual(2)
      for (const { name, before, edit } of paths) {
        const doc = edit4(before, edit)
        expect(await judgeRun(challengeCheck(id), RUNS[id]!(doc)), name).toBe(true)
      }
    })

    it(`${id}: nothing it builds pops, in any state of its button or switch`, () => {
      // Many paths end in the same circuit (w4-p8's all do, and its two buttons double the states): each is run once.
      const same = (d: CircuitDoc) => JSON.stringify([d.parts.map((p) => JSON.stringify(p)).sort(), d.wires.map((w) => [w.from, w.to].sort().join()).sort()])
      const docs = [GUIDED_BUILDS_4[id]!(), afterLastHint4(id), ...HINT_PATHS_4[id]!().map((p) => edit4(p.before, p.edit))]
      for (const doc of new Map(docs.map((d) => [same(d), d])).values()) expect(dangers4(doc)).toEqual([])
    })
  }
})

describe('w4-p5 with a bigger capacitor instead of four resistors', () => {
  const challenge = WORLD_4.find((p) => p.id === 'w4-p5')!.challenge.check as TimeCheck
  const tap = (doc: CircuitDoc, seconds: number) => [
    [setParams(doc, 'bt', { closed: false }), 1], [setParams(doc, 'bt', { closed: true }), seconds], [setParams(doc, 'bt', { closed: false }), 9],
  ] as Array<[CircuitDoc, number]>
  it('one 10 kΩ with 470 µF passes after a 0.1 s tap, a 0.3 s press and a 1 s press', async () => {
    for (const seconds of [0.1, 0.3, 1]) expect(await judgeRun(challenge, tap(oneShot(false, 1, 470e-6), seconds)), `${seconds} s`).toBe(true)
  })
  it('the guided circuit (10 kΩ, 100 µF) still fails, however quick the tap', async () => {
    for (const seconds of [0.1, 0.3]) expect(await judgeRun(challenge, tap(oneShot(false, 1, 100e-6), seconds)), `${seconds} s`).toBe(false)
  })
})

describe('World 4 wrong wirings never count as a blink (the engine says the 555 flickers)', () => {
  const check = (id: string, step?: number) => (step === undefined ? WORLD_4.find((p) => p.id === id)!.challenge.check : WORLD_4.find((p) => p.id === id)!.guided[step]!.check) as TimeCheck
  const noCap = (doc: CircuitDoc): CircuitDoc => ({ parts: doc.parts.filter((p) => p.id !== 'c'), wires: doc.wires.filter((x) => !x.from.startsWith('c:') && !x.to.startsWith('c:')) })

  it('w4-p2: no capacitor, or a 1 nF one, passes neither the guided step nor the challenge', async () => {
    for (const doc of [noCap(blinker()), blinker(1e-9), blinker(1e-6)]) {
      expect(await judgeRun(check('w4-p2', 3), [[doc, 12]])).toBe(false)
      expect(await judgeRun(check('w4-p2'), [[doc, 12]])).toBe(false)
    }
  })
  it('w4-p3: 1 kΩ, 330 Ω and 10 µF (about 87 Hz) passes neither the guided step nor the challenge', async () => {
    const doc = astable({ r1: 1000, r2: 330, farads: 10e-6, load: 'buzzer' })
    expect(await judgeRun(check('w4-p3', 3), [[doc, 12]])).toBe(false)
    expect(await judgeRun(check('w4-p3'), [[doc, 12]])).toBe(false)
  })
  it('the legitimate rates still pass: p2 at 6.5 Hz, p3 at 3.03 Hz, p4 at 3.14 and 1.05 Hz', async () => {
    expect(await judgeRun(check('w4-p2'), [[blinker(10e-6), 12]])).toBe(true)
    expect(await judgeRun(check('w4-p3', 3), [[siren(), 12]])).toBe(true)
    expect(await judgeRun(check('w4-p4', 4), [[setParams(metronome(), 'k', { position: 0.05 }), 12]])).toBe(true)
    expect(await judgeRun(check('w4-p4', 3), [[metronome(0.5), 12]])).toBe(true)
  })
  // The wave is regular only in the engine: a frame that is longer than a low phase shows it in bursts.
  it('w4-p4: the knob at its left end (a true 3.9 Hz with a low phase shorter than a frame) passes neither the challenge nor a band', async () => {
    for (const position of [0, 0.01, 0.02]) {
      const doc = metronome(position)
      for (const c of [check('w4-p4'), check('w4-p4', 3), check('w4-p4', 4)]) expect(await judgeRun(c, [[doc, 20]]), `knob ${position}`).toBe(false)
    }
  })
  it('w4-p4: knob 0.2 (a regular 1.9 Hz) still passes the challenge', async () => {
    expect(await judgeRun(check('w4-p4'), [[metronome(0.2), 20]])).toBe(true)
  })
  it('w4-p3 and w4-p4: 10 kΩ, 1 kΩ and 10 µF (a true ~12 Hz that aliases into bursts) passes none of their checks', async () => {
    const buzz = astable({ r1: 10000, r2: 1000, farads: 10e-6, load: 'buzzer' })
    const led = astable({ r1: 10000, r2: 1000, farads: 10e-6, load: 'led' })
    expect(await judgeRun(check('w4-p3', 3), [[buzz, 20]])).toBe(false)
    expect(await judgeRun(check('w4-p3'), [[buzz, 20]])).toBe(false)
    expect(await judgeRun(check('w4-p4'), [[led, 20]])).toBe(false)
  })
  // KNOWN LIMIT, recorded as it is today: 100 µF at knob 0.05 is a ~30 Hz oscillation that flips only about twice per
  // frame, which is as many as a real blinker does, so the engine cannot call it a flicker and it aliases into a "blink".
  it('w4-p4: 100 µF at knob 0.05 (about 30 Hz) is NOT caught: it passes the challenge band today', async () => {
    const doc = setParams(astable({ r1: 330, r2: 'knob', farads: 100e-6, load: 'led' }), 'k', { position: 0.05 })
    expect(await judgeRun(check('w4-p4'), [[doc, 12]])).toBe(true) // flip this to false when the ghost is closed
  })
})

describe('a capacitor taken from the tray, with the real value button', () => {
  /** Places the project's tray capacitor on a real workbench store and taps its value button until it reads `want`: the farads it ends at and the taps it took. */
  function fromTray(id: string, tray: 'tray' | 'challenge', want: number): { farads: number; taps: number } {
    setActivePinia(createPinia())
    const store = useWorkbenchStore()
    const project = WORLD_4.find((p) => p.id === id)!
    const item = (tray === 'tray' ? project.tray : project.challenge.tray).find((i) => i.kind === 'capacitor')!
    const part = store.addPart(item.kind, 0, 0, item.params)
    let taps = 0
    while (store.partsById.get(part)!.params.farads !== want && taps < 5) { store.cycleValue(part); taps++ }
    return { farads: store.partsById.get(part)!.params.farads!, taps }
  }
  const capOf = (doc: CircuitDoc, farads: number) => setParams(doc, 'c', { farads })
  const checkOf = (id: string, step?: number) => (step === undefined ? WORLD_4.find((p) => p.id === id)!.challenge.check : WORLD_4.find((p) => p.id === id)!.guided[step]!.check) as TimeCheck

  it('w4-p1, w4-p3 and w4-p4 come out of the tray at the size their steps need, with no tap', async () => {
    expect(fromTray('w4-p1', 'tray', 1000e-6)).toEqual({ farads: 1000e-6, taps: 0 })
    expect(fromTray('w4-p1', 'challenge', 1000e-6)).toEqual({ farads: 1000e-6, taps: 0 })
    expect(fromTray('w4-p3', 'tray', 470e-6)).toEqual({ farads: 470e-6, taps: 0 })
    expect(fromTray('w4-p3', 'challenge', 470e-6)).toEqual({ farads: 470e-6, taps: 0 })
    expect(fromTray('w4-p4', 'tray', 1000e-6)).toEqual({ farads: 1000e-6, taps: 0 })
    expect(fromTray('w4-p4', 'challenge', 1000e-6)).toEqual({ farads: 1000e-6, taps: 0 })
    // And those circuits, built with the tray's capacitor, do what the steps say.
    expect(await judgeRun(checkOf('w4-p3', 3), [[capOf(siren(), fromTray('w4-p3', 'tray', 470e-6).farads), 12]])).toBe(true)
    expect(await judgeRun(checkOf('w4-p4', 3), [[capOf(metronome(0.5), fromTray('w4-p4', 'tray', 1000e-6).farads), 12]])).toBe(true)
  })
  it('w4-p1: the tray capacitor lights the LED long enough for the charging step, and holds it for the challenge', async () => {
    const farads = fromTray('w4-p1', 'tray', 1000e-6).farads
    vi.useFakeTimers()
    const store = fakeStore()
    const scope = effectScope()
    const player = scope.run(() => createProjectPlayer({ project: WORLD_4[0]!, store, record: vi.fn() }))!
    player.start()
    const bench = new Bench(async (result, net, t, flicker) => { player.onResult(result, net, t, flicker); await vi.advanceTimersByTimeAsync(FRAME_S * 1000) }, () => toRaw(store.netlist))
    store.doc = structuredClone({ parts: [capOf(chargeLed(), farads).parts.find((p) => p.id === 'c')!], wires: [] })
    await bench.show(store.doc, 1)
    store.doc = structuredClone(capOf(chargeLed(), farads))
    await bench.show(store.doc, 6, () => player.step.value === 2)
    expect(player.step.value).toBe(2)
    vi.useRealTimers()
    scope.stop()
    expect(await judgeRun(checkOf('w4-p1'), RUNS['w4-p1']!(capOf(afterLastHint4('w4-p1'), farads)))).toBe(true)
  })
  it('w4-p2: the challenge size is a few taps from the tray, and the circuit with it passes', async () => {
    const { farads, taps } = fromTray('w4-p2', 'challenge', 10e-6)
    expect(farads).toBe(10e-6)
    expect(taps).toBeGreaterThan(0)
    expect(await judgeRun(checkOf('w4-p2'), [[capOf(blinker(), farads), 12]])).toBe(true)
    expect(fromTray('w4-p2', 'tray', 100e-6).taps).toBe(0)
  })
  it('w4-p7: the 10 µF its steps name comes out of the tray with no tap, and its chase passes', async () => {
    expect(fromTray('w4-p7', 'tray', 10e-6)).toEqual({ farads: 10e-6, taps: 0 })
    const { farads } = fromTray('w4-p7', 'challenge', 10e-6)
    expect(await judgeRun(checkOf('w4-p7'), [[setParams(chaser(), 'c', { farads }), 12]])).toBe(true)
  })
  it('w4-p8: the 100 µF its game is timed for comes out of both trays with no tap', () => {
    for (const tray of ['tray', 'challenge'] as const) expect(fromTray('w4-p8', tray, 100e-6)).toEqual({ farads: 100e-6, taps: 0 })
  })
  it('w4-p5: the 470 µF of the last hint is a tap from the tray, and the circuit with it passes', async () => {
    const { farads, taps } = fromTray('w4-p5', 'challenge', 470e-6)
    expect(farads).toBe(470e-6)
    expect(taps).toBeGreaterThan(0)
    const doc = capOf(oneShot(false, 1, 100e-6), farads)
    expect(await judgeRun(checkOf('w4-p5'), RUNS['w4-p5']!(doc))).toBe(true)
  })
})

describe('w4-p6 and w4-p7: the counter projects', () => {
  const check = (id: string, step?: number) => (step === undefined ? WORLD_4.find((p) => p.id === id)!.challenge.check : WORLD_4.find((p) => p.id === id)!.guided[step]!.check) as TimeCheck
  /** Steps per second of the counter: changes of its count over `seconds`, after the 555's first (longer) cycle. */
  function rate(doc: CircuitDoc, seconds: number): number {
    const net = toNetlist(doc, {})
    const tr = new Transient(net)
    const at: number[] = []
    let last: unknown
    for (let k = 0; k < Math.round(seconds / FRAME_S); k++) {
      const r = tr.advance(FRAME_S)
      if (!r.result.ok) continue
      const out = r.result.parts.n?.out
      if (out !== last) { at.push(r.t); last = out }
    }
    const steady = at.slice(2)
    return (steady.length - 1) / (steady.at(-1)! - steady[0]!)
  }

  it('w4-p6: eight presses pass, four do not, RST tied to VCC never passes, and an unwired RST still counts', async () => {
    expect(await judgeRun(check('w4-p6'), presses(countBench(3), 8))).toBe(true)
    expect(await judgeRun(check('w4-p6'), presses(countBench(3), 4))).toBe(false)
    expect(await judgeRun(check('w4-p6'), presses(countBench(3, false, 'vcc'), 12))).toBe(false)
    // RST left unwired still counts (the model reads it low), though the step wires it to the −.
    expect(await judgeRun(check('w4-p6'), presses(countBench(3, false, 'open'), 8))).toBe(true)
    // Its guided step (the light leaves Q0 and comes back) needs all six presses.
    expect(await judgeRun(check('w4-p6', 2), presses(countBench(1), 5))).toBe(false)
    expect(await judgeRun(check('w4-p6', 2), presses(countBench(1), 6))).toBe(true)
  })

  it('w4-p7: the chase steps at 1.5 to 4 Hz (2.3 Hz measured)', () => {
    const hz = rate(chaser(), 12)
    expect(hz).toBeGreaterThan(1.5)
    expect(hz).toBeLessThan(4)
    console.log(`w4-p7 chase: ${hz.toFixed(2)} Hz`)
  })

  it('w4-p7 without Q5 tied to RST still passes: the count runs 0 to 5, Q5 has no LED, so one step a lap is dark', async () => {
    expect(await judgeRun(check('w4-p7'), [[chaser({ loop: false }), 12]])).toBe(true)
  })

  it('w4-p7: four LEDs are not enough, however long it runs', async () => {
    expect(await judgeRun(check('w4-p7'), [[chaser({ leds: 4 }), 20]])).toBe(false)
  })

  it('w4-p7 with 100 µF (about 0.23 Hz) still passes, slowly, and with 1 µF (about 21 Hz) it flickers and never does', async () => {
    expect(await judgeRun(check('w4-p7'), [[chaser({ farads: 100e-6 }), 30]])).toBe(false)
    expect(await judgeRun(check('w4-p7'), [[chaser({ farads: 100e-6 }), 60]])).toBe(true)
    expect(await judgeRun(check('w4-p7'), [[chaser({ farads: 1e-6 }), 20]])).toBe(false)
  })
})

describe('w4-p8: the reaction game, on the real engine', () => {
  const BOTH = { type: 'lit', kind: 'led', count: 2 } as const
  type Moves = Array<{ start?: boolean; catch?: boolean; s: number }>
  const runOf = (moves: Moves, size: { rs?: number; farads?: number } = {}): Array<[CircuitDoc, number]> =>
    moves.map((m) => [reaction({ startPressed: m.start ?? false, catchPressed: m.catch ?? false, ...size }), m.s])
  /** Every frame of a run: its time, whether each light is lit, and whether the challenge check is met at that instant. */
  async function frames(moves: Moves, size?: { rs?: number; farads?: number }) {
    const out: Array<{ t: number; go: boolean; win: boolean; met: boolean }> = []
    let doc!: CircuitDoc
    const bench = new Bench((result, net, t) => {
      const lit = (id: string) => result.ok && derive(net.parts.find((p) => p.id === id)!, result.parts[id]!).lit >= LIT_MIN
      out.push({ t, go: lit('led'), win: lit('lw'), met: evaluate(BOTH, doc, {}, result) })
    })
    for (const [d, seconds] of runOf(moves, size)) { doc = d; await bench.show(d, seconds) }
    return out
  }
  /** Simulated seconds the frames that `pick` chooses add up to. */
  const span = (fs: Awaited<ReturnType<typeof frames>>, pick: (f: { go: boolean; win: boolean; met: boolean }) => boolean) => fs.filter(pick).length * FRAME_S
  const TAP = [{ s: 1 }, { start: true, s: 0.2 }] as Moves

  it('START alone lights only GO, for 2.2 s from the press (1.5 to 4 s), and never meets the goal', async () => {
    const fs = await frames([...TAP, { s: 6 }])
    const on = span(fs, (f) => f.go)
    expect(on).toBeGreaterThan(1.5)
    expect(on).toBeLessThan(4)
    expect(on).toBeCloseTo(2.2, 1)
    expect(fs.some((f) => f.win || f.met)).toBe(false)
    expect(fs.at(-1)!.go).toBe(false)
  })
  it('one 10 kΩ lights GO for only 1.1 s from the press, too short: why the row has two', async () => {
    expect(span(await frames([...TAP, { s: 6 }], { rs: 1 }), (f) => f.go)).toBeLessThan(1.5)
  })
  it('CATCH half a second after START, while GO is on, lights both at the same instant and meets the goal', async () => {
    const fs = await frames([...TAP, { s: 0.3 }, { catch: true, s: 0.7 }, { s: 1 }])
    expect(fs.some((f) => f.go && f.win)).toBe(true)
    for (const f of fs) expect(f.met).toBe(f.go && f.win)
    expect(await judgeRun(BOTH, runOf([...TAP, { s: 0.3 }, { catch: true, s: 0.7 }, { s: 1 }]))).toBe(true)
  })
  it('CATCH after GO has gone off lights nothing', async () => {
    const fs = await frames([...TAP, { s: 5 }, { catch: true, s: 3 }])
    expect(fs.some((f) => f.win || f.met)).toBe(false)
  })
  it('CATCH held with START never pressed lights nothing', async () => {
    const fs = await frames([{ s: 1 }, { catch: true, s: 8 }])
    expect(fs.some((f) => f.go || f.win || f.met)).toBe(false)
  })
  it('START again in the middle of GO neither lights WIN nor ends or stretches GO', async () => {
    const again = await frames([...TAP, { s: 0.8 }, { start: true, s: 0.2 }, { s: 5 }])
    expect(again.some((f) => f.win || f.met)).toBe(false)
    expect(span(again, (f) => f.go)).toBeCloseTo(2.2, 1)
  })

  // ---- the same game through the real player ----
  const p8 = () => WORLD_4.find((p) => p.id === 'w4-p8')!
  /** Plays runs on the real player, one after another, and answers its phase after each. `project` starts it where the test needs it. */
  async function phases(project: Project, runs: Moves[]): Promise<string[]> {
    vi.useFakeTimers()
    const store = fakeStore()
    const scope = effectScope()
    try {
      const player = scope.run(() => createProjectPlayer({ project, store, record: vi.fn() }))!
      player.start()
      const bench = new Bench(async (result, net, t, flicker) => {
        player.onResult(result, net, t, flicker)
        await vi.advanceTimersByTimeAsync(FRAME_S * 1000)
      }, () => toRaw(store.netlist))
      const out: string[] = []
      for (const moves of runs) {
        for (const [doc, seconds] of runOf(moves)) { store.doc = structuredClone(doc); await bench.show(doc, seconds) }
        out.push(player.phase.value)
      }
      return out
    } finally {
      scope.stop()
      vi.useRealTimers()
    }
  }
  /** The project with the guided part cut to one step any build meets, so the first second of a run brings its challenge. */
  const straight = (): Project => ({ ...p8(), guided: [{ ...p8().guided[0]!, check: { type: 'hasPart', kind: 'battery' } }] })
  const IDLE: Moves = [{ s: 2 }]

  it('the player passes the challenge on a catch in time', async () => {
    expect(await phases(straight(), [IDLE, [...TAP, { s: 0.3 }, { catch: true, s: 0.7 }]])).toEqual(['challenge', 'done'])
  })
  it('the player does not pass it on START alone, on CATCH alone, or on a catch after GO is off, and still passes a good try after them', async () => {
    const runs: Moves[] = [IDLE, [...TAP, { s: 5 }], [{ catch: true, s: 8 }], [...TAP, { s: 5 }, { catch: true, s: 3 }], [...TAP, { s: 0.3 }, { catch: true, s: 0.7 }]]
    expect(await phases(straight(), runs)).toEqual(['challenge', 'challenge', 'challenge', 'challenge', 'done'])
  })
  it('START again in the middle of GO passes nothing by itself, and a catch right after it still counts', async () => {
    const again: Moves = [...TAP, { s: 0.6 }, { start: true, s: 0.2 }]
    expect(await phases(straight(), [IDLE, [...again, { s: 5 }], [...again, { s: 0.2 }, { catch: true, s: 0.7 }]])).toEqual(['challenge', 'challenge', 'done'])
  })
  it('both lights must stay lit HOLD_MS: a 0.2 s tap on CATCH is too short, and so is a catch in GO’s last half second (the text says to hold it)', async () => {
    expect(await phases(straight(), [IDLE, [...TAP, { s: 0.3 }, { catch: true, s: 0.2 }, { s: 5 }], [...TAP, { s: 1.6 }, { catch: true, s: 3 }]])).toEqual(['challenge', 'challenge', 'challenge'])
  })
  it('CATCH held from before START passes too: a legal circuit, by design', async () => {
    expect(await phases(straight(), [IDLE, [{ catch: true, s: 1 }, { start: true, catch: true, s: 0.2 }, { catch: true, s: 1 }]])).toEqual(['challenge', 'done'])
  })
  it('a held catch on the last step leaves the challenge open, whenever it starts, and a second START and catch then passes', async () => {
    const last = (): Project => ({ ...p8(), guided: p8().guided.slice(-1) })
    const held = (after: number): Moves => [...TAP, { s: after }, { catch: true, s: 6 }]
    const second: Moves = [{ s: 1 }, { start: true, s: 0.2 }, { s: 0.3 }, { catch: true, s: 0.7 }]
    for (const after of [0.1, 0.3, 0.5, 0.7, 1.2]) expect(await phases(last(), [held(after), second]), `CATCH ${after} s after START`).toEqual(['challenge', 'done'])
    // CATCH down before START, and never let go.
    expect(await phases(last(), [[{ catch: true, s: 1 }, { start: true, catch: true, s: 0.2 }, { catch: true, s: 6 }], second])).toEqual(['challenge', 'done'])
  })
  it('the last step is met by START alone, once the light has gone out, and leaves the challenge open', async () => {
    const last = (): Project => ({ ...p8(), guided: p8().guided.slice(-1) })
    expect(await phases(last(), [[...TAP, { s: 1.8 }]])).toEqual(['guided'])
    expect(await phases(last(), [[...TAP, { s: 5 }]])).toEqual(['challenge'])
  })
  it('the challenge has no release to time: CATCH held 0.6 s or more passes, let go before the light goes out, just after, or never', async () => {
    for (const s of [0.6, 1, 1.6, 1.8, 2, 2.2, 5]) {
      expect(await phases(straight(), [IDLE, [...TAP, { s: 0.3 }, { catch: true, s }, { s: 0.2 }]]), `held ${s} s`).toEqual(['challenge', 'done'])
    }
  })
  it('the last step is still open while both lights are on: it is met only once GO has gone off', async () => {
    const last = (): Project => ({ ...p8(), guided: p8().guided.slice(-1) })
    expect(await phases(last(), [[...TAP, { s: 0.3 }, { catch: true, s: 1.4 }]])).toEqual(['guided'])
    expect(await phases(last(), [[...TAP, { s: 0.3 }, { catch: true, s: 3.4 }]])).toEqual(['challenge'])
  })
})
