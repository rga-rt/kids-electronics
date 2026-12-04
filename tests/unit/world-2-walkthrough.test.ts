// Plays every World 2 project through the real player the way a kid following the text would: each guided
// step's circuit (trying switches, buttons and knobs as the step says), then the guided build edited as the
// last hint says.
// It also proves no step is already met when it starts, so none is skipped before the kid reads it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { effectScope, reactive } from 'vue'
import { createProjectPlayer, HOLD_MS, type PlayerStore } from '../../composables/useProjectPlayer'
import { WORLD_2 } from '../../content/world-2'
import { poppedKeyOf, toNetlist } from '../../lib/circuit/doc'
import { solve } from '../../engine/solve'
import type { CircuitDoc } from '../../lib/circuit/doc'
import { bat, lamp, loop, res, led } from './fixtures/world1-docs'
import { motor } from './fixtures/world2-docs'
import { GUIDED_BUILDS, afterLastHint, beforeLastHint, edit } from './fixtures/world2-hints'

function fakeStore(): PlayerStore {
  const s = reactive({
    doc: { parts: [], wires: [] } as CircuitDoc,
    health: {} as PlayerStore['health'],
    get netlist() { return toNetlist(s.doc, s.health) },
    get poppedKey() { return poppedKeyOf(s.health) },
    loadDoc(d: CircuitDoc) { s.doc = structuredClone(d); s.health = {} },
    repair() {},
    unwire() {},
  })
  return s as PlayerStore
}

const set = (doc: CircuitDoc, id: string, params: Record<string, unknown>): CircuitDoc => ({
  ...doc, parts: doc.parts.map((p) => (p.id === id ? { ...p, params: { ...p.params, ...params } } : p)),
})
const partsOnly = (doc: CircuitDoc): CircuitDoc => ({ parts: doc.parts, wires: [] })
/** Turn the knob from one side to the other. */
const turning = (doc: CircuitDoc) => [set(doc, 'k', { position: 0.1 }), set(doc, 'k', { position: 0.9 })]
/** Try a switch or button off, on, off and leave it on (a button: let go last). */
const toggling = (doc: CircuitDoc, id: string, endOn = true) => {
  const off = set(doc, id, { closed: false })
  const on = set(doc, id, { closed: true })
  return endOn ? [off, on, off, on] : [on, off, on, off]
}

/** For each project: the circuits the kid shows during each guided step, then during the challenge. */
const PLAYS: Record<string, { steps: CircuitDoc[][]; challenge: CircuitDoc[] }> = (() => {
  const g = (id: string) => GUIDED_BUILDS[id]!()
  const h = afterLastHint
  // The hint's circuit before the kid tries it: switches as they come from the tray (open).
  const untried = (id: string) => edit(h(id), { set: { sw: { closed: false } } })
  return {
    'w2-p1': {
      steps: [[partsOnly(loop(bat(9), res(330), led()))], [partsOnly(g('w2-p1'))], [g('w2-p1')], turning(g('w2-p1'))],
      // After hint 2 the second LED went in backwards; hint 3 replaces it.
      challenge: [beforeLastHint('w2-p1', 'reversed'), ...turning(h('w2-p1', 'reversed'))],
    },
    'w2-p2': {
      steps: [[{ parts: [bat(3)], wires: [] }], [partsOnly(loop(bat(3), lamp('l1'), lamp('l2')))], [g('w2-p2')]],
      challenge: [h('w2-p2')],
    },
    'w2-p3': {
      steps: [[partsOnly(edit(g('w2-p3'), { dropParts: ['btn'] }))], [partsOnly(g('w2-p3'))], toggling(g('w2-p3'), 'btn', false)],
      challenge: toggling(h('w2-p3'), 'btn', false),
    },
    'w2-p4': {
      steps: [
        [partsOnly(loop(bat(3), motor()))],
        [partsOnly(g('w2-p4'))],
        [set(g('w2-p4'), 'sw', { closed: false }), g('w2-p4')],
        toggling(g('w2-p4'), 'sw'),
      ],
      challenge: [h('w2-p4')],
    },
    'w2-p5': {
      steps: [[{ parts: [bat(3)], wires: [] }], [partsOnly(g('w2-p5'))], [g('w2-p5')]],
      challenge: [h('w2-p5')],
    },
    'w2-p6': {
      steps: [[partsOnly(loop(bat(9), motor()))], [partsOnly(g('w2-p6'))], [g('w2-p6')], turning(g('w2-p6'))],
      challenge: [untried('w2-p6'), ...toggling(h('w2-p6'), 'sw'), ...turning(h('w2-p6'))],
    },
  }
})()

describe('World 2 played through the real player', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  for (const project of WORLD_2) {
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

      for (const [i, frames] of play.steps.entries()) {
        // The step waits for the kid: the previous circuit does not meet it already.
        player.check()
        await vi.advanceTimersByTimeAsync(HOLD_MS * 3)
        expect(player.phase.value, `${project.id} step ${i}`).toBe('guided')
        expect(player.step.value).toBe(i)
        for (const f of frames) show(f)
        await vi.advanceTimersByTimeAsync(HOLD_MS)
        if (i + 1 < play.steps.length) expect(player.step.value, `${project.id} step ${i} done`).toBe(i + 1)
      }
      expect(player.phase.value).toBe('challenge')

      await vi.advanceTimersByTimeAsync(HOLD_MS * 3)
      expect(player.phase.value, `${project.id}: the guided build alone does not meet the challenge`).toBe('challenge')
      for (const f of play.challenge) show(f)
      await vi.advanceTimersByTimeAsync(HOLD_MS)
      expect(player.phase.value, `${project.id} challenge`).toBe('done')
      scope.stop()
    })
  }
})
