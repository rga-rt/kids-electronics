// What a kid has on the bench after following each World 2 project's last hint to the letter: the guided
// build (as the guided steps word it) edited with only the deletions and additions the hint names, then the
// tryouts the hint asks for. Kept beside the hint text it quotes, so a hint that drifts from its circuit fails.
import type { CircuitDoc, PlacedPart, TerminalId } from '../../../lib/circuit/doc'
import { toNetlist } from '../../../lib/circuit/doc'
import type { Netlist } from '../../../engine/types'
import { solve } from '../../../engine/solve'
import { derive } from '../../../engine/derive'
import { bat, btn, lamp, led, loop, part, wire } from './world1-docs'
import { SOLUTIONS_2, buzzer } from './world2-docs'

export interface Edit {
  /** Parts to delete, with every wire on them. */
  dropParts?: string[]
  /** Wires to delete, by their two ends (either order). */
  dropWires?: [TerminalId, TerminalId][]
  /** Wires deleted when they are there (a hint's "and the wire from … to …" a kid may already have removed). */
  dropWiresIfAny?: [TerminalId, TerminalId][]
  /** Every wire on these terminals is deleted. */
  dropWiresAt?: TerminalId[]
  /** Delete every wire. */
  dropAllWires?: boolean
  addParts?: PlacedPart[]
  addWires?: [TerminalId, TerminalId][]
  /** Param changes after the edit (a switch tapped, a knob turned). */
  set?: Record<string, Record<string, unknown>>
}

const partOf = (t: TerminalId) => t.split(':')[0]!

export function edit(doc: CircuitDoc, e: Edit): CircuitDoc {
  const gone = new Set(e.dropParts ?? [])
  const at = new Set<string>(e.dropWiresAt ?? [])
  const pairs = [...(e.dropWires ?? []), ...(e.dropWiresIfAny ?? [])].map(([a, b]) => `${a}|${b}`)
  const wires = e.dropAllWires ? [] : doc.wires.filter((w) =>
    !gone.has(partOf(w.from)) && !gone.has(partOf(w.to))
    && !at.has(w.from) && !at.has(w.to)
    && !pairs.includes(`${w.from}|${w.to}`) && !pairs.includes(`${w.to}|${w.from}`))
  for (const [a, b] of e.dropWires ?? []) {
    if (!doc.wires.some((w) => (w.from === a && w.to === b) || (w.from === b && w.to === a))) throw new Error(`the hint deletes a wire that is not there: ${a}–${b}`)
  }
  for (const t of e.dropWiresAt ?? []) {
    if (!doc.wires.some((w) => w.from === t || w.to === t)) throw new Error(`the hint deletes a wire that is not there: on ${t}`)
  }
  const parts = [...doc.parts.filter((p) => !gone.has(p.id)), ...(e.addParts ?? [])].map((p) =>
    e.set?.[p.id] ? { ...p, params: { ...p.params, ...e.set[p.id] } } : p)
  return { parts, wires: [...wires, ...(e.addWires ?? []).map(([a, b]) => wire(a, b))] }
}

/** The guided build of each project, as its guided steps word it. */
export const GUIDED_BUILDS: Record<string, () => CircuitDoc> = Object.fromEntries(
  Object.entries(SOLUTIONS_2).map(([id, s]) => [id, s.guided]),
)

type Side = '+' | '−'
type End = 'a' | 'b'
const otherEnd = (e: End): End => (e === 'a' ? 'b' : 'a')

/**
 * A battery, button and buzzer loop as "Une pila, botón y zumbador, de ida y vuelta" allows it: the button on the
 * battery's + side or on its − side, either way round (`near` is the button end toward the battery).
 */
function loopWires(side: Side, near: End): [TerminalId, TerminalId][] {
  const far = otherEnd(near)
  return side === '+'
    ? [['bat:a', `btn:${near}`], [`btn:${far}`, 'bz:a'], ['bz:b', 'bat:b']]
    : [['bat:a', 'bz:a'], ['bz:b', `btn:${far}`], [`btn:${near}`, 'bat:b']]
}
const doorbell = (side: Side, near: End): CircuitDoc => ({
  parts: [bat(3), btn(), buzzer()],
  wires: loopWires(side, near).map(([a, b]) => wire(a, b)),
})
const DOORBELLS = [['+', 'a'], ['+', 'b'], ['−', 'a'], ['−', 'b']] as const

