import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { createProjectPlayer, HOLD_MS, HINT_MS, NUDGE_MS, type PlayerEvent, type PlayerStore } from '../../composables/useProjectPlayer'
import { WORLD_1 } from '../../content/world-1'
import { FREE_PLAY_TRAY } from '../../content/parts'
import { toNetlist } from '../../lib/circuit/doc'
import { solve } from '../../engine/solve'
import type { CircuitDoc, TrayItem } from '../../lib/circuit/doc'
import type { Check, Project } from '../../content/schema'
import { SOLUTIONS_2, switchedMotor } from './fixtures/world2-docs'
import { npnMotor, transistorLed } from './fixtures/world3-docs'
import { bat, loop, part } from './fixtures/world1-docs'
import { fakeStore } from './fixtures/fake-player-store'

const p1 = WORLD_1.find((p) => p.id === 'w1-p1')!
const p2 = WORLD_1.find((p) => p.id === 'w1-p2')!
const p4 = WORLD_1.find((p) => p.id === 'w1-p4')!

const litLoop: CircuitDoc = {
  parts: [
    { id: 'bat', kind: 'battery', x: 200, y: 300, rotation: 0, params: { voltage: 3 } },
    { id: 'lamp', kind: 'lamp', x: 600, y: 300, rotation: 0, params: {} },
  ],
  wires: [{ id: 'w1', from: 'bat:a', to: 'lamp:a' }, { id: 'w2', from: 'lamp:b', to: 'bat:b' }],
}

function setup(project = p1, evaluate?: (c: Check, d: CircuitDoc, h: PlayerStore['health']) => boolean) {
  const store = fakeStore()
  const record = vi.fn()
  const events: string[] = []
  const scope = effectScope()
  const player = scope.run(() => createProjectPlayer({
    project, store, record, evaluate,
    onEvent: (e) => events.push(e.type === 'nudge' ? `nudge:${e.control}` : e.type),
  }))!
  return { store, record, events, player, scope }
}

