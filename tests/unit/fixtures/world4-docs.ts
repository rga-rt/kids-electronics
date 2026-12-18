// Hand-built circuits for the World 4 content tests, and the clock that plays them through the real engine.
// Positions are irrelevant (checks look only at topology and simulated behavior). Pins: capacitor a (+) / b (−),
// 555 gnd, trig, out, thr, dis, vcc, knob a / w / b, everything else a / b. Part ids: bat, u (the 555), r1, r2, rl
// (the LED's 330 Ω), r (a lone resistor), c, led, bz, k, bt (button), sw (switch), rt (the 10 kΩ on TRIG).
import type { CircuitDoc, PlacedPart, TerminalId } from '../../../lib/circuit/doc'
import { toNetlist } from '../../../lib/circuit/doc'
import { Transient } from '../../../engine/transient'
import { derive } from '../../../engine/derive'
import type { Netlist, SolveResult } from '../../../engine/types'
import type { TimeCheck } from '../../../content/schema'
import { createTimeWatch } from '../../../lib/timeChecks'
import { bat, led, part } from './world1-docs'
import { buzzer } from './world2-docs'
import { ohms, w3 } from './world3-docs'

type Pair = [TerminalId, TerminalId]

export const cap = (farads: number, id = 'c') => part(id, 'capacitor', { farads })
export const chip = (id = 'u') => part(id, 'timer555')
export const counter = (id = 'c') => part(id, 'counter4017')
export const knobPart = (position: number, id = 'k') => part(id, 'knob', { ohms: 1000, position })
export const setParams = (doc: CircuitDoc, id: string, params: Record<string, unknown>): CircuitDoc => ({
  ...doc, parts: doc.parts.map((p) => (p.id === id ? { ...p, params: { ...p.params, ...params } } : p)),
})

// ---- w4-p1: the capacitor ----
export const P1_FARADS = 1000e-6
/** The charging circuit's resistor, and the one the challenge needs (lit about 1 s, then about 2 s). */
export const P1_OHMS = 330
export const P1_HOLD_OHMS = 1000

/** Battery + -> resistor -> LED -> capacitor + ; capacitor − -> battery −. The LED glows while the capacitor fills. */
export const chargeLed = (): CircuitDoc =>
  w3([bat(9), ohms(P1_OHMS, 'r'), led(), cap(P1_FARADS)], [['bat:a', 'r:a'], ['r:b', 'led:a'], ['led:b', 'c:a'], ['c:b', 'bat:b']])

/** The charging circuit with a button across the capacitor: pressed, it empties it. */
export const emptyButton = (closed = false): CircuitDoc => {
  const d = chargeLed()
  return w3([...d.parts, part('bt', 'button', { closed })], [...d.wires.map((w) => [w.from, w.to] as Pair), ['c:a', 'bt:a'], ['bt:b', 'c:b']])
}

/** Battery + -> switch -> (capacitor, and resistor -> LED) -> battery −. */
export const holdLoop = (closed = true, r = P1_HOLD_OHMS): CircuitDoc =>
  w3(
    [bat(9), part('sw', 'switch', { closed }), cap(P1_FARADS), ohms(r, 'r'), led()],
    [['bat:a', 'sw:a'], ['sw:b', 'c:a'], ['sw:b', 'r:a'], ['r:b', 'led:a'], ['led:b', 'bat:b'], ['c:b', 'bat:b']],
  )

// ---- the 555 builds ----
interface Astable { r1: number; r2: number | 'knob'; farads: number; load: 'led' | 'buzzer'; position?: number }
/** The 555 as a free-running clock: R1 from + to DIS, R2 (or a knob) from DIS to THR and TRIG, C from THR to −, the load on OUT. */
export function astable({ r1, r2, farads, load, position = 0.5 }: Astable): CircuitDoc {
  const timing: PlacedPart[] = r2 === 'knob' ? [knobPart(position)] : [ohms(r2, 'r2')]
  const [from, to]: Pair = r2 === 'knob' ? ['k:a', 'k:w'] : ['r2:a', 'r2:b']
  const out: [PlacedPart[], Pair[]] = load === 'led'
    ? [[ohms(330, 'rl'), led()], [['u:out', 'rl:a'], ['rl:b', 'led:a'], ['led:b', 'bat:b']]]
    : [[buzzer()], [['u:out', 'bz:a'], ['bz:b', 'bat:b']]]
  return w3(
    [bat(9), chip(), ohms(r1, 'r1'), ...timing, cap(farads), ...out[0]],
    [
      ['bat:a', 'u:vcc'], ['bat:b', 'u:gnd'], ['bat:a', 'r1:a'], ['r1:b', 'u:dis'], ['u:dis', from], [to, 'u:thr'], [to, 'u:trig'], [to, 'c:a'], ['c:b', 'bat:b'],
      ...out[1],
    ],
  )
}

