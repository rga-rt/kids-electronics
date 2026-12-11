// Hand-built circuits for the World 3 checks and content tests. Positions are irrelevant (checks look only
// at topology and simulated behavior), except a magnet's distance from its reed. Pins: transistor c/b/e,
// everything else a/b. Part ids: bat, rb (10 kΩ base resistor), rk (1 kΩ), r (330 Ω), led, t, bt (button),
// s (sensor), bz, m, mg.
import type { CircuitDoc, PlacedPart, TerminalId } from '../../../lib/circuit/doc'
import { toNetlist } from '../../../lib/circuit/doc'
import { solve } from '../../../engine/solve'
import { voltsBetween, wireAmps, type Reading } from '../../../lib/meter'
import { bat, led, loop, part, wire } from './world1-docs'
import { buzzer, motor } from './world2-docs'

type Pair = [TerminalId, TerminalId]
export const w3 = (parts: PlacedPart[], pairs: Pair[]): CircuitDoc => ({ parts, wires: pairs.map(([a, b]) => wire(a, b)) })

export const bat15 = (id = 'b2') => part(id, 'battery', { voltage: 1.5 })
export const ohms = (n: number, id: string) => part(id, 'resistor', { ohms: n })
export const lamp3 = (id = 'l') => part(id, 'lamp')

/** The magnet near its reed (same spot) or far from it. */
export const magnet = (near: boolean, id = 'mg'): PlacedPart => ({ ...part(id, 'magnet'), x: near ? 0 : 900 })
export function magnetAt(doc: CircuitDoc, near: boolean): CircuitDoc {
  return { ...doc, parts: doc.parts.map((p) => (p.kind === 'magnet' ? magnet(near, p.id) : p)) }
}

/** The kid tries a sensor: a light sensor's slider, a touch pad held or let go. */
export const setParams = (doc: CircuitDoc, id: string, params: Record<string, unknown>): CircuitDoc => ({
  ...doc, parts: doc.parts.map((p) => (p.id === id ? { ...p, params: { ...p.params, ...params } } : p)),
})

// What the transistor's collector is wired to, and what drives its base, for the four sensor builds.
const COLLECTOR_LED: Pair[] = [['bat:a', 'r:a'], ['r:b', 'led:a'], ['led:b', 't:c']]

/** Battery + -> 330 Ω -> light sensor -> LED -> battery −. */
export const lightEye = (): CircuitDoc =>
  w3([bat(9), ohms(330, 'r'), part('s', 'ldr', { light: 0.5 }), led()], [['bat:a', 'r:a'], ['r:b', 's:a'], ['s:b', 'led:a'], ['led:b', 'bat:b']])

/** The same, with a buzzer where the LED was. */
export const lightBuzzer = (): CircuitDoc =>
  w3([bat(9), ohms(330, 'r'), part('s', 'ldr', { light: 0.5 }), buzzer()], [['bat:a', 'r:a'], ['r:b', 's:a'], ['s:b', 'bz:a'], ['bz:b', 'bat:b']])

/** Button -> 10 kΩ -> base, 330 Ω + LED on the collector, emitter to the −. */
export const buttonLed = (closed = false): CircuitDoc =>
  w3(
    [bat(9), part('bt', 'button', { closed }), ohms(10000, 'rb'), ohms(330, 'r'), led(), part('t', 'transistor')],
    [['bat:a', 'bt:a'], ['bt:b', 'rb:a'], ['rb:b', 't:b'], ...COLLECTOR_LED, ['t:e', 'bat:b']],
  )

/** The motor on the collector, a button and `baseOhms` into the base. */
export function buttonMotor(baseOhms: number, closed = false): CircuitDoc {
  const rb = baseOhms === 1000 ? ohms(1000, 'rk') : ohms(baseOhms, 'rb')
  return w3(
    [bat(9), part('bt', 'button', { closed }), rb, motor(), part('t', 'transistor')],
    [['bat:a', 'bt:a'], ['bt:b', `${rb.id}:a`], [`${rb.id}:b`, 't:b'], ['bat:a', 'm:a'], ['m:b', 't:c'], ['t:e', 'bat:b']],
  )
}