describe('useProjectPlayer', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('starts in intro, and start() loads an empty doc and enters guided step 0', () => {
    const { store, player } = setup()
    store.loadDoc(litLoop)
    expect(player.phase.value).toBe('intro')
    player.start()
    expect(player.phase.value).toBe('guided')
    expect(player.step.value).toBe(0)
    expect(store.doc.parts).toHaveLength(0)
  })

  it('counts a goal as met only after it holds for 500 ms continuously', async () => {
    let ok = false
    const { player } = setup(p1, () => ok)
    player.start()
    ok = true
    player.check()
    await vi.advanceTimersByTimeAsync(400)
    ok = false
    player.check()
    await vi.advanceTimersByTimeAsync(400)
    expect(player.step.value).toBe(0)
    ok = true
    player.check()
    await vi.advanceTimersByTimeAsync(HOLD_MS - 1)
    expect(player.step.value).toBe(0)
    player.check() // still true: the timer keeps running, it does not restart
    await vi.advanceTimersByTimeAsync(1)
    expect(player.step.value).toBe(1)
  })

  it('re-evaluates when part health changes (popped goals) without a new result', async () => {
    const { store, player } = setup(p4)
    player.start()
    store.doc = structuredClone({
      parts: [
        { id: 'bat', kind: 'battery', x: 0, y: 0, rotation: 0, params: { voltage: 9 } },
        { id: 'led', kind: 'led', x: 300, y: 0, rotation: 0, params: { color: 'red' } },
      ],
      wires: [],
    } as CircuitDoc)
    player.check()
    await vi.advanceTimersByTimeAsync(HOLD_MS * 3)
    expect(player.step.value).toBe(2)
    store.health = { led: { overloadedMs: 0, popped: true } }
    await nextTick()
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(player.phase.value).toBe('challenge')
  })

  it('entering the challenge keeps the circuit, repairs popped parts and records 1 star', async () => {
    let ok = true
    const { store, player, record } = setup(p1, () => ok)
    player.start()
    store.doc = structuredClone(litLoop)
    store.health = { lamp: { overloadedMs: 0, popped: true } }
    for (let i = 0; i < p1.guided.length; i++) {
      player.check()
      await vi.advanceTimersByTimeAsync(HOLD_MS)
    }
    ok = false
    expect(player.phase.value).toBe('challenge')
    expect(store.doc.parts).toHaveLength(2)
    expect(store.health.lamp?.popped).toBe(false)
    expect(record).toHaveBeenCalledWith(1, 0)
  })

  it('w1-p4: the LED popped on purpose enters the challenge unwired and fresh; other popped parts are repaired in place', async () => {
    const { store, player } = setup(p4, () => true)
    player.start()
    store.doc = {
      parts: [
        { id: 'bat', kind: 'battery', x: 200, y: 300, rotation: 0, params: { voltage: 9 } },
        { id: 'led', kind: 'led', x: 600, y: 300, rotation: 0, params: { color: 'red' } },
        { id: 'lamp', kind: 'lamp', x: 600, y: 500, rotation: 0, params: {} },
      ],
      wires: [{ id: 'w1', from: 'bat:a', to: 'led:a' }, { id: 'w2', from: 'led:b', to: 'bat:b' }, { id: 'w3', from: 'bat:a', to: 'lamp:a' }],
    }
    store.health = { led: { overloadedMs: 0, popped: true }, lamp: { overloadedMs: 0, popped: true } }
    for (let i = 0; i < p4.guided.length && player.phase.value === 'guided'; i++) {
      player.check()
      await vi.advanceTimersByTimeAsync(HOLD_MS)
    }
    expect(player.phase.value).toBe('challenge')
    expect(store.doc.parts.map((p) => p.id)).toEqual(['bat', 'led', 'lamp'])
    expect(store.doc.wires.map((w) => w.id)).toEqual(['w3'])
    expect(store.health.led).toBeUndefined()
    expect(store.health.lamp?.popped).toBe(false)
  })

  it('unlocks hint n after 40 s × n in the challenge, and stops once the goal is met', async () => {
    let ok = true
    const { player, record } = setup(p1, () => ok)
    player.start()
    for (let i = 0; i < p1.guided.length; i++) { player.check(); await vi.advanceTimersByTimeAsync(HOLD_MS) }
    ok = false
    player.check()
    await vi.advanceTimersByTimeAsync(HINT_MS - 1)
    expect(player.hintsShown.value).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(player.hintsShown.value).toBe(1)
    await vi.advanceTimersByTimeAsync(HINT_MS)
    expect(player.hintsShown.value).toBe(2)
    ok = true
    player.check()
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(player.phase.value).toBe('done')
    expect(player.stars.value).toBe(2)
    expect(record).toHaveBeenLastCalledWith(2, 2)
    await vi.advanceTimersByTimeAsync(HINT_MS * 3)
    expect(player.hintsShown.value).toBe(2)
  })

  it('gives 3 stars with at most one hint', async () => {
    let ok = true
    const { player, record } = setup(p1, () => ok)
    player.start()
    for (let i = 0; i < p1.guided.length; i++) { player.check(); await vi.advanceTimersByTimeAsync(HOLD_MS) }
    ok = false
    player.check()
    await vi.advanceTimersByTimeAsync(HINT_MS)
    ok = true
    player.check()
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(player.stars.value).toBe(3)
    expect(record).toHaveBeenLastCalledWith(3, 1)
  })

  it('fires firstLight once per run when a light first glows', () => {
    const { store, player, events } = setup()
    player.start()
    store.doc = structuredClone(litLoop)
    const res = solve(store.netlist)
    player.onResult(res)
    player.onResult(res)
    expect(events.filter((e) => e === 'firstLight')).toHaveLength(1)
    player.replay()
    store.doc = structuredClone(litLoop)
    player.onResult(solve(store.netlist))
    expect(events.filter((e) => e === 'firstLight')).toHaveLength(2)
  })

  it('replay loads an empty doc and restarts guided', async () => {
    const { store, player } = setup(p1, () => true)
    player.start()
    for (let i = 0; i < p1.guided.length + 1; i++) { player.check(); await vi.advanceTimersByTimeAsync(HOLD_MS) }
    expect(player.phase.value).toBe('done')
    store.doc = structuredClone(litLoop)
    player.replay()
    expect(player.phase.value).toBe('guided')
    expect(player.step.value).toBe(0)
    expect(player.hintsShown.value).toBe(0)
    expect(store.doc.parts).toHaveLength(0)
  })

  it('highlights the guided step part, and in the challenge the new or goal part once a hint shows', async () => {
    const p5 = WORLD_1.find((p) => p.id === 'w1-p5')!
    let ok = true
    const { player } = setup(p5, () => ok)
    player.start()
    expect(player.highlight.value).toEqual([]) // p5 step 1 has no highlight
    player.check(); await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(player.highlight.value).toEqual([2]) // the resistor
    for (let i = 1; i < p5.guided.length; i++) { player.check(); await vi.advanceTimersByTimeAsync(HOLD_MS) }
    ok = false
    player.check()
    expect(player.phase.value).toBe('challenge')
    expect(player.highlight.value).toEqual([])
    await vi.advanceTimersByTimeAsync(HINT_MS)
    expect(player.highlight.value).toEqual([3]) // the 1 kΩ resistor, new in the challenge tray
  })

  it('switches the tray to every World 1 part once the challenge is met, and keeps the circuit', async () => {
    let ok = true
    const { store, player } = setup(p1, () => ok)
    player.start()
    expect(player.tray.value).toEqual(p1.tray)
    for (let i = 0; i < p1.guided.length; i++) { player.check(); await vi.advanceTimersByTimeAsync(HOLD_MS) }
    expect(player.tray.value).toEqual(p1.challenge.tray)
    store.doc = structuredClone(litLoop)
    player.check()
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(player.phase.value).toBe('done')
    expect(player.tray.value).toEqual(FREE_PLAY_TRAY)
    expect(store.doc.parts).toHaveLength(2)
    ok = false
  })

  it('records the challenge stars once, even if the circuit keeps meeting the goal in free play', async () => {
    const { player, record } = setup(p1, () => true)
    player.start()
    for (let i = 0; i < p1.guided.length + 1; i++) { player.check(); await vi.advanceTimersByTimeAsync(HOLD_MS) }
    expect(player.phase.value).toBe('done')
    const calls = record.mock.calls.length
    for (let i = 0; i < 5; i++) { player.check(); await vi.advanceTimersByTimeAsync(HOLD_MS) }
    expect(record.mock.calls.length).toBe(calls)
  })
})

