// What a kid has on the bench after following each World 4 project's last hint to the letter, from every bench the
// guided steps and the earlier hints can leave. Kept beside the hint text it quotes, so a hint that drifts from its
// circuit fails. A part the hint adds is brought only when the bench lacks it, and a wire only when it isn't there.
import type { CircuitDoc, PlacedPart, TerminalId } from '../../../lib/circuit/doc'
import { toNetlist } from '../../../lib/circuit/doc'
import { Transient } from '../../../engine/transient'
import { derive } from '../../../engine/derive'
import { led, part, wire } from './world1-docs'
import { ohms } from './world3-docs'
import { FRAME_S, blinker, cap, chaser, chargeLed, countBench, emptyButton, metronome, oneShot, reaction, setParams, siren } from './world4-docs'

type Pair = [TerminalId, TerminalId]

export interface Edit4 {
  /** Parts to delete, with every wire on them. */
  dropParts?: string[]
  /** Parts whose wires all go (the part stays). */
  unwire?: string[]
  /** Single wires to take away. */
  dropWires?: Pair[]
  /** A part's value or slider changes (the kid taps its size button or slides it). */
  set?: Array<{ id: string; params: Record<string, unknown> }>
  addParts?: PlacedPart[]
  addWires?: Pair[]
}

const partOf = (t: TerminalId) => t.split(':')[0]!
const joined = (doc: CircuitDoc, a: TerminalId, b: TerminalId) => doc.wires.some((w) => (w.from === a && w.to === b) || (w.from === b && w.to === a))

export function edit4(doc: CircuitDoc, e: Edit4): CircuitDoc {
  const gone = new Set(e.dropParts ?? [])
  const bare = new Set([...gone, ...(e.unwire ?? [])])
  const parts = doc.parts.filter((p) => !gone.has(p.id))
  const same = (w: { from: TerminalId; to: TerminalId }, [a, b]: Pair) => (w.from === a && w.to === b) || (w.from === b && w.to === a)
  const wires = doc.wires.filter((w) => !bare.has(partOf(w.from)) && !bare.has(partOf(w.to)) && !(e.dropWires ?? []).some((d) => same(w, d)))
  let out: CircuitDoc = { parts: [...parts, ...(e.addParts ?? []).filter((p) => !parts.some((x) => x.id === p.id))], wires }
  for (const [a, b] of e.addWires ?? []) if (!joined(out, a, b)) out.wires.push(wire(a, b))
  for (const s of e.set ?? []) out = setParams(out, s.id, s.params)
  return out
}

const withParts = (doc: CircuitDoc, ...parts: PlacedPart[]): CircuitDoc => ({ ...doc, parts: [...doc.parts, ...parts] })

/** w4-p1: no button, the switch from the + to the capacitor's +, the resistor (now 1 kΩ) and the LED beside the capacitor. */
export const HOLD_EDIT: Edit4 = {
  dropParts: ['bt'],
  unwire: ['r', 'led'],
  set: [{ id: 'r', params: { ohms: 1000 } }],
  addParts: [part('sw', 'switch', { closed: true })],
  addWires: [['bat:a', 'sw:a'], ['sw:b', 'c:a'], ['sw:b', 'r:a'], ['r:b', 'led:a'], ['led:b', 'bat:b']],
}

/** w4-p5: `rs` 10 kΩ in a row where the one resistor was. */
export const rowEdit = (rs: number): Edit4 => {
  const extra = Array.from({ length: rs - 1 }, (_, i) => ohms(10000, `r${i + 2}`))
  const ids = ['r', ...extra.map((r) => r.id)]
  return {
    dropWires: [['r:b', 'u:thr'], ['r:b', 'u:dis'], ['r:b', 'c:a']],
    addParts: extra,
    addWires: [...ids.slice(1).map((id, i): Pair => [`${ids[i]}:b`, `${id}:a`]), [`${ids[rs - 1]}:b`, 'u:thr'], [`${ids[rs - 1]}:b`, 'u:dis'], [`${ids[rs - 1]}:b`, 'c:a']],
  }
}

