import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const css = readFileSync(resolve(process.cwd(), 'assets/css/main.css'), 'utf8')
const config = readFileSync(resolve(process.cwd(), 'nuxt.config.ts'), 'utf8')

describe('tailwind theme', () => {
  it('imports tailwindcss', () => {
    expect(css).toMatch(/@import\s+["']tailwindcss["']/)
  })

  it.each([
    ['night', '#17164a'],
    ['night-2', '#2a2880'],
    ['panel', '#22216a'],
    ['lime', '#b6ff3b'],
    ['cyan', '#3ee6ff'],
    ['magenta', '#ff4fd8'],
    ['yellow', '#ffe14d'],
    ['lilac', '#b89cff'],
    ['mint', '#5cffc0'],
    ['amber', '#ffa63d'],
  ])('defines --color-%s as %s', (name, hex) => {
    expect(css.toLowerCase()).toContain(`--color-${name}: ${hex};`)
  })

  it('defines Baloo 2 as font-sans', () => {
    expect(css).toContain('--font-sans: "Baloo 2", system-ui, sans-serif;')
  })

  it('registers the tailwind vite plugin', () => {
    expect(config).toContain('@tailwindcss/vite')
    expect(config).toMatch(/tailwindcss\(\)/)
  })
})
