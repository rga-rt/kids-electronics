import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Pragmatic static guard: the app must not rely on Nuxt auto-imports.
const root = resolve(__dirname, '../..')

const AUTO_IMPORTS = [
  'ref', 'computed', 'watch', 'onMounted', 'useI18n', 'useNuxtApp', 'navigateTo', 'defineStore',
  'useRouter', 'useRoute', 'defineNuxtPlugin', 'definePageMeta', 'storeToRefs',
]
// Built-ins that need no import in a template.
const BUILTIN_TAGS = new Set(['Transition', 'TransitionGroup', 'KeepAlive', 'Teleport', 'Suspense'])
const SOURCE_DIRS = ['pages', 'components', 'composables', 'stores', 'plugins']
const SOURCE_FILES = ['app.vue']

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : /\.(vue|ts)$/.test(name) ? [p] : []
  })
}

const files = [...SOURCE_FILES.map((f) => join(root, f)), ...SOURCE_DIRS.flatMap((d) => walk(join(root, d)))]

// Drop comments and string/template literals so identifiers inside them do not count.
function stripNoise(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, '""')
}

function split(file: string): { script: string; template: string } {
  const src = readFileSync(file, 'utf8')
  if (!file.endsWith('.vue')) return { script: src, template: '' }
  const scripts = [...src.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n')
  const tpl = src.match(/<template>([\s\S]*)<\/template>\s*(?:<style[\s\S]*)?$/)
  return { script: scripts, template: tpl ? tpl[1]! : '' }
}

function importedNames(script: string): Set<string> {
  const names = new Set<string>()
  for (const m of script.matchAll(/import\s+(?:type\s+)?([^'"]+?)\s+from\s+['"][^'"]+['"]/g)) {
    for (const n of m[1]!.split(/[\s,{}*]+/)) if (n && n !== 'as' && n !== 'type') names.add(n)
  }
  return names
}

describe('nuxt.config.ts', () => {
  const config = readFileSync(join(root, 'nuxt.config.ts'), 'utf8')
  it('disables auto-imports', () => expect(config).toMatch(/autoImport:\s*false/))
  it('disables component auto-registration', () => expect(config).toMatch(/dirs:\s*\[\s*\]/))
})

describe('explicit imports', () => {
  it('scans some files', () => expect(files.length).toBeGreaterThan(5))

  it.each(files.map((f) => [f.slice(root.length + 1), f]))('%s imports what it uses', (rel, file) => {
    const { script, template } = split(file!)
    const code = stripNoise(script)
    const imported = importedNames(script)
    // Names declared locally (const/function) are not auto-imports.
    const declared = (n: string) => new RegExp(`\\b(?:const|let|var|function)\\s+${n}\\b`).test(code)

    for (const id of AUTO_IMPORTS) {
      const used = new RegExp(`(?<![.\\w$])${id}\\(`).test(code)
      expect(!used || imported.has(id) || declared(id), `${rel} uses ${id}() without importing it`).toBe(true)
    }

    for (const m of stripNoise(template).matchAll(/<([A-Z][A-Za-z0-9]*)[\s/>]/g)) {
      const tag = m[1]!
      expect(BUILTIN_TAGS.has(tag) || imported.has(tag), `${rel} template uses <${tag}> without importing it`).toBe(true)
    }
  })
})