/** w4-p6 and w4-p7: LEDs on the counter's Q`from` up to Q`to`, each with its − leg on the shared 330 Ω. */
const moreLeds = (from: number, to: number): Edit4 => {
  const ids = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  return {
    addParts: ids.map((i) => led(`l${i}`)),
    addWires: ids.flatMap((i): Pair[] => [[`n:q${i}` as TerminalId, `l${i}:a`], [`l${i}:b`, 'rl:a']]),
  }
}
const CHASE_EDIT: Edit4 = { ...moreLeds(1, 4), addWires: [...moreLeds(1, 4).addWires!, ['n:q5', 'n:rst']] }

/** w4-p8: the CATCH branch as the hint names it, from OUT through the button, 330 Ω and the second LED to the −. */
const CATCH_EDIT: Edit4 = {
  addParts: [part('bc', 'button', { closed: false }), ohms(330, 'rw'), led('lw')],
  addWires: [['u:out', 'bc:a'], ['bc:b', 'rw:a'], ['rw:b', 'lw:a'], ['lw:b', 'bat:b']],
}

/** Each last hint, quoted, with the edit it names (one choice of the ones it leaves open). */
export const LAST_HINT_EDITS_4: Record<string, { quote: string; edit: Edit4 }> = {
  'w4-p1': {
    quote: 'Quita el botón y los cables de la resistencia y del LED. Interruptor del + de la pila al + del capacitor. Resistencia de 1 kΩ y LED, del + del capacitor al −.',
    edit: HOLD_EDIT,
  },
  'w4-p2': {
    quote: 'Cambia el capacitor de 100 µF por uno de 10 µF. Con 10 µF parpadea unas seis veces por segundo.',
    edit: { set: [{ id: 'c', params: { farads: 10e-6 } }] },
  },
  'w4-p3': {
    quote: 'Cambia la resistencia del + a la pata 7: de 330 Ω a 1 kΩ. Así suena casi dos veces por segundo.',
    edit: { set: [{ id: 'r1', params: { ohms: 1000 } }] },
  },
  'w4-p4': {
    quote: 'Mueve la perilla a la izquierda para ir más rápido y a la derecha para ir más lento. Espera tres parpadeos tras cada movimiento.',
    edit: { set: [{ id: 'k', params: { position: 0.2 } }] },
  },
  'w4-p5': {
    quote: 'Entre el + y las patas 6 y 7, pon cuatro resistencias de 10 kΩ en fila. También sirve un capacitor de 470 µF: tócalo para cambiar su tamaño.',
    edit: rowEdit(4),
  },
  'w4-p6': {
    quote: 'Pon un LED en la pata Q1 y otro en la Q2, con sus patas − en la resistencia de 330 Ω. Aprieta el botón hasta que cada LED se prenda dos veces.',
    edit: moreLeds(1, 2),
  },
  'w4-p7': {
    quote: 'Pon un LED en cada pata de Q1 a Q4, con su pata − en la resistencia de 330 Ω. Une la pata Q5 con la pata RST.',
    edit: CHASE_EDIT,
  },
  'w4-p8': {
    quote: 'Pata 3, OUT, a ATRAPAR, una resistencia de 330 Ω, el segundo LED y el −. La primera luz va ahí sin botón.',
    edit: CATCH_EDIT,
  },
}

/** The guided build of each project, as its guided steps word it (the knob at the middle, a button not pressed). */
export const GUIDED_BUILDS_4: Record<string, () => CircuitDoc> = {
  'w4-p1': () => emptyButton(),
  'w4-p2': () => blinker(),
  'w4-p3': () => siren(),
  'w4-p4': () => setParams(metronome(), 'k', { position: 0.05 }),
  'w4-p5': () => oneShot(false, 1, 100e-6),
  'w4-p6': () => countBench(1),
  'w4-p7': () => chaser({ leds: 1, loop: false }),
  'w4-p8': () => reaction(),
}

export interface HintPath { name: string; before: CircuitDoc; edit: Edit4 }

