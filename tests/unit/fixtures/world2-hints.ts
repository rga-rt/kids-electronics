// What a kid has on the bench after following each World 2 project's last hint to the letter: the guided
// build (as the guided steps word it) edited with only the deletions and additions the hint names, then the
// tryouts the hint asks for. Kept beside the hint text it quotes, so a hint that drifts from its circuit fails.
import type { CircuitDoc, PlacedPart, TerminalId } from '../../../lib/circuit/doc'
import { toNetlist } from '../../../lib/circuit/doc'
import { solve } from '../../../engine/solve'
import { derive } from '../../../engine/derive'
import { bat, lamp, led, part, wire } from './world1-docs'
import { SOLUTIONS_2 } from './world2-docs'

export interface Edit {
  /** Parts to delete, with every wire on them. */
  dropParts?: string[]
  /** Wires to delete, by their two ends (either order). */
  dropWires?: [TerminalId, TerminalId][]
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
  const pairs = (e.dropWires ?? []).map(([a, b]) => `${a}|${b}`)
  const wires = e.dropAllWires ? [] : doc.wires.filter((w) =>
    !gone.has(partOf(w.from)) && !gone.has(partOf(w.to))
    && !at.has(w.from) && !at.has(w.to)
    && !pairs.includes(`${w.from}|${w.to}`) && !pairs.includes(`${w.to}|${w.from}`))
  const removed = doc.wires.length - wires.length
  if ((e.dropWires?.length ?? 0) + (e.dropWiresAt?.length ?? 0) > 0 && removed === 0) throw new Error('the hint deletes a wire that is not there')
  const parts = [...doc.parts.filter((p) => !gone.has(p.id)), ...(e.addParts ?? [])].map((p) =>
    e.set?.[p.id] ? { ...p, params: { ...p.params, ...e.set[p.id] } } : p)
  return { parts, wires: [...wires, ...(e.addWires ?? []).map(([a, b]) => wire(a, b))] }
}

/** The guided build of each project, as its guided steps word it. */
export const GUIDED_BUILDS: Record<string, () => CircuitDoc> = Object.fromEntries(
  Object.entries(SOLUTIONS_2).map(([id, s]) => [id, s.guided]),
)

/** Each last hint, quoted, with the edit it names. */
export const LAST_HINT_EDITS: Record<string, { quote: string; edit: Edit }> = {
  'w2-p1': {
    // Read after hint 2, with a second LED in the path either way round (W2_P1_AFTER_HINT_2): deleting it takes
    // its wires along, so the new one starts clean.
    quote: 'Borra el segundo LED. Pon uno nuevo: su pata + va con el primer LED y la otra con el −. Gira la perilla.',
    edit: { dropParts: ['l2'], addParts: [led('l3')], addWires: [['led:b', 'l3:a'], ['l3:b', 'bat:b']] },
  },
  'w2-p2': {
    quote: 'Borra los cables. Une una punta de cada foco con el +, y la otra punta de cada foco con el −.',
    edit: { dropAllWires: true, addWires: [['bat:a', 'l1:a'], ['bat:a', 'l2:a'], ['l1:b', 'bat:b'], ['l2:b', 'bat:b']] },
  },
  'w2-p3': {
    quote: 'Une el botón también con el foco. Une la otra punta del foco con el −. Luego aprieta el botón.',
    edit: { addParts: [lamp('l1')], addWires: [['btn:b', 'l1:a'], ['l1:b', 'bat:b']] },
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
    // The switch comes from the tray open; "¡Prueba los dos!" leaves it closed after trying it.
    quote: 'Borra el cable del + de la pila. Une el + con el interruptor, y el interruptor con la perilla. ¡Prueba los dos!',
    edit: {
      dropWires: [['bat:a', 'k:a']],
      addParts: [part('sw', 'switch', { closed: false })],
      addWires: [['bat:a', 'sw:a'], ['sw:b', 'k:a']],
      set: { sw: { closed: true } },
    },
  },
}

/**
 * w2-p1 after hint 2 ("Trae otro LED. Ponlo en el mismo camino, justo después del primero"): the second LED
 * after the first, the right way round or backwards.
 */
export const W2_P1_AFTER_HINT_2: Record<'right' | 'reversed', Edit> = {
  right: { dropWires: [['led:b', 'bat:b']], addParts: [led('l2')], addWires: [['led:b', 'l2:a'], ['l2:b', 'bat:b']] },
  reversed: { dropWires: [['led:b', 'bat:b']], addParts: [led('l2')], addWires: [['led:b', 'l2:b'], ['l2:a', 'bat:b']] },
}

/** Where each last hint is read: the guided build, or (w2-p1) the bench after hint 2. */
export function beforeLastHint(id: string, w2p1: 'right' | 'reversed' = 'right'): CircuitDoc {
  const g = GUIDED_BUILDS[id]!()
  return id === 'w2-p1' ? edit(g, W2_P1_AFTER_HINT_2[w2p1]) : g
}

/** The bench after following the last hint. */
export const afterLastHint = (id: string, w2p1: 'right' | 'reversed' = 'right'): CircuitDoc =>
  edit(beforeLastHint(id, w2p1), LAST_HINT_EDITS[id]!.edit)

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

/** Names of what would pop or short (an overloaded part, a hot battery) in any state of the circuit; empty when safe. */
export function dangers(doc: CircuitDoc): string[] {
  const found = new Set<string>()
  for (const v of variants(doc)) {
    const net = toNetlist(v, {})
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
