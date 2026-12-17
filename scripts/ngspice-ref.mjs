// Dev/CI tool (never shipped): regenerate tests/engine/reference/*.json with ngspice.
// Usage: node scripts/ngspice-ref.mjs   (Node >= 22.18 / 24 strips TS types natively)
import { spawnSync } from 'node:child_process'
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FIXTURES, TRAN_FIXTURES } from '../tests/engine/fixtures.ts'
import { BATTERY_R_INT, WIRE_R, LAMP_R, BUZZER_R, MOTOR_R, TOUCH_R, POT_MIN_R, NPN_IS, NPN_BF, NPN_BR, ledIs, CAP_ESR } from '../engine/models.ts'

const outDir = fileURLToPath(new URL('../tests/engine/reference/', import.meta.url))
const SIG = 4 // significant digits, keeps regeneration stable across ngspice builds
const FLOOR = 1e-9 // currents below this are numerical noise; stored as 0
/** The kinds written as a resistor of a fixed value (closed switches and buttons are wires). */
const FIXED_R = { wire: WIRE_R, switch: WIRE_R, button: WIRE_R, lamp: LAMP_R, buzzer: BUZZER_R, motor: MOTOR_R, touch: TOUCH_R, reed: WIRE_R }

const fmt = (x, floor = FLOOR) => (Math.abs(x) < floor ? 0 : Number(x.toPrecision(SIG)))
// A transient tail this small (a diode's leak while a fade ends) differs between ngspice builds in the 3rd digit, and
// tests/engine/reference-tran.test.ts treats anything under NOISE_A as zero anyway, so it is not recorded.
const TRAN_FLOOR = 1e-7

/**
 * Build a deck. Every part is wired through a 0 V sense source `v_<id>` (+ at the a side,
 * − at the b side) so its branch current is the a→b current. A battery is its own sense
 * source: V(+ = internal node) in series with r_int from a, so i(v_<id>) is a→b (negative
 * when delivering), matching the engine convention. A knob is two resistors meeting at its
 * slider, with the sense source in the a→w branch; a pin wired to nothing is just a node of its own. A transistor
 * is a `q` element with the sense source in its collector, so its current is the collector current into c.
 */
function deck(name, net, initial = {}) {
  const bat = net.parts.find((p) => p.kind === 'battery')
  const gnd = bat.nodes.b
  const nd = (n) => (n === gnd ? '0' : `n_${n}`)
  const lines = [`* ${name}`, '.options TEMP=27 reltol=1e-6 abstol=1e-15 vntol=1e-9']
  const models = new Set()
  const sensed = []
  for (const p of net.parts) {
    const id = p.id.toLowerCase()
    const a = nd(p.nodes.a)
    const b = nd(p.nodes.b)
    switch (p.kind) {
      case 'battery':
        lines.push(`r_${id} ${a} i_${id} ${BATTERY_R_INT[p.params.voltage]}`)
        lines.push(`v_${id} i_${id} ${b} DC ${p.params.voltage}`)
        sensed.push(p.id)
        continue
      case 'knob': {
        // Written out here rather than shared with the engine, so the reference checks the engine's formula.
        const { ohms, position } = p.params
        const w = nd(p.nodes.w)
        lines.push(`r_${id}_aw ${a} x_${id} ${Math.max(POT_MIN_R, ohms * position)}`)
        lines.push(`v_${id} x_${id} ${w} DC 0`)
        lines.push(`r_${id}_wb ${w} ${b} ${Math.max(POT_MIN_R, ohms * (1 - position))}`)
        sensed.push(p.id)
        continue
      }
      case 'ldr': {
        // The formula is written out here rather than shared with the engine, so the reference checks it.
        const light = Math.min(1, Math.max(0, p.params.light ?? 1))
        lines.push(`r_${id} ${a} x_${id} ${200000 * (300 / 200000) ** light}`)
        lines.push(`v_${id} x_${id} ${b} DC 0`)
        sensed.push(p.id)
        continue
      }
      case 'transistor': {
        if (!models.has('npn')) {
          models.add('npn')
          lines.push(`.model q_npn NPN(IS=${NPN_IS} BF=${NPN_BF} BR=${NPN_BR})`)
        }
        lines.push(`v_${id} ${nd(p.nodes.c)} x_${id} DC 0`)
        lines.push(`q_${id} x_${id} ${nd(p.nodes.b)} ${nd(p.nodes.e)} q_npn`)
        sensed.push(p.id)
        continue
      }
      case 'capacitor': {
        // ESR in series, then the capacitor starting at ic (the plates' volts), then the sense source.
        lines.push(`r_${id} ${a} e_${id} ${CAP_ESR}`)
        lines.push(`c_${id} e_${id} x_${id} ${p.params.farads} ic=${initial[p.id] ?? 0}`)
        lines.push(`v_${id} x_${id} ${b} DC 0`)
        lines.push(`e_${id} vt_${id} 0 ${a} ${b} 1`) // vt_<id> = the terminal voltage V(a) - V(b)
        sensed.push(p.id)
        continue
      }
      case 'switch':
      case 'button':
      case 'touch':
      case 'reed':
        if (p.params.closed !== true) continue
      // falls through
      case 'wire':
      case 'resistor':
      case 'lamp':
      case 'buzzer':
      case 'motor': {
        const r = p.kind === 'resistor' ? p.params.ohms : FIXED_R[p.kind]
        lines.push(`r_${id} ${a} x_${id} ${r}`)
        break
      }
      case 'led': {
        const color = p.params.color ?? 'red'
        if (!models.has(color)) {
          models.add(color)
          lines.push(`.model d_${color} D(IS=${ledIs(color).toExponential(12)} N=2)`)
        }
        lines.push(`d_${id} ${a} x_${id} d_${color}`)
        break
      }
      default:
        throw new Error(`unsupported kind ${p.kind}`)
    }
    lines.push(`v_${id} x_${id} ${b} DC 0`)
    sensed.push(p.id)
  }
  lines.push('.op', '.end')
  return { text: lines.join('\n') + '\n', sensed }
}

