// Hand-built circuits for the World 4 content tests, and the clock that plays them through the real engine.
// Positions are irrelevant (checks look only at topology and simulated behavior). Pins: capacitor a (+) / b (−),
// 555 gnd, trig, out, thr, dis, vcc, counter gnd, vcc, clk, rst, q0..q5, knob a / w / b, everything else a / b. Part ids:
// bat, u (the 555), n (the counter), r1, r2, rl (the LED's 330 Ω), r (a lone resistor), c, led, l0..l4 (the counter's
// LEDs), bz, k, bt (button), sw (switch), rt (the 10 kΩ on TRIG), bc, rw, lw (w4-p8's CATCH button, its 330 Ω and the WIN LED).
import type { CircuitDoc, PlacedPart, TerminalId } from '../../../lib/circuit/doc'
import { toNetlist } from '../../../lib/circuit/doc'
import { Transient } from '../../../engine/transient'
import { derive } from '../../../engine/derive'
import type { Netlist, SolveResult } from '../../../engine/types'
import type { Check, TimeCheck } from '../../../content/schema'
import { createTimeWatch } from '../../../lib/timeChecks'
import { counterTick, evaluate, netKey } from '../../../lib/checks'
import { HOLD_MS } from '../../../composables/useProjectPlayer'
import { bat, led, part } from './world1-docs'
import { buzzer } from './world2-docs'
import { ohms, w3 } from './world3-docs'

type Pair = [TerminalId, TerminalId]

export const cap = (farads: number, id = 'c') => part(id, 'capacitor', { farads })
export const chip = (id = 'u') => part(id, 'timer555')
export const counter = (id = 'n') => part(id, 'counter4017')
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

/** w4-p8's timing resistors, 10 kΩ each in a row: with 100 µF, GO is lit about 2.2 s. */
export const P8_ROW = 2
/**
 * w4-p8: the one-shot (START is `bt`, the GO light is `led`) and the CATCH branch: OUT -> CATCH button (bc) -> 330 Ω (rw)
 * -> the WIN light (lw) -> −.
 */
export function reaction({ startPressed = false, catchPressed = false, rs = P8_ROW, farads = 100e-6 }: { startPressed?: boolean; catchPressed?: boolean; rs?: number; farads?: number } = {}): CircuitDoc {
  const go = oneShot(startPressed, rs, farads)
  return w3(
    [...go.parts, part('bc', 'button', { closed: catchPressed }), ohms(330, 'rw'), led('lw')],
    [...go.wires.map((w) => [w.from, w.to] as Pair), ['u:out', 'bc:a'], ['bc:b', 'rw:a'], ['rw:b', 'lw:a'], ['lw:b', 'bat:b']],
  )
}

// ---- the counter builds ----
/** `n` LEDs on the counter's Q0 up, each with its − leg on the top of one shared 330 Ω to the −. */
function counterLeds(n: number): [PlacedPart[], Pair[]] {
  const leds = Array.from({ length: n }, (_, i) => led(`l${i}`))
  return [[ohms(330, 'rl'), ...leds], [['rl:b', 'bat:b'], ...leds.flatMap((l, i): Pair[] => [[`n:q${i}` as TerminalId, `${l.id}:a`], [`${l.id}:b`, 'rl:a']])]]
}

/** w4-p6: the counter on the 9 V battery, `leds` LEDs from Q0 up, a button from VCC to CLK. RST on the − (as the step says), unwired (it reads low), or tied to VCC. */
export function countBench(leds = 1, pressed = false, rst: 'gnd' | 'open' | 'vcc' = 'gnd'): CircuitDoc {
  const [parts, pairs] = counterLeds(leds)
  return w3(
    [bat(9), counter(), part('bt', 'button', { closed: pressed }), ...parts],
    [['bat:a', 'n:vcc'], ['bat:b', 'n:gnd'], ['n:vcc', 'bt:a'], ['bt:b', 'n:clk'], ...pairs, ...(rst === 'vcc' ? [['n:vcc', 'n:rst'] as Pair] : rst === 'gnd' ? [['n:rst', 'bat:b'] as Pair] : [])],
  )
}

/** w4-p7's clock, 1 kΩ then three 10 kΩ in a row: R1 (r1) from + to DIS, R2 (r2, r3, r4) from DIS to THR and TRIG. */
export const P7_ROW = 3
export const P7_FARADS = 10e-6
/**
 * w4-p7: a 555 clock (1 kΩ, `rs` 10 kΩ in a row, `farads`) whose OUT drives the counter's CLK, `leds` LEDs from Q0 up,
 * and Q5 tied to RST when `loop`.
 */
