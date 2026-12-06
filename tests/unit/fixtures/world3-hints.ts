// What a kid has on the bench after following each World 3 project's last hint to the letter, from every
// bench the guided steps and the earlier hints can leave: the guided build (as its steps word it), with or
// without what hints 1 and 2 ask for, then the deletions and additions the last hint names. Kept beside the
// hint text it quotes, so a hint that drifts from its circuit fails. A part the hint adds is brought only when
// the bench lacks it, and a wire only when it isn't there (a kid cannot lay the same wire twice).
import type { CircuitDoc, PlacedPart, TerminalId } from '../../../lib/circuit/doc'
import { toNetlist } from '../../../lib/circuit/doc'
import { solve } from '../../../engine/solve'
import { derive } from '../../../engine/derive'
import { led, wire } from './world1-docs'
import { buzzer, motor } from './world2-docs'
import { SOLUTIONS_3, bat15, buttonLed, ohms } from './world3-docs'

type Pair = [TerminalId, TerminalId]

export interface Edit3 {
  /** Parts to delete, with every wire on them (a part that is not there is just skipped: the kid may have done it already). */
  dropParts?: string[]
  /** Parts to bring, unless the bench has one with that id. */
  addParts?: PlacedPart[]
  /** Wires to lay, unless the same two terminals are already joined. */
  addWires?: Pair[]
}

const partOf = (t: TerminalId) => t.split(':')[0]!
const joined = (doc: CircuitDoc, a: TerminalId, b: TerminalId) => doc.wires.some((w) => (w.from === a && w.to === b) || (w.from === b && w.to === a))

export function edit3(doc: CircuitDoc, e: Edit3): CircuitDoc {
  const gone = new Set(e.dropParts ?? [])
  const parts = doc.parts.filter((p) => !gone.has(p.id))
  const wires = doc.wires.filter((w) => !gone.has(partOf(w.from)) && !gone.has(partOf(w.to)))
  const out: CircuitDoc = { parts: [...parts, ...(e.addParts ?? []).filter((p) => !parts.some((x) => x.id === p.id))], wires }
  for (const [a, b] of e.addWires ?? []) if (!joined(out, a, b)) out.wires.push(wire(a, b))
  return out
}

/** The guided build of each project, as its guided steps word it. */
export const GUIDED_BUILDS_3: Record<string, () => CircuitDoc> = Object.fromEntries(
  Object.entries(SOLUTIONS_3).map(([id, s]) => [id, s.guided]),
)

const end = (e: 'a' | 'b') => (e === 'a' ? 'b' : 'a')

/** A new LED with its own 330 Ω resistor, from the + to the collector. */
const SECOND_LED: Edit3 = {
  addParts: [ohms(330, 'r2'), led('l2')],
  addWires: [['bat:a', 'r2:a'], ['r2:b', 'l2:a'], ['l2:b', 't:c']],
}

/** w3-p3: the LED and its resistor go, the motor sits between the + and the collector (its end `e` on the +), 1 kΩ replaces 10 kΩ. */
export const motorEdit = (e: 'a' | 'b'): Edit3 => ({
  dropParts: ['r', 'led', 'rb'],
  addParts: [motor(), ohms(1000, 'rk')],
  addWires: [['bat:a', `m:${e}`], [`m:${end(e)}`, 't:c'], ['bt:b', 'rk:a'], ['rk:b', 't:b']],
})

/** w3-p6 and w3-p2: the buzzer's end `e` toward the source, the other toward the sink. */
const buzzerEdit = (drop: string[], source: TerminalId, sink: TerminalId, e: 'a' | 'b'): Edit3 => ({
  dropParts: drop,
  addParts: [buzzer()],
  addWires: [[source, `bz:${e}`], [`bz:${end(e)}`, sink]],
})