/** 10 kΩ from the + to the base, `sensor` from the base to the −, and `load` (parts, wires) on the collector. */
function baseShunt(sensor: PlacedPart, load: PlacedPart[], loadWires: Pair[], extra: PlacedPart[] = []): CircuitDoc {
  return w3(
    [bat(9), ohms(10000, 'rb'), sensor, part('t', 'transistor'), ...load, ...extra],
    [['bat:a', 'rb:a'], ['rb:b', 't:b'], ['t:b', 's:a'], ['s:b', 'bat:b'], ...loadWires, ['t:e', 'bat:b']],
  )
}

/** `d` with a second LED on its own path to the collector: + -> the resistor -> the LED -> collector. */
const secondLed = (d: CircuitDoc, r: PlacedPart, second: PlacedPart): CircuitDoc => {
  const path = w3([r, second], [['bat:a', `${r.id}:a`], [`${r.id}:b`, `${second.id}:a`], [`${second.id}:b`, 't:c']])
  return { parts: [...d.parts, ...path.parts], wires: [...d.wires, ...path.wires] }
}

export const nightLight = (): CircuitDoc =>
  baseShunt(part('s', 'ldr', { light: 0.5 }), [ohms(330, 'r'), led()], COLLECTOR_LED)

/** The second LED on its own 330 Ω path. */
export const nightLight2 = (): CircuitDoc => secondLed(nightLight(), ohms(330, 'r2'), led('l2'))

export const doorAlarm = (magnetNear = true): CircuitDoc =>
  baseShunt(part('s', 'reed'), [buzzer()], [['bat:a', 'bz:a'], ['bz:b', 't:c']], [magnet(magnetNear)])

export const doorAlarm2 = (): CircuitDoc => secondLed(doorAlarm(), ohms(330, 'r'), led())

/** The touch pad from the + to the base; `out` on the collector. */
export const touchLed = (): CircuitDoc =>
  w3([bat(9), part('s', 'touch', { closed: false }), ohms(330, 'r'), led(), part('t', 'transistor')], [['bat:a', 's:a'], ['s:b', 't:b'], ...COLLECTOR_LED, ['t:e', 'bat:b']])

export const touchBuzzer = (): CircuitDoc =>
  w3([bat(9), part('s', 'touch', { closed: false }), buzzer(), part('t', 'transistor')], [['bat:a', 's:a'], ['s:b', 't:b'], ['bat:a', 'bz:a'], ['bz:b', 't:c'], ['t:e', 'bat:b']])

export const twoBatteries = (): CircuitDoc => w3([bat(3), bat15()], [['bat:b', 'b2:a']])

export const lampLoop = (): CircuitDoc => w3([bat(3), lamp3()], [['bat:a', 'l:a'], ['l:b', 'bat:b']])

/** Battery + -> base resistor -> base; battery + -> motor -> collector; emitter -> battery −. A button on the base path when `button`. */
export function npnMotor(baseOhms: number, closed = true): CircuitDoc {
  return w3(
    [bat(9), part('rb', 'resistor', { ohms: baseOhms }), part('bt', 'button', { closed }), motor(), part('t', 'transistor')],
    [['bat:a', 'bt:a'], ['bt:b', 'rb:a'], ['rb:b', 't:b'], ['bat:a', 'm:a'], ['m:b', 't:c'], ['t:e', 'bat:b']],
  )
}

/** Battery + -> 330 Ω -> `sensor` -> LED -> battery −. */
export function sensorLed(sensor: PlacedPart): CircuitDoc {
  return loop(bat(9), part('r', 'resistor', { ohms: 330 }), sensor, led())
}