describe('useProjectPlayer: the kid tests switches and buttons', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  /** p2 guided build: battery → switch → lamp → battery, switch as given. */
  const switchLoop = (closed: boolean): CircuitDoc => ({
    parts: [
      { id: 'bat', kind: 'battery', x: 200, y: 300, rotation: 0, params: { voltage: 3 } },
      { id: 'sw', kind: 'switch', x: 400, y: 300, rotation: 0, params: { closed } },
      { id: 'lamp', kind: 'lamp', x: 600, y: 300, rotation: 0, params: {} },
    ],
    wires: [{ id: 'w1', from: 'bat:a', to: 'sw:a' }, { id: 'w2', from: 'sw:b', to: 'lamp:a' }, { id: 'w3', from: 'lamp:b', to: 'bat:b' }],
  })
  /** Put the doc on the store and feed the player the real solve result, like the workbench does. */
  function show(s: ReturnType<typeof setup>, doc: CircuitDoc) {
    s.store.doc = structuredClone(doc)
    s.player.onResult(solve(s.store.netlist))
  }
  async function toLastStep(s: ReturnType<typeof setup>) {
    s.player.start()
    show(s, { parts: switchLoop(false).parts, wires: [] })
    await vi.advanceTimersByTimeAsync(HOLD_MS * 3)
    expect(s.player.step.value).toBe(2)
  }

  it('a wired switch the kid never touched does not complete the step', async () => {
    const s = setup(p2)
    await toLastStep(s)
    show(s, switchLoop(false))
    await vi.advanceTimersByTimeAsync(HOLD_MS * 4)
    expect(s.player.step.value).toBe(2)
    expect(s.player.phase.value).toBe('guided')
  })

  it('completes once the kid has seen the lamp on and off, then the 500 ms hold applies', async () => {
    const s = setup(p2)
    await toLastStep(s)
    show(s, switchLoop(false))
    show(s, switchLoop(true))
    await vi.advanceTimersByTimeAsync(HOLD_MS - 1)
    expect(s.player.phase.value).toBe('guided')
    await vi.advanceTimersByTimeAsync(1)
    expect(s.player.phase.value).toBe('challenge')
  })

  it('forgets what it saw when the circuit breaks', async () => {
    const s = setup(p2)
    await toLastStep(s)
    show(s, switchLoop(true))
    show(s, { ...switchLoop(false), wires: switchLoop(false).wires.slice(1) }) // broken: lamp off, but not a valid circuit
    show(s, switchLoop(false))
    await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
    expect(s.player.phase.value).toBe('guided')
    show(s, switchLoop(true))
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(s.player.phase.value).toBe('challenge')
  })

  it('nudges once per goal (not a hint) when the circuit is right but untested', async () => {
    const s = setup(p2)
    await toLastStep(s)
    show(s, switchLoop(false))
    await vi.advanceTimersByTimeAsync(NUDGE_MS - 1)
    expect(s.events).not.toContain('nudge:switch')
    await vi.advanceTimersByTimeAsync(1)
    expect(s.events.filter((e) => e === 'nudge:switch')).toHaveLength(1)
    show(s, switchLoop(false))
    await vi.advanceTimersByTimeAsync(NUDGE_MS * 2)
    expect(s.events.filter((e) => e === 'nudge:switch')).toHaveLength(1)
    expect(s.player.hintsShown.value).toBe(0)
  })

  it('no nudge when the kid tests it straight away', async () => {
    const s = setup(p2)
    await toLastStep(s)
    show(s, switchLoop(false))
    show(s, switchLoop(true))
    await vi.advanceTimersByTimeAsync(NUDGE_MS * 2)
    expect(s.events.some((e) => e.startsWith('nudge'))).toBe(false)
  })
})