/** "Une cada punta del foco con una punta del zumbador": its `end` on the buzzer's a and the other on b. */
const acrossBuzzer = (end: End = 'a'): [TerminalId, TerminalId][] => [['bz:a', `l1:${end}`], ['bz:b', `l1:${otherEnd(end)}`]]

const withLamp = (wires: [TerminalId, TerminalId][]): CircuitDoc => {
  const base = doorbell('+', 'a')
  return { parts: [...base.parts, lamp('l1')], wires: [...base.wires, ...wires.map(([a, b]) => wire(a, b))] }
}

/** Where a kid's lamp may be when the last w2-p3 hint arrives: not there yet, or wired some other way. */
const LAMP_TRIES = {
  'no lamp yet': doorbell('+', 'a'),
  'lamp across the buzzer': withLamp(acrossBuzzer()),
  'lamp across the button': withLamp([['btn:a', 'l1:a'], ['btn:b', 'l1:b']]),
  'lamp across the battery': withLamp([['bat:a', 'l1:a'], ['bat:b', 'l1:b']]),
  'lamp from the button to the −': withLamp([['btn:b', 'l1:a'], ['l1:b', 'bat:b']]),
  'lamp inside the loop': loop(bat(3), btn(), buzzer(), lamp('l1')),
} satisfies Record<string, CircuitDoc>

/** The last w2-p3 hint: every wire goes, the loop is made again, then the lamp across the buzzer, either way round. */
function rebuildDoorbell(side: Side, near: End, lampEnd: End): Edit {
  // Dropping and adding the lamp means "bring it if it isn't there yet".
  return { dropAllWires: true, dropParts: ['l1'], addParts: [lamp('l1')], addWires: [...loopWires(side, near), ...acrossBuzzer(lampEnd)] }
}

/**
 * "Borra el cable del + de la pila. Une el + al interruptor, y el interruptor a …": the wire from the + to `freed`
 * goes, and a switch takes its place, on to `to` (as worded, the terminal that had that wire). The switch comes
 * from the tray open; "¡Pruébalos!" leaves it closed after trying it.
 */
function switchIntoPlus(freed: TerminalId, to: TerminalId = freed): Edit {
  return {
    dropWires: [['bat:a', freed]],
    addParts: [part('sw', 'switch', { closed: false })],
    addWires: [['bat:a', 'sw:a'], ['sw:b', to]],
    set: { sw: { closed: true } },
  }
}

/** Each last hint, quoted, with the edit it names. */
export const LAST_HINT_EDITS: Record<string, { quote: string; edit: Edit }> = {
  'w2-p1': {
    // Read after hint 2, with a second LED in the path (W2_P1_AFTER_HINT_2): deleting it takes its wires along,
    // and the first LED's old wire to the − goes too when the kid kept it.
    quote: 'Borra el segundo LED y el cable del primero al −. Ahí, une la pata + de otro LED. Su otra pata, al −.',
    edit: { dropParts: ['l2'], dropWiresIfAny: [['led:b', 'bat:b']], addParts: [led('l3')], addWires: [['led:b', 'l3:a'], ['l3:b', 'bat:b']] },
  },
  'w2-p2': {
    quote: 'Borra los cables. Une una punta de cada foco con el +, y la otra punta de cada foco con el −.',
    edit: { dropAllWires: true, addWires: [['bat:a', 'l1:a'], ['bat:a', 'l2:a'], ['l1:b', 'bat:b'], ['l2:b', 'bat:b']] },
  },
  'w2-p3': {
    quote: 'Borra los cables. Une pila, botón y zumbador, de ida y vuelta. Luego une cada punta del foco con una punta del zumbador. ¡Aprieta!',
    edit: rebuildDoorbell('+', 'a', 'a'),
  },
  'w2-p4': {
    quote: 'Borra los dos cables del motor. Une el interruptor con la punta sin punto rojo, y el punto rojo con el −.',
    edit: { dropWiresAt: ['m:a', 'm:b'], addWires: [['sw:b', 'm:b'], ['m:a', 'bat:b']] },
  },
  'w2-p5': {
    quote: 'Cambia la pila de 3 V por la de 9 V. Une su + con el punto rojo, y su − con la otra punta.',
    edit: { dropParts: ['bat'], addParts: [bat(9, 'bat9')], addWires: [['bat9:a', 'm:a'], ['m:b', 'bat9:b']] },
  },
  'w2-p6': {
    quote: 'Borra el cable del + de la pila. Une el + al interruptor, y el interruptor a la pata que tenía ese cable. ¡Pruébalos!',
    edit: switchIntoPlus('k:a'),
  },
}

