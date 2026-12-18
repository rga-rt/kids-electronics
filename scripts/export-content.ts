// Writes the Spanish text of each world to docs/content-review/world-<n>-es.md, and the discovery badges to
// docs/content-review/discoveries-es.md (Spanish and English side by side), and the World 1 skip offer to
// docs/content-review/skip-world-1-es.md, and the progress-code (backup) screens to docs/content-review/backup-es.md, the capacitor's card and labels to docs/content-review/capacitor-es.md, and the 555's and the
// counter's cards and pins to docs/content-review/timer555-es.md and counter-es.md, for review.
// Run with: npx tsx scripts/export-content.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WORLD_1 } from '../content/world-1'
import { WORLD_2 } from '../content/world-2'
import { WORLD_3 } from '../content/world-3'
import { WORLD_4 } from '../content/world-4'
import type { Project } from '../content/schema'
import { DISCOVERIES } from '../content/discoveries'
import { COMPONENT_CARDS } from '../content/components'
import type { TrayItem } from '../lib/circuit/doc'
import { valueLabel } from '../lib/circuit/values'
import es from '../locales/es.json'
import en from '../locales/en.json'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// Just enough of vue-i18n for the value tags: "units.volts" with {value}, from the Spanish messages (or the English ones).
const t = (key: string, named: Record<string, unknown> = {}, messages: object = es): string => {
  const msg = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], messages)
  return String(msg).replace(/\{(\w+)\}/g, (_, n: string) => String(named[n]))
}

function trayLine(tray: TrayItem[]): string {
  return tray
    .map((i) => {
      const name = COMPONENT_CARDS[i.kind].name.es
      const value = valueLabel(t, 'es', i.kind, i.params ?? {})
      return value ? `${name} (${value})` : name
    })
    .join(', ')
}

function exportWorld(n: number, title: string, projects: Project[]) {
  const out = resolve(root, `docs/content-review/world-${n}-es.md`)
  const lines: string[] = [
    `# Mundo ${n}: ${title} (texto en español para revisión)`,
    '',
    '`{name}` se reemplaza por el nombre del niño o la niña.',
    '',
  ]

  for (const p of projects) {
    lines.push(
      `## ${p.order}. ${p.title.es}`,
      '',
      p.intro.es,
      '',
      `**Piezas:** ${trayLine(p.tray)}`,
      '',
      '### Paso a paso',
      '',
      ...p.guided.map((s, i) => `${i + 1}. ${s.text.es}`),
      '',
      '### Reto',
      '',
      `**${p.challenge.goal.es}**`,
      '',
      `**Piezas:** ${trayLine(p.challenge.tray)}`,
      '',
      '### Pistas',
      '',
      ...p.challenge.hints.map((h, i) => `${i + 1}. ${h.es}`),
      '',
      '### Lo que aprendiste',
      '',
      p.learned.es,
      '',
    )
  }

  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, lines.join('\n'))
  console.log(`Wrote ${out}`)
}

exportWorld(1, 'El circuito', WORLD_1)
exportWorld(2, 'Control', WORLD_2)
exportWorld(3, 'Sensores', WORLD_3)
exportWorld(4, 'Tiempo', WORLD_4)

// The discovery badges: what Gino reads to check the Spanish (the English is there to compare the meaning).
function exportDiscoveries() {
  const out = resolve(root, 'docs/content-review/discoveries-es.md')
  const lines: string[] = [
    '# Descubrimientos (texto para revisión)',
    '',
    'Cada descubrimiento se gana probando cosas en el Taller libre. **Nombre**: el título de la tarjeta. **Al encontrarlo**: lo que pasó, se muestra una vez ganado. **Acertijo**: se muestra mientras no se encuentra, sin dar pasos. Cada texto tiene como máximo 25 palabras.',
    '',
  ]
  DISCOVERIES.forEach((d, i) => {
    lines.push(
      `## ${i + 1}. ${d.name.es} (\`${d.id}\`)`,
      '',
      `- **Nombre:** ${d.name.es}`,
      `- **Al encontrarlo:** ${d.found.es}`,
      `- **Acertijo:** ${d.riddle.es}`,
      '',
      `- Name: ${d.name.en}`,
      `- Found: ${d.found.en}`,
      `- Riddle: ${d.riddle.en}`,
      '',
    )
  })
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, lines.join('\n'))
  console.log(`Wrote ${out}`)
}