describe('useProjectPlayer: reusing the simulation result', () => {
  it('passes the latest result to the checks only while it answers the store netlist', async () => {
    const { setActivePinia, createPinia } = await import('pinia')
    const { useWorkbenchStore } = await import('../../stores/workbench')
    setActivePinia(createPinia())
    const store = useWorkbenchStore()
    const seen: Array<unknown> = []
    const scope = effectScope()
    const player = scope.run(() => createProjectPlayer({
      project: p1, store, record: () => {},
      evaluate: (_c, _d, _h, result) => { seen.push(result); return false },
    }))!
    player.start()
    store.loadDoc(litLoop)
    const res = solve(store.netlist)
    player.onResult(res, store.netlist)
    expect(seen.at(-1)).toBe(res)
    // The circuit changed since: the old result must not stand in for it.
    store.setParam('bat', { voltage: 9 })
    player.check()
    expect(seen.at(-1)).toBeUndefined()
    // A result without its netlist is never reused.
    player.onResult(solve(store.netlist))
    expect(seen.at(-1)).toBeUndefined()
    scope.stop()
  })
})

describe('useProjectPlayer: World 2 goals the kid must try out', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const L = { es: 'x', en: 'x' }
  const W2_TRAY: TrayItem[] = [
    { kind: 'battery', params: { voltage: 9 } }, { kind: 'switch' }, { kind: 'button' }, { kind: 'knob', params: { ohms: 50 } },
    { kind: 'motor' }, { kind: 'buzzer' }, { kind: 'lamp' },
  ]
  /** A one-step project: the guided step's goal, then the challenge's. */
  const proj = (guided: Check, challenge: Check = { type: 'hasPart', kind: 'battery', count: 99 }): Project => ({
    id: 'w2-p9', world: 2, order: 9, title: L, intro: L, tray: W2_TRAY,
    guided: [{ text: L, check: guided }],
    challenge: { goal: L, tray: W2_TRAY, check: challenge, hints: [L, L, L] },
    learned: L,
  })
  function setup2(project: Project) {
    const store = fakeStore()
    const events: PlayerEvent[] = []
    const scope = effectScope()
    const player = scope.run(() => createProjectPlayer({ project, store, record: vi.fn(), onEvent: (e) => events.push(e) }))!
    player.start()
    return { store, player, events }
  }
  function show(s: ReturnType<typeof setup2>, doc: CircuitDoc) {
    s.store.doc = structuredClone(doc)
    s.player.onResult(solve(s.store.netlist))
  }
  const set = (doc: CircuitDoc, id: string, params: Record<string, unknown>): CircuitDoc => ({
    ...doc, parts: doc.parts.map((p) => (p.id === id ? { ...p, params: { ...p.params, ...params } } : p)),
  })
  const nudges = (s: ReturnType<typeof setup2>) => s.events.filter((e) => e.type === 'nudge')

  describe('w2-p4: allOf[controls switch motor, spins forward]', () => {
    const fan = proj({ type: 'allOf', checks: [{ type: 'controls', control: 'switch', kind: 'motor' }, { type: 'spins', direction: 'forward' }] })

    it('completes once the kid turns the fan off and on with the switch', async () => {
      const s = setup2(fan)
      show(s, switchedMotor(3, 'forward', false))
      await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
      expect(s.player.phase.value).toBe('guided') // the goal itself is false while the switch is open
      show(s, switchedMotor(3, 'forward', true))
      await vi.advanceTimersByTimeAsync(HOLD_MS - 1)
      expect(s.player.phase.value).toBe('guided')
      await vi.advanceTimersByTimeAsync(1)
      expect(s.player.phase.value).toBe('challenge')
    })

    it('does not complete if the switch was never tried, however long the fan spins', async () => {
      const s = setup2(fan)
      show(s, switchedMotor(3, 'forward', true))
      await vi.advanceTimersByTimeAsync(HOLD_MS * 10)
      expect(s.player.phase.value).toBe('guided')
      show(s, switchedMotor(3, 'forward', false))
      show(s, switchedMotor(3, 'forward', true))
      await vi.advanceTimersByTimeAsync(HOLD_MS)
      expect(s.player.phase.value).toBe('challenge')
    })

    it('a backwards fan tried both ways still is not the goal', async () => {
      const s = setup2(fan)
      show(s, switchedMotor(3, 'backward', false))
      show(s, switchedMotor(3, 'backward', true))
      await vi.advanceTimersByTimeAsync(HOLD_MS * 4)
      expect(s.player.phase.value).toBe('guided')
    })

    it('nudges once with the neutral switch text: the target is a motor', async () => {
      const s = setup2(fan)
      show(s, switchedMotor(3, 'forward', true))
      await vi.advanceTimersByTimeAsync(NUDGE_MS)
      expect(nudges(s)).toEqual([{ type: 'nudge', control: 'switch', kind: 'motor' }])
    })
  })

  it('w2-p3 challenge: a button with a buzzer and a lamp tests both with one press', async () => {
    const bell = proj({ type: 'allOf', checks: [{ type: 'controls', control: 'button', kind: 'buzzer' }, { type: 'controls', control: 'button', kind: 'lamp' }] })
    const s = setup2(bell)
    const doc = SOLUTIONS_2['w2-p3'].challenge()
    show(s, doc)
    await vi.advanceTimersByTimeAsync(HOLD_MS * 4)
    expect(s.player.phase.value).toBe('guided')
    show(s, set(doc, 'btn', { closed: true }))
    show(s, doc)
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(s.player.phase.value).toBe('challenge')
  })

  describe('w2-p6: knob goals need the knob turned', () => {
    const knobOnly = proj({ type: 'knobControls', kind: 'motor' })
    const both = proj({ type: 'allOf', checks: [{ type: 'knobControls', kind: 'motor' }, { type: 'controls', control: 'switch', kind: 'motor' }] })
    const turn = (doc: CircuitDoc, position: number) => set(doc, 'k', { position })

    it('knobControls alone: completes only after the knob has turned half its travel', async () => {
      const s = setup2(knobOnly)
      const doc = SOLUTIONS_2['w2-p6'].guided()
      show(s, turn(doc, 0.5))
      await vi.advanceTimersByTimeAsync(HOLD_MS * 4)
      expect(s.player.phase.value).toBe('guided')
      show(s, turn(doc, 0.8))
      await vi.advanceTimersByTimeAsync(HOLD_MS * 4)
      expect(s.player.phase.value).toBe('guided')
      show(s, turn(doc, 0.3))
      await vi.advanceTimersByTimeAsync(HOLD_MS)
      expect(s.player.phase.value).toBe('challenge')
    })

    it('knobControls alone: a turn seen before the circuit broke does not count', async () => {
      const s = setup2(knobOnly)
      const doc = SOLUTIONS_2['w2-p6'].guided()
      show(s, turn(doc, 0.1))
      show(s, { ...turn(doc, 0.5), wires: doc.wires.slice(1) })
      show(s, turn(doc, 0.6))
      await vi.advanceTimersByTimeAsync(HOLD_MS * 4)
      expect(s.player.phase.value).toBe('guided')
    })

    it('knob and switch: needs the switch tried and the knob turned, in any order', async () => {
      const s = setup2(both)
      const doc = SOLUTIONS_2['w2-p6'].challenge() // switch closed
      show(s, turn(doc, 0.2))
      show(s, set(turn(doc, 0.2), 'sw', { closed: false }))
      show(s, turn(doc, 0.2))
      await vi.advanceTimersByTimeAsync(HOLD_MS * 4)
      expect(s.player.phase.value).toBe('guided') // switch tested, knob not turned
      show(s, set(turn(doc, 0.9), 'sw', { closed: false })) // turning with the motor off doesn't count
      show(s, turn(doc, 0.5))
      await vi.advanceTimersByTimeAsync(HOLD_MS * 4)
      expect(s.player.phase.value).toBe('guided')
      show(s, turn(doc, 0.8))
      await vi.advanceTimersByTimeAsync(HOLD_MS)
      expect(s.player.phase.value).toBe('challenge')
    })

    it('knob and switch: turning alone is not enough', async () => {
      const s = setup2(both)
      const doc = SOLUTIONS_2['w2-p6'].challenge()
      for (const p of [0, 1, 0, 1]) show(s, turn(doc, p))
      await vi.advanceTimersByTimeAsync(HOLD_MS * 4)
      expect(s.player.phase.value).toBe('guided')
    })

    it('nudges once per goal to turn the knob (not a hint)', async () => {
      const s = setup2(knobOnly)
      const doc = SOLUTIONS_2['w2-p6'].guided()
      show(s, doc)
      await vi.advanceTimersByTimeAsync(NUDGE_MS)
      expect(nudges(s)).toEqual([{ type: 'nudge', control: 'knob', kind: 'motor' }])
      show(s, turn(doc, 0.6))
      await vi.advanceTimersByTimeAsync(NUDGE_MS * 2)
      expect(nudges(s)).toHaveLength(1)
      expect(s.player.hintsShown.value).toBe(0)
    })
  })

  it('a lamp switch goal still nudges with the lamp text kind', async () => {
    const s = setup2(proj({ type: 'controls', control: 'switch', kind: 'lamp' }))
    show(s, loop(bat(3), part('sw', 'switch', { closed: false }), part('l1', 'lamp')))
    await vi.advanceTimersByTimeAsync(NUDGE_MS)
    expect(nudges(s)).toEqual([{ type: 'nudge', control: 'switch', kind: 'lamp' }])
  })

  it('fires firstLight when a motor first spins or a buzzer first sounds', () => {
    for (const doc of [loop(bat(3), part('m', 'motor')), loop(bat(9), part('bz', 'buzzer'))]) {
      const s = setup2(proj({ type: 'launched' }))
      show(s, doc)
      expect(s.events.filter((e) => e.type === 'firstLight')).toHaveLength(1)
    }
  })

  it('highlights the motor after a hint when the challenge is launched or spins', async () => {
    for (const challenge of [{ type: 'launched' }, { type: 'spins', direction: 'backward' }] as Check[]) {
      const s = setup2(proj({ type: 'hasPart', kind: 'battery', count: 0 + 1 }, challenge))
      show(s, { parts: [bat(9)], wires: [] })
      await vi.advanceTimersByTimeAsync(HOLD_MS)
      expect(s.player.phase.value).toBe('challenge')
      await vi.advanceTimersByTimeAsync(HINT_MS)
      expect(s.player.highlight.value).toEqual([W2_TRAY.findIndex((i) => i.kind === 'motor')])
    }
  })
})