/**
 * w2-p1 after hint 2 ("Trae otro LED. Ponlo en el mismo camino, justo después del primero"): the second LED
 * after the first, the right way round or backwards, with the first LED's wire to the − moved onto it or kept
 * (kept, the second LED has both ends on the − and stays dark).
 */
export const W2_P1_AFTER_HINT_2 = {
  right: { dropWires: [['led:b', 'bat:b']], addParts: [led('l2')], addWires: [['led:b', 'l2:a'], ['l2:b', 'bat:b']] },
  reversed: { dropWires: [['led:b', 'bat:b']], addParts: [led('l2')], addWires: [['led:b', 'l2:b'], ['l2:a', 'bat:b']] },
  rightKept: { addParts: [led('l2')], addWires: [['led:b', 'l2:a'], ['l2:b', 'bat:b']] },
  reversedKept: { addParts: [led('l2')], addWires: [['led:b', 'l2:b'], ['l2:a', 'bat:b']] },
} satisfies Record<string, Edit>
export type AfterHint2 = keyof typeof W2_P1_AFTER_HINT_2

/** Where each last hint is read: the guided build, or (w2-p1) the bench after hint 2. */
export function beforeLastHint(id: string, w2p1: AfterHint2 = 'right'): CircuitDoc {
  const g = GUIDED_BUILDS[id]!()
  return id === 'w2-p1' ? edit(g, W2_P1_AFTER_HINT_2[w2p1]) : g
}

/** The bench after following the last hint. */
export const afterLastHint = (id: string, w2p1: AfterHint2 = 'right'): CircuitDoc =>
  edit(beforeLastHint(id, w2p1), LAST_HINT_EDITS[id]!.edit)

export interface HintPath { name: string; before: CircuitDoc; edit: Edit }

/**
 * w2-p6's guided row with any legs step 3 allows ("una punta y la pata central"), the knob before the motor (on the
 * battery's +) or after it (on the −): `plus` is the knob leg toward the +, `other` the one toward the −.
 */
function knobFan(plus: 'a' | 'b' | 'w', other: 'a' | 'b' | 'w', knobFirst = true): CircuitDoc {
  const parts = [bat(9), part('k', 'knob', { ohms: 50, position: 0.5 }), part('m', 'motor')]
  const wires = knobFirst
    ? [wire('bat:a', `k:${plus}`), wire(`k:${other}`, 'm:a'), wire('m:b', 'bat:b')]
    : [wire('bat:a', 'm:a'), wire('m:b', `k:${plus}`), wire(`k:${other}`, 'bat:b')]
  return { parts, wires }
}
const KNOB_LEGS = [['a', 'w'], ['b', 'w'], ['w', 'a'], ['w', 'b']] as const
const freeLeg = (plus: string, toMotor: string) => (['a', 'b', 'w'] as const).find((l) => l !== plus && l !== toMotor)!

/**
 * Every bench a last hint can be read on, and every choice its wording leaves to the kid, followed as worded.
 * Each must meet the challenge safely.
 */
export const HINT_PATHS: Record<'w2-p1' | 'w2-p3' | 'w2-p6', () => HintPath[]> = {
  'w2-p1': () => (Object.keys(W2_P1_AFTER_HINT_2) as AfterHint2[]).map((from) => ({ name: `second LED ${from}`, before: beforeLastHint('w2-p1', from), edit: LAST_HINT_EDITS['w2-p1']!.edit })),
  // Every choice the rebuild leaves (the button's side and way round, the lamp's way round), then every lamp try:
  // all the wires go, so the bench it starts from makes no other difference.
  'w2-p3': () => [
    ...DOORBELLS.flatMap(([side, near]) => (['a', 'b'] as const).map((lampEnd) => ({
      name: `rebuilt with the button on the ${side} side, ${near} toward the battery, lamp ${lampEnd} on the buzzer's a`,
      before: LAMP_TRIES['no lamp yet'],
      edit: rebuildDoorbell(side, near, lampEnd),
    }))),
    ...Object.entries(LAMP_TRIES).map(([name, before]) => ({ name, before, edit: LAST_HINT_EDITS['w2-p3']!.edit })),
  ],
  // "el interruptor a la pata que tenía ese cable": the leg (or the motor's end) the + wire came off.
  'w2-p6': () => [true, false].flatMap((knobFirst) => KNOB_LEGS.map(([plus, other]) => {
    const freed: TerminalId = knobFirst ? `k:${plus}` : 'm:a'
    return {
      name: knobFirst ? `knob ${plus} on the +, ${other} to the motor` : `motor on the +, knob ${plus} from the motor, ${other} to the −`,
      before: knobFan(plus, other, knobFirst),
      edit: switchIntoPlus(freed),
    }
  })),
}