/** Each last hint, quoted, with the edit it names (one choice of the ones it leaves open). */
export const LAST_HINT_EDITS_3: Record<string, { quote: string; edit: Edit3 }> = {
  'w3-p1': {
    quote: 'Quita el foco. Une el − de la pila de 3 V con el + de la de 1,5 V. Mide entre los extremos libres.',
    edit: { dropParts: ['l'], addParts: [bat15()], addWires: [['bat:b', 'b2:a']] },
  },
  'w3-p2': {
    quote: 'Borra el LED. Une el sensor de luz con una punta del zumbador, y la otra punta del zumbador con el −.',
    edit: buzzerEdit(['led'], 's:b', 'bat:b', 'a'),
  },
  'w3-p3': {
    quote: 'Quita el LED y su resistencia. Motor entre el + de la pila y el colector. En la base, cambia 10 kΩ por 1 kΩ.',
    edit: motorEdit('a'),
  },
  'w3-p4': {
    quote: 'Une la resistencia nueva al + de la pila y a la pata + del LED nuevo. Su pata − va al colector.',
    edit: SECOND_LED,
  },
  'w3-p5': {
    quote: 'Une la resistencia al + de la pila y a la pata + del LED. La pata − del LED va al colector.',
    edit: SECOND_LED,
  },
  'w3-p6': {
    quote: 'Borra el LED y su resistencia. Une una punta del zumbador al + de la pila y la otra al colector.',
    edit: buzzerEdit(['r', 'led'], 'bat:a', 't:c', 'a'),
  },
}

export interface HintPath { name: string; before: CircuitDoc; edit: Edit3 }
const withParts = (doc: CircuitDoc, ...parts: PlacedPart[]): CircuitDoc => ({ ...doc, parts: [...doc.parts, ...parts] })

/** The motor in the LED's place with the 330 Ω kept in series (hint 1 followed on its own), its end `e` toward the resistor. */
const motorInPlace = (e: 'a' | 'b', base: CircuitDoc): CircuitDoc => edit3(base, {
  dropParts: ['led'],
  addParts: [motor()],
  addWires: [['r:b', `m:${e}`], [`m:${end(e)}`, 't:c']],
})
const swapped1k = (doc: CircuitDoc): CircuitDoc => edit3(doc, { dropParts: ['rb'], addParts: [ohms(1000, 'rk')], addWires: [['bt:b', 'rk:a'], ['rk:b', 't:b']] })

/**
 * Every bench a last hint can be read on, and every choice its wording leaves to the kid, followed as worded.
 * Each must meet the challenge safely. The loose-parts benches are what hint 2 leaves ("Trae ...").
 */