describe('nudgeKey', () => {
  it('keeps the lamp wording for lights and uses a neutral one for buzzers and motors', async () => {
    const { nudgeKey } = await import('../../composables/useProjectPlayer')
    const es = (await import('../../locales/es.json')).default as unknown as { play: Record<string, string> }
    const en = (await import('../../locales/en.json')).default as unknown as { play: Record<string, string> }
    expect(nudgeKey({ type: 'nudge', control: 'switch', kind: 'lamp' })).toBe('play.nudgeSwitch')
    expect(nudgeKey({ type: 'nudge', control: 'switch', kind: 'led' })).toBe('play.nudgeSwitch')
    expect(nudgeKey({ type: 'nudge', control: 'switch', kind: 'motor' })).toBe('play.nudgeSwitchAny')
    expect(nudgeKey({ type: 'nudge', control: 'switch', kind: 'buzzer' })).toBe('play.nudgeSwitchAny')
    expect(nudgeKey({ type: 'nudge', control: 'button', kind: 'buzzer' })).toBe('play.nudgeButton')
    expect(nudgeKey({ type: 'nudge', control: 'knob', kind: 'led' })).toBe('play.nudgeKnob')
    for (const k of ['nudgeSwitch', 'nudgeSwitchAny', 'nudgeButton', 'nudgeKnob']) {
      for (const text of [es.play[k], en.play[k]]) {
        expect(text).toBeTruthy()
        expect(text!.split(/\s+/).length).toBeLessThanOrEqual(25)
      }
    }
  })
})