/** The choices the old hint wording also allowed, which never meet the challenge (why the hints now name them). */
export const OLD_WORDING_DEAD_ENDS: Record<'w2-p1' | 'w2-p3' | 'w2-p6', () => HintPath[]> = {
  // "Borra el segundo LED. Pon uno nuevo: su pata + va con el primer LED y la otra con el −", old wire kept.
  'w2-p1': () => (['rightKept', 'reversedKept'] as const).map((from) => ({
    name: `second LED ${from}, old wire left`,
    before: beforeLastHint('w2-p1', from),
    edit: { dropParts: ['l2'], addParts: [led('l3')], addWires: [['led:b', 'l3:a'], ['l3:b', 'bat:b']] },
  })),
  // "Une el botón también con el foco": the button's end on the battery. And the wording after the first fix ("la
  // punta del botón que va al zumbador … La otra punta del foco, al −") with the button on the − side.
  'w2-p3': () => [
    ...(['a', 'b'] as const).map((near) => ({
      name: `button ${near} on the +, lamp on that end`,
      before: doorbell('+', near),
      edit: { addParts: [lamp('l1')], addWires: [[`btn:${near}`, 'l1:a'], ['l1:b', 'bat:b']] } satisfies Edit,
    })),
    ...(['a', 'b'] as const).map((near) => ({
      name: `button on the − side, ${near} toward the battery, lamp from its buzzer end to the −`,
      before: doorbell('−', near),
      edit: { addParts: [lamp('l1')], addWires: [[near === 'a' ? 'btn:b' : 'btn:a', 'l1:a'], ['l1:b', 'bat:b']] } satisfies Edit,
    })),
    // "Pon el foco junto al zumbador" with the lamp's old wires kept …
    {
      name: 'lamp across the battery, then also across the buzzer',
      before: LAMP_TRIES['lamp across the battery'],
      edit: { addWires: acrossBuzzer() } satisfies Edit,
    },
    // … and "Borra los cables del foco" alone, which leaves the loop open when the lamp was inside it.
    {
      name: 'lamp inside the loop, only its wires deleted',
      before: LAMP_TRIES['lamp inside the loop'],
      edit: { dropWiresAt: ['l1:a', 'l1:b'], addWires: acrossBuzzer() } satisfies Edit,
    },
  ],
  // "…y el interruptor con la perilla": the knob's leg that was free all along. With the slider on the + the
  // current then crosses the whole track (a constant 50 Ω); with an end leg on the + the free end still works.
  'w2-p6': () => KNOB_LEGS.filter(([plus]) => plus === 'w').map(([plus, toMotor]) => ({
    name: `knob ${plus} on the +, switch to the free leg ${freeLeg(plus, toMotor)}`,
    before: knobFan(plus, toMotor),
    edit: switchIntoPlus(`k:${plus}`, `k:${freeLeg(plus, toMotor)}`),
  })),
}

/** Every way the circuit can be: switches and buttons closed and open, knobs at both ends and the middle. */
function variants(doc: CircuitDoc): CircuitDoc[] {
  const out: CircuitDoc[] = []
  for (const closed of [true, false]) {
    for (const position of [0, 0.5, 1]) {
      out.push({
        ...doc,
        parts: doc.parts.map((p) =>
          p.kind === 'switch' || p.kind === 'button' ? { ...p, params: { ...p.params, closed } }
            : p.kind === 'knob' ? { ...p, params: { ...p.params, position } } : p),
      })
    }
  }
  return out
}

/** Names of what would pop or short (an overloaded part, a hot battery) in any of these netlists; empty when safe. */
export function dangersIn(netlists: Netlist[]): string[] {
  const found = new Set<string>()
  for (const net of netlists) {
    const res = solve(net)
    if (!res.ok) { found.add('no solve'); continue }
    for (const p of net.parts) {
      const r = res.parts[p.id]
      if (!r) continue
      const d = derive(p, r)
      if (d.overloaded) found.add(`${p.id} overloaded`)
      if (d.hot) found.add(`${p.id} hot`)
    }
  }
  return [...found]
}

/** `dangersIn` over every state of the circuit. */
export const dangers = (doc: CircuitDoc): string[] => dangersIn(variants(doc).map((v) => toNetlist(v, {})))
