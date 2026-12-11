// Plays every World 3 project through the real player the way a kid following the text would: each guided
// step's circuit (trying switches, light sliders, touch pads and magnets as the step says, and reading the
// multimeter where it asks), then the guided build edited as the last hint says.
// It also proves no step is already met when it starts, so none is skipped before the kid reads it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { effectScope } from 'vue'
import { createProjectPlayer, HOLD_MS } from '../../composables/useProjectPlayer'
import { WORLD_3 } from '../../content/world-3'
import { solve } from '../../engine/solve'
import type { CircuitDoc } from '../../lib/circuit/doc'
import type { Reading } from '../../lib/meter'
import { bat, part } from './fixtures/world1-docs'
import { METERING_3, SOLUTIONS_3, lampLoop, magnetAt, readMeter, setParams, w3 } from './fixtures/world3-docs'
import { afterLastHint3 } from './fixtures/world3-hints'
import { fakeStore } from './fixtures/fake-player-store'
import { wireAmps } from '../../lib/meter'

const partsOnly = (doc: CircuitDoc, ...kinds: string[]): CircuitDoc => ({ parts: doc.parts.filter((p) => kinds.includes(p.kind)), wires: [] })
/** The kid slides a light sensor to bright, dark and bright again. */
const sliding = (doc: CircuitDoc) => [1, 0, 1].map((light) => setParams(doc, 's', { light }))
/** The kid holds a touch pad, lets go, holds again. */
const touching = (doc: CircuitDoc) => [true, false, true].map((closed) => setParams(doc, 's', { closed }))
/** The kid brings the magnet close, takes it away, brings it close again. */
const waving = (doc: CircuitDoc) => [true, false, true].map((near) => magnetAt(doc, near))
/** Press and let go of the button. */
const pressing = (doc: CircuitDoc) => [false, true, false].map((closed) => setParams(doc, 'bt', { closed }))
const held = (doc: CircuitDoc) => setParams(doc, 'bt', { closed: true })

interface Step { frames: CircuitDoc[]; reads?: Reading[] }
const read = (id: string, i: number | 'challenge', doc: CircuitDoc): Reading[] => {
  const spec = i === 'challenge' ? METERING_3[id]!.challenge! : METERING_3[id]!.guided[i]!
  return [readMeter(doc, spec)]
}

const PLAYS: Record<string, { steps: Step[]; challenge: Step }> = (() => {
  const g = (id: string) => SOLUTIONS_3[id as keyof typeof SOLUTIONS_3].guided()
  const h = afterLastHint3
  const batteryOnly = w3([bat(3)], [])
  return {
    'w3-p1': {
      steps: [
        { frames: [batteryOnly] },
        { frames: [batteryOnly], reads: read('w3-p1', 1, batteryOnly) },
        { frames: [partsOnly(g('w3-p1'), 'battery', 'lamp'), g('w3-p1')] },
        { frames: [g('w3-p1')], reads: read('w3-p1', 3, g('w3-p1')) },
      ],
      challenge: { frames: [h('w3-p1')], reads: read('w3-p1', 'challenge', h('w3-p1')) },
    },
    'w3-p2': {
      steps: [{ frames: [w3([part('s', 'ldr')], [])] }, { frames: sliding(g('w3-p2')) }],
      challenge: { frames: sliding(h('w3-p2')) },
    },
    'w3-p3': {
      steps: [
        { frames: [partsOnly(g('w3-p3'), 'transistor')] },
        { frames: pressing(g('w3-p3')) },
        { frames: [held(g('w3-p3'))], reads: read('w3-p3', 2, g('w3-p3')) },
        { frames: [held(g('w3-p3'))], reads: read('w3-p3', 3, g('w3-p3')) },
      ],
      challenge: { frames: pressing(h('w3-p3')) },
    },
    'w3-p4': {
      steps: [{ frames: [w3([part('s', 'ldr')], [])] }, { frames: sliding(g('w3-p4')) }],
      challenge: { frames: sliding(h('w3-p4')) },
    },
    'w3-p5': {
      steps: [{ frames: [w3([part('s', 'reed')], [])] }, { frames: waving(g('w3-p5')) }],
      challenge: { frames: waving(h('w3-p5')) },
    },
    'w3-p6': {
      steps: [{ frames: [w3([part('s', 'touch')], [])] }, { frames: touching(g('w3-p6')) }],
      challenge: { frames: touching(h('w3-p6')) },
    },
  }
})()