/**
 * An LED switched by a transistor. `touch`: battery + -> pad -> base. Otherwise battery + -> 10 kΩ -> base with
 * a reed (or light sensor) from the base to the emitter (closed / bright, it steals the base current: the LED is off).
 * A magnet far from the reed.
 */
export function transistorLed(sensor: 'touch' | 'reed' | 'ldr'): CircuitDoc {
  const base = sensor === 'touch'
    ? [part('s', 'touch', { closed: false })]
    : [part('rb', 'resistor', { ohms: 10000 }), part('s', sensor), ...(sensor === 'reed' ? [{ ...part('mg', 'magnet'), x: 900 }] : [])]
  const feed: Array<[TerminalId, TerminalId]> = sensor === 'touch'
    ? [['bat:a', 's:a'], ['s:b', 't:b']]
    : [['bat:a', 'rb:a'], ['rb:b', 't:b'], ['t:b', 's:a'], ['s:b', 't:e']]
  return w3(
    [bat(9), part('r', 'resistor', { ohms: 330 }), led(), part('t', 'transistor'), ...base],
    [...feed, ['bat:a', 'r:a'], ['r:b', 'led:a'], ['led:b', 't:c'], ['t:e', 'bat:b']],
  )
}

/** One circuit per World 3 goal (spec §5.3) that meets it. */
export const SOLUTIONS_3 = {
  'w3-p1': { guided: lampLoop, challenge: twoBatteries },
  'w3-p2': { guided: lightEye, challenge: lightBuzzer },
  'w3-p3': { guided: () => buttonLed(), challenge: () => buttonMotor(1000) },
  'w3-p4': { guided: nightLight, challenge: nightLight2 },
  'w3-p5': { guided: () => doorAlarm(), challenge: doorAlarm2 },
  'w3-p6': { guided: touchLed, challenge: touchBuzzer },
} satisfies Record<string, { guided: () => CircuitDoc; challenge: () => CircuitDoc }>

/** What the kid's meter shows: volts between two terminals, or the current in the wire joining two terminals. */
export type MeterSpec = ({ volts: Pair } | { amps: Pair }) & { on?: () => CircuitDoc }

/** The reading a probe placement or a wire tap gives in this doc (every button and switch closed, as the kid holds them). */
export function readMeter(bench: CircuitDoc, spec: MeterSpec): Reading {
  const doc = spec.on?.() ?? bench
  const closed = { ...doc, parts: doc.parts.map((p) => (p.kind === 'button' || p.kind === 'switch' ? { ...p, params: { ...p.params, closed: true } } : p)) }
  const res = solve(toNetlist(closed, {}))
  if ('volts' in spec) {
    const v = voltsBetween(res, spec.volts[0], spec.volts[1])
    if (v === null) throw new Error(`no volts between ${spec.volts.join(' and ')}`)
    return { quantity: 'volts', value: v }
  }
  const [a, b] = spec.amps
  const w = closed.wires.find((x) => (x.from === a && x.to === b) || (x.from === b && x.to === a))
  if (!w) throw new Error(`no wire between ${a} and ${b}`)
  const i = wireAmps(res, w.id)
  if (i === null) throw new Error(`no current in the wire ${a}–${b}`)
  return { quantity: 'amps', value: i }
}

/** Where the kid puts the probes or taps, by project: guided step index -> spec, and the challenge's. */
export const METERING_3: Record<string, { guided: Record<number, MeterSpec>; challenge?: MeterSpec }> = {
  'w3-p1': {
    // Step 2 is read with only the battery on the bench: a lamp loop loads it to 2.7 V.
    guided: { 1: { volts: ['bat:a', 'bat:b'], on: () => w3([bat(3)], []) }, 3: { amps: ['bat:a', 'l:a'] } },
    challenge: { volts: ['bat:a', 'b2:b'] },
  },
  'w3-p3': {
    // The wire into the base, and the wire from the 330 Ω resistor to the LED.
    guided: { 2: { amps: ['rb:b', 't:b'] }, 3: { amps: ['r:b', 'led:a'] } },
  },
}