describe('useProjectPlayer: World 3 sensor goals and the weak nudge', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const L = { es: 'x', en: 'x' }
  const TRAY: TrayItem[] = [{ kind: 'battery', params: { voltage: 9 } }, { kind: 'button' }, { kind: 'motor' }, { kind: 'transistor' }]
  const proj = (guided: Check): Project => ({
    id: 'w3-p9', world: 3, order: 9, title: L, intro: L, tray: TRAY,
    guided: [{ text: L, check: guided }],
    challenge: { goal: L, tray: TRAY, check: { type: 'hasPart', kind: 'battery', count: 99 }, hints: [L, L, L] },
    learned: L,
  })
  function setup3(project: Project) {
    const store = fakeStore()
    const events: PlayerEvent[] = []
    const scope = effectScope()
    const player = scope.run(() => createProjectPlayer({ project, store, record: vi.fn(), onEvent: (e) => events.push(e) }))!
    player.start()
    return { store, player, events }
  }
  function show(s: ReturnType<typeof setup3>, doc: CircuitDoc) {
    s.store.doc = structuredClone(doc)
    s.player.onResult(solve(s.store.netlist))
  }
  const weak = (s: ReturnType<typeof setup3>) => s.events.filter((e) => e.type === 'weak')
  const strong: Check = { type: 'controls', control: 'button', kind: 'motor', min: 0.5 }

  it('a motor at 1 kΩ meets controls min 0.5 once the button is tried both ways, with no weak nudge', async () => {
    const s = setup3(proj(strong))
    show(s, npnMotor(1000, true))
    await vi.advanceTimersByTimeAsync(HOLD_MS * 2)
    expect(s.player.phase.value).toBe('guided') // not tried by hand yet
    show(s, npnMotor(1000, false))
    show(s, npnMotor(1000, true))
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(s.player.phase.value).toBe('challenge')
    expect(weak(s)).toEqual([])
  })

  it('a motor at 10 kΩ emits weak once, after NUDGE_MS, and never meets the goal', async () => {
    const s = setup3(proj(strong))
    show(s, npnMotor(10000, true))
    await vi.advanceTimersByTimeAsync(NUDGE_MS - 1)
    expect(weak(s)).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(weak(s)).toEqual([{ type: 'weak', kind: 'motor' }])
    show(s, npnMotor(10000, false))
    show(s, npnMotor(10000, true))
    await vi.advanceTimersByTimeAsync(NUDGE_MS * 3)
    expect(weak(s)).toHaveLength(1)
    expect(s.player.phase.value).toBe('guided')
  })

  it('no weak nudge when the circuit is not wired right at any level', async () => {
    const s = setup3(proj(strong))
    show(s, { parts: [bat(9), part('m', 'motor')], wires: [] })
    await vi.advanceTimersByTimeAsync(NUDGE_MS * 2)
    expect(weak(s)).toEqual([])
  })

  it('responds is not met until the kid has seen the output on and off by hand', async () => {
    const s = setup3(proj({ type: 'responds', to: 'touch', kind: 'led' }))
    const held = (closed: boolean): CircuitDoc => {
      const d = transistorLed('touch')
      return { ...d, parts: d.parts.map((p) => (p.id === 's' ? { ...p, params: { closed } } : p)) }
    }
    show(s, held(true))
    await vi.advanceTimersByTimeAsync(HOLD_MS * 4)
    expect(s.player.phase.value).toBe('guided')
    await vi.advanceTimersByTimeAsync(NUDGE_MS)
    expect(s.events.filter((e) => e.type === 'nudge')).toEqual([{ type: 'nudge', control: 'touch', kind: 'led' }])
    show(s, held(false))
    show(s, held(true))
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(s.player.phase.value).toBe('challenge')
  })
})

