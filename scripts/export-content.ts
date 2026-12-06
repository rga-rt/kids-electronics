// Writes the Spanish text of each world to docs/content-review/world-<n>-es.md for review.
// Run with: npx tsx scripts/export-content.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WORLD_1 } from '../content/world-1'
import { WORLD_2 } from '../content/world-2'
import { WORLD_3 } from '../content/world-3'
import type { Project } from '../content/schema'
import { COMPONENT_CARDS } from '../content/components'
import type { TrayItem } from '../lib/circuit/doc'
import { valueLabel } from '../lib/circuit/values'
import es from '../locales/es.json'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// Just enough of vue-i18n for the value tags: "units.volts" with {value}, from the Spanish messages.
const t = (key: string, named: Record<string, unknown> = {}): string => {
  const msg = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], es)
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