exportDiscoveries()

// The offer to skip World 1 (11+ kids), in Spanish and English: what Gino reads to check the Spanish.
function exportSkip() {
  const out = resolve(root, 'docs/content-review/skip-world-1-es.md')
  const keys = ['title', 'body', 'yes', 'no', 'back'] as const
  const label: Record<(typeof keys)[number], string> = { title: 'Título', body: 'Texto', yes: 'Botón "sí"', no: 'Botón "no"', back: 'Enlace para volver' }
  const lines: string[] = [
    '# Saltar el Mundo 1 (texto para revisión)',
    '',
    'Se muestra en el mapa a los niños de 11 años o más que aún no tienen estrellas en el Mundo 1. El enlace para volver aparece junto al Mundo 1 después de elegir "sí".',
    '',
    ...keys.map((k) => `- **${label[k]}:** ${es.map.skip[k]}`),
    '',
    ...keys.map((k) => `- ${k}: ${en.map.skip[k]}`),
    '',
  ]
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, lines.join('\n'))
  console.log(`Wrote ${out}`)
}

exportSkip()

// The progress code (backup and restore) texts, in Spanish and English: what Gino reads to check the Spanish.
function exportBackup() {
  const out = resolve(root, 'docs/content-review/backup-es.md')
  type Msg = Record<string, unknown>
  const section = (title: string, rows: [string, (m: Msg) => unknown][]): string[] => {
    const lines = [`## ${title}`, '']
    for (const [label, get] of rows) lines.push(`- **${label}**`, `  - ES: ${String(get(es.backup))}`, `  - EN: ${String(get(en.backup))}`)
    return [...lines, '']
  }
  const r = (m: Msg) => m.restore as Msg
  const lines: string[] = [
    '# Guardar y recuperar el progreso (texto para revisión)',
    '',
    'El código de progreso lo guarda un adulto (o el niño) para recuperar estrellas y descubrimientos en otro dispositivo. `{name}` es el nombre del niño; `{n}` es una cantidad. Los plurales van separados por " | " (cero | uno | varios).',
    '',
    ...section('Botón en el mapa y enlaces', [
      ['Botón del mapa (junto a Taller libre)', (m) => m.button],
      ['Enlace en la pantalla de jugadores y en la bienvenida', (m) => r(m).link],
    ]),
    ...section('Pantalla "Guardar mi progreso" (/respaldo)', [
      ['Título', (m) => m.title],
      ['Explicación', (m) => m.hint],
      ['Nombre accesible del código', (m) => m.codeLabel],
      ['Botón copiar', (m) => m.copy],
      ['Aviso al copiar', (m) => m.copied],
      ['Si no se pudo copiar solo', (m) => m.select],
      ['Texto bajo el QR', (m) => m.qr],
    ]),
    ...section('Aviso en iPhone y iPad (mapa)', [
      ['Título', (m) => (m.reminder as Msg).title],
      ['Texto', (m) => (m.reminder as Msg).body],
      ['Botón "guardar"', (m) => (m.reminder as Msg).save],
      ['Botón "ahora no"', (m) => (m.reminder as Msg).later],
    ]),
    ...section('Pantalla "Recuperar mi progreso" (/restaurar)', [
      ['Título', (m) => r(m).title],
      ['Instrucción sobre el campo', (m) => r(m).hint],
      ['Ejemplo dentro del campo vacío', (m) => r(m).placeholder],
      ['Edad (plural)', (m) => r(m).age],
      ['Proyectos (plural)', (m) => r(m).projects],
      ['Descubrimientos (plural)', (m) => r(m).discoveries],
      ['Perfil que ya existe aquí', (m) => r(m).known],
      ['Jugador nuevo en este dispositivo', (m) => r(m).fresh],
      ['Botón', (m) => r(m).button],
      ['Mensaje al terminar', (m) => r(m).done],
      ['Si no se pudo guardar', (m) => r(m).importFailed],
      ['Botón "ir al mapa" (sin almacenamiento)', (m) => r(m).toMap],
    ]),
    ...section('Errores del código', [
      ['Otra versión de Chispa', (m) => (r(m).error as Msg).version],
      ['Error de escritura (suma de control)', (m) => (r(m).error as Msg).checksum],
      ['No se pudo leer', (m) => (r(m).error as Msg).format],
      ['Texto demasiado largo', (m) => (r(m).error as Msg).tooLong],
    ]),
  ]
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, lines.join('\n'))
  console.log(`Wrote ${out}`)
}