describe('World 3 played through the real player', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  for (const project of WORLD_3) {
    it(`${project.id}: every step and the challenge, as the text and the last hint say`, async () => {
      const play = PLAYS[project.id]!
      expect(play.steps).toHaveLength(project.guided.length)
      const store = fakeStore()
      const scope = effectScope()
      const player = scope.run(() => createProjectPlayer({ project, store, record: vi.fn() }))!
      player.start()
      const show = (doc: CircuitDoc) => {
        store.doc = structuredClone(doc)
        player.onResult(solve(store.netlist))
      }
      const play$ = async ({ frames, reads = [] }: Step) => {
        for (const f of frames) show(f)
        for (const r of reads) player.onReading(r)
        await vi.advanceTimersByTimeAsync(HOLD_MS)
      }

      for (const [i, step] of play.steps.entries()) {
        // The step waits for the kid: the previous circuit and reading do not meet it already.
        player.check()
        await vi.advanceTimersByTimeAsync(HOLD_MS * 3)
        expect(player.phase.value, `${project.id} step ${i}`).toBe('guided')
        expect(player.step.value).toBe(i)
        await play$(step)
        if (i + 1 < play.steps.length) expect(player.step.value, `${project.id} step ${i} done`).toBe(i + 1)
      }
      expect(player.phase.value).toBe('challenge')

      await vi.advanceTimersByTimeAsync(HOLD_MS * 3)
      expect(player.phase.value, `${project.id}: the guided build alone does not meet the challenge`).toBe('challenge')
      await play$(play.challenge)
      expect(player.phase.value, `${project.id} challenge`).toBe('done')
      scope.stop()
    })
  }

  it('w3-p3: a reading left on the meter from the base does not count for the LED step', async () => {
    const project = WORLD_3.find((p) => p.id === 'w3-p3')!
    const store = fakeStore()
    const scope = effectScope()
    const player = scope.run(() => createProjectPlayer({ project, store, record: vi.fn() }))!
    player.start()
    const doc = held(SOLUTIONS_3['w3-p3'].guided())
    const show = (d: CircuitDoc) => { store.doc = structuredClone(d); player.onResult(solve(store.netlist)) }
    show(partsOnly(doc, 'transistor'))
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    for (const f of pressing(doc)) show(f)
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    show(doc)
    player.onReading(readMeter(doc, METERING_3['w3-p3']!.guided[2]!))
    await vi.advanceTimersByTimeAsync(HOLD_MS)
    expect(player.step.value).toBe(3)
    // Only the base reading was sent: the collector step still waits for its own.
    await vi.advanceTimersByTimeAsync(HOLD_MS * 3)
    expect(player.step.value).toBe(3)
    scope.stop()
  })

  it('w3-p3: tap the wire, then hold the button, for step 3 and straight on to step 4, even with the base wire already tapped', async () => {
    const project = WORLD_3.find((p) => p.id === 'w3-p3')!
    const store = fakeStore()
    const scope = effectScope()
    const player = scope.run(() => createProjectPlayer({ project, store, record: vi.fn() }))!
    player.start()
    const released = SOLUTIONS_3['w3-p3'].guided()
    const show = (d: CircuitDoc) => { store.doc = structuredClone(d); player.onResult(solve(store.netlist)) }
    // As the Workbench does: a reading is sent only when it differs from the one on the meter.
    let tapped: number | null = null
    let shown: Reading | null = null
    const meter = (d: CircuitDoc) => {
      show(d)
      if (tapped === null) return
      // The tapped wire's current with the button as it really is (readMeter always holds it).
      const [from, to] = (METERING_3['w3-p3']!.guided[tapped] as { amps: [string, string] }).amps
      const wire = d.wires.find((x) => x.from === from && x.to === to)!
      const r: Reading = { quantity: 'amps', value: wireAmps(solve(store.netlist), wire.id)! }
      if (r.quantity !== shown?.quantity || r.value !== shown.value) player.onReading(r)
      shown = r
    }
    const wait = () => vi.advanceTimersByTimeAsync(HOLD_MS)
    meter(partsOnly(released, 'transistor'))
    await wait()
    // The base wire was tapped while still trying the button, so its reading is on the meter when step 3 starts.
    tapped = 2
    for (const f of pressing(released)) meter(f)
    meter(held(released))
    await wait()
    expect(player.step.value).toBe(2)

    // Step 3: let go (a tap needs the finger or mouse free), tap the base wire, hold the button.
    meter(released)
    await wait()
    expect(player.step.value).toBe(2)
    meter(held(released))
    await wait()
    expect(player.step.value).toBe(3)

    // Step 4, with the button still down and the base reading showing: let go, tap an LED wire, hold again.
    meter(released)
    tapped = 3
    meter(released)
    await wait()
    expect(player.step.value).toBe(3)
    meter(held(released))
    await wait()
    expect(player.phase.value).toBe('challenge')
    scope.stop()
  })
})