export const blinker = (farads = 100e-6): CircuitDoc => astable({ r1: 1000, r2: 10000, farads, load: 'led' })
export const siren = (r1 = 330): CircuitDoc => astable({ r1, r2: 330, farads: 470e-6, load: 'buzzer' })
export const metronome = (position = 0.5): CircuitDoc => astable({ r1: 330, r2: 'knob', farads: 1000e-6, load: 'led', position })

/** The 555 as a one-shot: TRIG pulled up with 10 kΩ, a button to −, `rs` timing resistors in a row and `farads` from THR and DIS to −. */
export function oneShot(pressed = false, rs = 1, farads = 100e-6): CircuitDoc {
  const row = Array.from({ length: rs }, (_, i) => ohms(10000, i ? `r${i + 1}` : 'r'))
  const ids = row.map((r) => r.id)
  const links: Pair[] = ids.slice(1).map((id, i) => [`${ids[i]}:b`, `${id}:a`])
  const last = ids[ids.length - 1]!
  return w3(
    [bat(9), chip(), ohms(10000, 'rt'), part('bt', 'button', { closed: pressed }), ...row, cap(farads), ohms(330, 'rl'), led()],
    [
      ['bat:a', 'u:vcc'], ['bat:b', 'u:gnd'], ['bat:a', 'rt:a'], ['rt:b', 'u:trig'], ['u:trig', 'bt:a'], ['bt:b', 'bat:b'],
      ['bat:a', 'r:a'], ...links, [`${last}:b`, 'u:thr'], [`${last}:b`, 'u:dis'], [`${last}:b`, 'c:a'], ['c:b', 'bat:b'],
      ['u:out', 'rl:a'], ['rl:b', 'led:a'], ['led:b', 'bat:b'],
    ],
  )
}

/** The frame the worker draws: 33 ms of simulated time. */
export const FRAME_S = 0.033

export type Feed = (result: SolveResult, net: Netlist, t: number, flicker: boolean) => void | Promise<void>

/**
 * The simulation clock of one bench session: one `Transient` kept across the netlist changes the kid makes (the
 * capacitors keep their charge, as in the app), advanced in 33 ms frames. `show` runs a circuit for up to some
 * seconds, or until `until` says so, and answers how many simulated seconds it ran.
 */
export class Bench {
  private tr: Transient | null = null
  t = 0
  /** `netOf` is the netlist the circuit simulates: the store's own, when a player watches (it tells a fresh result by that object). */
  constructor(private feed: Feed, private netOf: (doc: CircuitDoc) => Netlist = (d) => toNetlist(d, {})) {}
  async show(doc: CircuitDoc, seconds: number, until?: () => boolean): Promise<number> {
    const net = this.netOf(doc)
    if (this.tr) this.tr.setNetlist(net)
    else this.tr = new Transient(net)
    const from = this.t
    for (let k = 0; k < Math.round(seconds / FRAME_S); k++) {
      const r = this.tr.advance(FRAME_S)
      this.t = r.t
      await this.feed(r.result, net, r.t, r.flicker)
      if (until?.()) break
    }
    return this.t - from
  }
}

type Run = Array<[CircuitDoc, number]>

/**
 * What the kid does to run each project's challenge circuit `doc`, as (circuit, seconds) pairs: the switch of w4-p1 closed
 * to fill the capacitor and then opened, the button of w4-p5 left alone, pressed quickly and let go, the rest just left to run.
 */
export const RUNS: Record<string, (doc: CircuitDoc) => Run> = {
  'w4-p1': (d) => [[setParams(d, 'sw', { closed: true }), 3], [setParams(d, 'sw', { closed: false }), 7]],
  'w4-p2': (d) => [[d, 12]],
  'w4-p3': (d) => [[d, 12]],
  'w4-p4': (d) => [[d, 12]],
  'w4-p5': (d) => [[setParams(d, 'bt', { closed: false }), 1], [setParams(d, 'bt', { closed: true }), 0.3], [setParams(d, 'bt', { closed: false }), 8]],
}

/** Runs the circuits in turn on one clock and feeds a fresh `createTimeWatch` (reset at every circuit change, as the player does). */
export async function judgeRun(check: TimeCheck, run: Run): Promise<boolean> {
  const watch = createTimeWatch(check)
  const bench = new Bench((result, net, t, flicker) => {
    const levels = result.ok ? net.parts.filter((p) => p.kind === check.kind).map((p) => (result.parts[p.id] ? derive(p, result.parts[p.id]!).lit : 0)) : []
    watch.feed(levels, t, result.ok, flicker)
  })
  let passed = false
  for (const [doc, seconds] of run) {
    watch.reset()
    await bench.show(doc, seconds)
    passed ||= watch.passed()
  }
  return passed
}