exportBackup()

// The capacitor's texts (card, button labels, units), in Spanish and English: what Gino reads to check the Spanish.
function exportCapacitor() {
  const out = resolve(root, 'docs/content-review/capacitor-es.md')
  const card = COMPONENT_CARDS.capacitor
  const fmt = (lang: 'es' | 'en') => (key: string, named: Record<string, unknown> = {}): string => t(key, named, lang === 'es' ? es : en)
  const row = (label: string, get: (l: 'es' | 'en') => string): string[] => [`- **${label}**`, `  - ES: ${get('es')}`, `  - EN: ${get('en')}`]
  const lines: string[] = [
    '# Capacitor (texto para revisión)',
    '',
    'La tarjeta de la pieza, los botones de la pieza seleccionada y las unidades. Cada texto de la tarjeta tiene como máximo 25 palabras.',
    '',
    '## Tarjeta',
    '',
    ...row('Nombre', (l) => card.name[l]),
    ...row('Qué es', (l) => card.what[l]),
    ...row('Qué hace', (l) => card.does[l]),
    ...row('Prueba', (l) => card.try[l]),
    ...row('Unidades', (l) => card.unitsNote![l]),
    '',
    '## Botones y unidades',
    '',
    ...row('Nombre en la bandeja', (l) => fmt(l)('parts.capacitor')),
    ...row('Botón del tamaño (ejemplo con 100 µF)', (l) => fmt(l)('actions.capacitance', { value: fmt(l)('units.microfarads', { value: 100 }) })),
    ...row('Botón de vaciar', (l) => fmt(l)('actions.empty')),
    ...row('Unidad', (l) => fmt(l)('units.microfarads', { value: '{valor}' })),
    '',
  ]
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, lines.join('\n'))
  console.log(`Wrote ${out}`)
}

exportCapacitor()

// A chip's texts (card, tray name, every pin's name for screen readers), in Spanish and English: the 555 and the counter.
function exportChip(kind: 'timer555' | 'counter4017', file: string, title: string, note: string, pins: readonly string[]) {
  const out = resolve(root, `docs/content-review/${file}`)
  const card = COMPONENT_CARDS[kind]
  const fmt = (lang: 'es' | 'en') => (key: string, named: Record<string, unknown> = {}): string => t(key, named, lang === 'es' ? es : en)
  const row = (label: string, get: (l: 'es' | 'en') => string): string[] => [`- **${label}**`, `  - ES: ${get('es')}`, `  - EN: ${get('en')}`]
  const lines: string[] = [
    `# ${title} (texto para revisión)`,
    '',
    note,
    '',
    '## Tarjeta',
    '',
    ...row('Nombre', (l) => card.name[l]),
    ...row('Qué es', (l) => card.what[l]),
    ...row('Qué hace', (l) => card.does[l]),
    ...row('Prueba', (l) => card.try[l]),
    ...row('Unidades', (l) => card.unitsNote![l]),
    '',
    '## Bandeja y patas',
    '',
    ...row('Nombre en la bandeja', (l) => fmt(l)(`parts.${kind}`)),
    ...pins.flatMap((p) => row(`Pata ${p.toUpperCase()}`, (l) => fmt(l)(`terminal.${kind}${p}`))),
    '',
  ]
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, lines.join('\n'))
  console.log(`Wrote ${out}`)
}

exportChip('timer555', 'timer555-es.md', 'Temporizador 555', 'La tarjeta de la pieza y los nombres de sus seis patas. Cada texto de la tarjeta tiene como máximo 25 palabras. El descubrimiento "El reloj" está en discoveries-es.md.', ['Gnd', 'Trig', 'Out', 'Thr', 'Dis', 'Vcc'])
exportChip('counter4017', 'counter-es.md', 'Contador', 'La tarjeta de la pieza y los nombres de sus diez patas. Cada texto de la tarjeta tiene como máximo 25 palabras. El descubrimiento "Uno, dos, tres" está en discoveries-es.md.', ['Gnd', 'Vcc', 'Clk', 'Rst', 'Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5'])