/** Every bench a last hint can be read on, and every choice its wording leaves to the kid. Each must meet the challenge. */
export const HINT_PATHS_4: Record<string, () => HintPath[]> = {
  'w4-p1': () => {
    const g = GUIDED_BUILDS_4['w4-p1']!()
    const e = LAST_HINT_EDITS_4['w4-p1']!.edit
    return [
      { name: 'guided build', before: g, edit: e },
      { name: 'switch brought, loose', before: withParts(g, part('sw', 'switch', { closed: false })), edit: e },
      { name: 'the button already taken away', before: edit4(g, { dropParts: ['bt'] }), edit: e },
      { name: 'the charging circuit without a button', before: chargeLed(), edit: e },
    ]
  },
  'w4-p2': () => [{ name: 'guided build', before: blinker(), edit: LAST_HINT_EDITS_4['w4-p2']!.edit }, { name: 'a 10 µF capacitor brought, loose', before: withParts(blinker(), cap(10e-6, 'c2')), edit: LAST_HINT_EDITS_4['w4-p2']!.edit }],
  'w4-p3': () => {
    const e = LAST_HINT_EDITS_4['w4-p3']!.edit
    return [{ name: 'guided build', before: siren(), edit: e }, { name: 'both resistors at 330 Ω, first one already 1 kΩ', before: siren(1000), edit: e }]
  },
  'w4-p4': () => [0.05, 0.5, 0.8].map((position) => ({
    name: `knob at ${position}, moved to the middle of the fast side`,
    before: setParams(metronome(), 'k', { position }),
    edit: LAST_HINT_EDITS_4['w4-p4']!.edit,
  })),
  'w4-p5': () => {
    const g = oneShot(false, 1, 100e-6)
    const e = LAST_HINT_EDITS_4['w4-p5']!.edit
    return [{ name: 'guided build', before: g, edit: e }, { name: 'three resistors brought, loose', before: withParts(g, ohms(10000, 'r2'), ohms(10000, 'r3'), ohms(10000, 'r4')), edit: e }]
  },
  'w4-p6': () => {
    const g = countBench(1)
    const e = LAST_HINT_EDITS_4['w4-p6']!.edit
    return [{ name: 'guided build', before: g, edit: e }, { name: 'two LEDs brought, loose', before: withParts(g, led('l1'), led('l2')), edit: e }]
  },
  'w4-p7': () => {
    const g = chaser({ leds: 1, loop: false })
    const e = LAST_HINT_EDITS_4['w4-p7']!.edit
    return [
      { name: 'guided build', before: g, edit: e },
      { name: 'four LEDs brought, loose', before: withParts(g, led('l1'), led('l2'), led('l3'), led('l4')), edit: e },
      { name: 'Q5 already on RST', before: chaser({ leds: 1, loop: true }), edit: e },
    ]
  },
  'w4-p8': () => {
    const g = reaction()
    const e = LAST_HINT_EDITS_4['w4-p8']!.edit
    return [
      { name: 'guided build', before: g, edit: e },
      { name: 'the timer alone, no CATCH branch', before: edit4(g, { dropParts: ['bc', 'rw', 'lw'] }), edit: e },
      { name: 'the CATCH parts brought, loose', before: edit4(g, { unwire: ['bc', 'rw', 'lw'] }), edit: e },
    ]
  },
}

/** The bench after following the last hint, from the guided build. */
export const afterLastHint4 = (id: string): CircuitDoc => edit4(GUIDED_BUILDS_4[id]!(), LAST_HINT_EDITS_4[id]!.edit)

/**
 * Names of what would pop (an overloaded part, a hot battery) when the circuit runs `seconds` of simulated time, in
 * every state of its buttons and switches (each open and closed, from empty capacitors).
 */
export function dangers4(doc: CircuitDoc, seconds = 12): string[] {
  const toggles = doc.parts.filter((p) => p.kind === 'switch' || p.kind === 'button')
  const found = new Set<string>()
  for (let mask = 0; mask < 1 << toggles.length; mask++) {
    const v: CircuitDoc = {
      ...doc,
      parts: doc.parts.map((p) => (toggles.includes(p) ? { ...p, params: { ...p.params, closed: (mask & (1 << toggles.indexOf(p))) !== 0 } } : p)),
    }
    const net = toNetlist(v, {})
    const tr = new Transient(net)
    for (let k = 0; k < Math.round(seconds / FRAME_S); k++) {
      const { result } = tr.advance(FRAME_S)
      if (!result.ok) { found.add('no solve'); break }
      for (const p of net.parts) {
        const r = result.parts[p.id]
        if (!r) continue
        const d = derive(p, r)
        if (d.overloaded) found.add(`${p.id} overloaded`)
        if (d.hot) found.add(`${p.id} hot`)
      }
    }
  }
  return [...found]
}