/**
 * A transient deck: the same wiring, `.tran` with `uic` (so `ic=` is the start) and a small max step, written to a
 * table by `wrdata`. Columns come in (time, value) pairs, in the order of `vectors`.
 */
function tranDeck(name, net, initial, samples, outFile) {
  const { text, sensed } = deck(name, net, initial)
  const last = Math.max(...samples)
  const caps = net.parts.filter((p) => p.kind === 'capacitor').map((p) => p.id)
  const vectors = [...sensed.map((id) => `i(v_${id.toLowerCase()})`), ...caps.map((id) => `v(vt_${id.toLowerCase()})`)]
  const body = text.replace('.op\n', '')
  const run = [`.tran 0.0005 ${last} 0 0.0005 uic`, '.control', 'run', 'linearize', `wrdata ${outFile} ${vectors.join(' ')}`, '.endc', '']
  return { text: body.replace('.end\n', run.join('\n') + '.end\n'), sensed, caps, vectors }
}

/** Read a wrdata table: the value of column `k` (0-based vector) at time `t`, or throw if the row is missing. */
function tableAt(rows, k, t) {
  const row = rows.find((r) => Math.abs(r[0] - t) < 1e-9)
  if (!row) throw new Error(`no row at t=${t}`)
  return row[2 * k + 1]
}

/** Parse `.op` source-current lines: `v_x#branch   1.23e-02` (lowercase names). */
function parseCurrents(out) {
  const cur = {}
  for (const line of out.split('\n')) {
    const m = line.match(/^\s*(\S+)#branch\s+(\S+)\s*$/i)
    if (m) cur[m[1].toLowerCase()] = Number(m[2])
  }
  return cur
}

const readRows = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => l.trim().split(/\s+/).map(Number))

mkdirSync(outDir, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'chispa-ngspice-'))
try {
  const ver = spawnSync('ngspice', ['-v'], { encoding: 'utf8' })
  if (ver.error) throw new Error('ngspice not found on PATH')
  console.log((ver.stdout || '').split('\n').find((l) => /ngspice-/.test(l)) ?? 'ngspice')
  for (const { name, net } of FIXTURES) {
    const { text, sensed } = deck(name, net)
    const file = join(tmp, `${name}.cir`)
    writeFileSync(file, text)
    const r = spawnSync('ngspice', ['-b', file], { encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`${name}: ngspice exit ${r.status}\n${r.stdout}\n${r.stderr}`)
    const cur = parseCurrents(r.stdout + '\n' + r.stderr)
    const parts = {}
    for (const p of net.parts) {
      const key = `v_${p.id.toLowerCase()}`
      if (sensed.includes(p.id)) {
        if (!(key in cur)) throw new Error(`${name}: no current for ${p.id}\n${r.stdout}\n${r.stderr}`)
        parts[p.id] = { current: fmt(cur[key]) }
      } else parts[p.id] = { current: 0 } // open switch/button
    }
    writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ parts }, null, 2) + '\n')
    console.log(`wrote ${name}.json`)
  }
  for (const { name, net, samples, initial } of TRAN_FIXTURES) {
    const out = join(tmp, `tran-${name}.txt`)
    const { text, sensed, caps, vectors } = tranDeck(name, net, initial, samples, out)
    const file = join(tmp, `tran-${name}.cir`)
    writeFileSync(file, text)
    const r = spawnSync('ngspice', ['-b', file], { encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`${name}: ngspice exit ${r.status}\n${r.stdout}\n${r.stderr}`)
    const rows = readRows(out)
    const out2 = samples.map((t) => {
      const parts = {}
      for (const p of net.parts) {
        const i = sensed.indexOf(p.id)
        const part = { current: i < 0 ? 0 : fmt(tableAt(rows, i, t), TRAN_FLOOR) }
        if (caps.includes(p.id)) part.voltage = fmt(tableAt(rows, vectors.indexOf(`v(vt_${p.id.toLowerCase()})`), t))
        parts[p.id] = part
      }
      return { t, parts }
    })
    writeFileSync(join(outDir, `tran-${name}.json`), JSON.stringify({ samples: out2 }, null, 2) + '\n')
    console.log(`wrote tran-${name}.json`)
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