describe('weakKey and nudgeKey for sensors', () => {
  it('has short texts in both languages', async () => {
    const flat = (o: Record<string, unknown>): string[] => Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : flat(v as Record<string, unknown>)))
    for (const l of ['es', 'en'] as const) {
      const play = (await import(`../../locales/${l}.json`)).default.play as Record<string, unknown>
      const texts = [play.nudgeWeak, play.nudgeWeakAny, play.oopsBase, ...flat(play.nudgeSensor as Record<string, unknown>)] as string[]
      expect(texts).toHaveLength(6)
      for (const t of texts) expect(t.split(/\s+/).length).toBeLessThanOrEqual(25)
    }
  })

  it('names the texts', async () => {
    const { nudgeKey, weakKey } = await import('../../composables/useProjectPlayer')
    expect(weakKey({ type: 'weak', kind: 'motor' })).toBe('play.nudgeWeak')
    expect(weakKey({ type: 'weak', kind: 'buzzer' })).toBe('play.nudgeWeakAny')
    expect(nudgeKey({ type: 'nudge', control: 'light', kind: 'led' })).toBe('play.nudgeSensor.light')
    expect(nudgeKey({ type: 'nudge', control: 'magnetAway', kind: 'led' })).toBe('play.nudgeSensor.magnetAway')
    expect(nudgeKey({ type: 'nudge', control: 'touch', kind: 'led' })).toBe('play.nudgeSensor.touch')
  })
})