export function chaser({ leds = 5, loop = true, farads = P7_FARADS, rs = P7_ROW }: { leds?: number; loop?: boolean; farads?: number; rs?: number } = {}): CircuitDoc {
  const row = Array.from({ length: rs }, (_, i) => ohms(10000, `r${i + 2}`))
  const links: Pair[] = row.slice(1).map((r, i) => [`${row[i]!.id}:b`, `${r.id}:a`])
  const end = `${row[rs - 1]!.id}:b` as TerminalId
  const [parts, pairs] = counterLeds(leds)
  return w3(
    [bat(9), chip(), counter(), ohms(1000, 'r1'), ...row, cap(farads), ...parts],
    [
      ['bat:a', 'u:vcc'], ['bat:b', 'u:gnd'], ['bat:a', 'r1:a'], ['r1:b', 'u:dis'], ['u:dis', 'r2:a'], ...links, [end, 'u:thr'], [end, 'u:trig'], [end, 'c:a'], ['c:b', 'bat:b'],
      ['bat:a', 'n:vcc'], ['bat:b', 'n:gnd'], ['u:out', 'n:clk'], ...pairs, ...(loop ? [['n:q5', 'n:rst'] as Pair] : []),
    ],
  )
}

/** The kid presses the button `times` times, 0.3 s down and 0.5 s up, after half a second of looking. */
export const presses = (doc: CircuitDoc, times: number): Array<[CircuitDoc, number]> => [
  [setParams(doc, 'bt', { closed: false }), 0.5],
  ...Array.from({ length: times }, (): Array<[CircuitDoc, number]> => [[setParams(doc, 'bt', { closed: true }), 0.3], [setParams(doc, 'bt', { closed: false }), 0.5]]).flat(),
]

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
type LitCheck = Extract<Check, { type: 'lit' }>

/**
 * What the kid does to run each project's challenge circuit `doc`, as (circuit, seconds) pairs: the switch of w4-p1 closed
 * to fill the capacitor and then opened, the button of w4-p5 left alone, pressed quickly and let go,
 * the two buttons of w4-p8 played as the game asks, the rest just left to run.
 */
export const RUNS: Record<string, (doc: CircuitDoc) => Run> = {
  'w4-p1': (d) => [[setParams(d, 'sw', { closed: true }), 3], [setParams(d, 'sw', { closed: false }), 7]],
  'w4-p2': (d) => [[d, 12]],
  'w4-p3': (d) => [[d, 12]],
  'w4-p4': (d) => [[d, 12]],
  'w4-p5': (d) => [[setParams(d, 'bt', { closed: false }), 1], [setParams(d, 'bt', { closed: true }), 0.3], [setParams(d, 'bt', { closed: false }), 8]],
  // Eight presses take three LEDs on Q0 to Q2 round twice (Q3 to Q5 are dark), the last one left for a while.
  'w4-p6': (d) => [...presses(d, 8), [setParams(d, 'bt', { closed: false }), 2]],
  'w4-p7': (d) => [[d, 12]],
  // START pressed and let go, then CATCH held as soon as the first light is seen, and let go.
  'w4-p8': (d) => {
    const at = (start: boolean, held: boolean) => setParams(setParams(d, 'bt', { closed: start }), 'bc', { closed: held })
    return [[at(false, false), 1], [at(true, false), 0.2], [at(false, false), 0.3], [at(false, true), 0.8], [at(false, false), 1]]
  },
}

/** A `lit` check on the same clock: met once it has been true for HOLD_MS of frames without a break, as the player asks. */
async function judgeLit(check: LitCheck, run: Run): Promise<boolean> {
  let doc!: CircuitDoc
  let since: number | null = null
  let passed = false
  const bench = new Bench((result, _net, t) => {
    if (!evaluate(check, doc, {}, result)) since = null
    else passed ||= t - (since ??= t) >= HOLD_MS / 1000
  })
  for (const [d, seconds] of run) { doc = d; await bench.show(d, seconds) }
  return passed
}

/**
 * Runs the circuits in turn on one clock and feeds a fresh `createTimeWatch`, reset at every circuit change as the player
 * does (a chaser's watch not on a press, see `TimeWatch.ignoresPresses`), and a chaser's watch the counters' tick, as the player does.
 */
export async function judgeRun(check: TimeCheck | LitCheck, run: Run): Promise<boolean> {
  if (check.type === 'lit') return judgeLit(check, run)
  const watch = createTimeWatch(check)
  let key = ''
  let keyed: Netlist | null = null
  const bench = new Bench((result, net, t, flicker) => {
    if (net !== keyed) {
      keyed = net
      const now = netKey(net, watch.ignoresPresses)
      if (now !== key) { watch.reset(); key = now }
    }
    const levels = result.ok ? net.parts.filter((p) => p.kind === check.kind).map((p) => (result.parts[p.id] ? derive(p, result.parts[p.id]!).lit : 0)) : []
    watch.feed(levels, t, result.ok, flicker, check.type === 'sequence' ? counterTick(net, result) : undefined)
  })
  let passed = false
  for (const [doc, seconds] of run) {
    await bench.show(doc, seconds)
    passed ||= watch.passed()
  }
  return passed
}