export const HINT_PATHS_3: Record<string, () => HintPath[]> = {
  'w3-p1': () => {
    const g = SOLUTIONS_3['w3-p1'].guided()
    // The lamp loop is still on the bench from the guided steps (it loads the 3 V battery to 2.7 V, so the hint takes the lamp away).
    const e = LAST_HINT_EDITS_3['w3-p1']!.edit
    return [
      { name: 'with the lamp loop still on the bench', before: g, edit: e },
      { name: 'second battery brought, loose', before: withParts(g, bat15()), edit: e },
      { name: 'lamp already taken away', before: edit3(g, { dropParts: ['l'] }), edit: e },
    ]
  },
  'w3-p2': () => {
    const g = SOLUTIONS_3['w3-p2'].guided()
    return (['a', 'b'] as const).flatMap((e) => [
      { name: `buzzer end ${e} on the sensor`, before: g, edit: buzzerEdit(['led'], 's:b', 'bat:b', e) },
      { name: `buzzer brought, loose, end ${e} on the sensor`, before: withParts(g, buzzer()), edit: buzzerEdit(['led'], 's:b', 'bat:b', e) },
    ])
  },
  'w3-p3': () => {
    const g = SOLUTIONS_3['w3-p3'].guided()
    return (['a', 'b'] as const).flatMap((e) => [
      { name: `guided build, motor end ${e} on the +`, before: g, edit: motorEdit(e) },
      { name: `motor brought, loose, end ${e} on the +`, before: withParts(g, motor()), edit: motorEdit(e) },
      { name: `motor already in the LED's place (330 Ω kept), end ${e}`, before: motorInPlace(e, g), edit: motorEdit(e) },
      { name: `1 kΩ already swapped in, motor end ${e}`, before: swapped1k(g), edit: motorEdit(e) },
      { name: `motor in place and 1 kΩ swapped in, end ${e}`, before: swapped1k(motorInPlace(e, g)), edit: motorEdit(e) },
    ])
  },
  'w3-p4': () => {
    const g = SOLUTIONS_3['w3-p4'].guided()
    return [
      { name: 'guided build', before: g, edit: SECOND_LED },
      { name: 'new LED and resistor brought, loose', before: withParts(g, ohms(330, 'r2'), led('l2')), edit: SECOND_LED },
    ]
  },
  'w3-p5': () => {
    const g = SOLUTIONS_3['w3-p5'].guided()
    return [
      { name: 'guided build', before: g, edit: SECOND_LED },
      { name: 'LED and resistor brought, loose', before: withParts(g, ohms(330, 'r2'), led('l2')), edit: SECOND_LED },
    ]
  },
  'w3-p6': () => {
    const g = SOLUTIONS_3['w3-p6'].guided()
    return (['a', 'b'] as const).flatMap((e) => [
      { name: `guided build, buzzer end ${e} on the +`, before: g, edit: buzzerEdit(['r', 'led'], 'bat:a', 't:c', e) },
      { name: `buzzer brought, loose, end ${e} on the +`, before: withParts(g, buzzer()), edit: buzzerEdit(['r', 'led'], 'bat:a', 't:c', e) },
    ])
  },
}

/** The bench after following the last hint, from the guided build. */
export const afterLastHint3 = (id: string): CircuitDoc => edit3(GUIDED_BUILDS_3[id]!(), LAST_HINT_EDITS_3[id]!.edit)

/** The w3-p3 bench with the motor in and the 10 kΩ left on the base: weak, but nothing pops. */
export const weakMotor = (): CircuitDoc => edit3(buttonLed(), { dropParts: ['r', 'led'], addParts: [motor()], addWires: [['bat:a', 'm:a'], ['m:b', 't:c']] })

/**
 * Names of what would pop or short (an overloaded part, a hot battery) in any state of the circuit; empty when safe.
 * The states: every button, switch and touch pad open and closed, every light sensor dark and bright, every reed
 * open and closed.
 */
export function dangers3(doc: CircuitDoc): string[] {
  const found = new Set<string>()
  const toggles = doc.parts.filter((p) => ['switch', 'button', 'touch', 'ldr', 'reed'].includes(p.kind))
  for (let mask = 0; mask < 1 << toggles.length; mask++) {
    const on = (p: PlacedPart) => (mask & (1 << toggles.indexOf(p))) !== 0
    const v: CircuitDoc = {
      ...doc,
      parts: doc.parts.map((p) => {
        if (!toggles.includes(p)) return p
        return p.kind === 'ldr' ? { ...p, params: { ...p.params, light: on(p) ? 1 : 0 } } : { ...p, params: { ...p.params, closed: on(p) } }
      }),
    }
    const net = toNetlist(v, {})
    // A reed follows its magnet in the doc: force it here.
    const forced = { parts: net.parts.map((p) => (p.kind === 'reed' ? { ...p, params: { ...p.params, closed: on(doc.parts.find((x) => x.id === p.id)!) } } : p)) }
    const res = solve(forced)
    if (!res.ok) { found.add('no solve'); continue }
    for (const p of forced.parts) {
      const r = res.parts[p.id]
      if (!r) continue
      const d = derive(p, r)
      if (d.overloaded) found.add(`${p.id} overloaded`)
      if (d.hot) found.add(`${p.id} hot`)
    }
  }
  return [...found]
}
