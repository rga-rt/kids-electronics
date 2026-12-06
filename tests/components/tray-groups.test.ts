import { describe, it, expect } from 'vitest'
import type { VueWrapper } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import Tray from '~/components/workbench/Tray.vue'
import { FREE_PLAY_TRAY } from '~/content/parts'
import { PART_DEFS } from '~/lib/circuit/parts'
import type { TrayItem } from '~/lib/circuit/doc'

type W = VueWrapper
const tabs = (w: W) => w.findAll('[data-tray-group]')
const kinds = (w: W) => w.findAll('[data-tray-item]').map((b) => b.attributes('data-tray-item'))

describe('Tray groups', () => {
  it('Taller libre has 22 items', () => {
    expect(FREE_PLAY_TRAY).toHaveLength(22)
    expect(PART_DEFS.battery.group).toBe('power')
  })

  it('a 22-item tray shows four tabs and reaches every item through them', async () => {
    const w = await mountSuspended(Tray, { props: { items: FREE_PLAY_TRAY } })
    const ts = tabs(w)
    expect(ts.map((t) => t.attributes('data-tray-group'))).toEqual(['power', 'control', 'output', 'parts'])
    expect(w.find('[role="tablist"]').exists()).toBe(true)
    for (const t of ts) expect(t.classes().join(' ')).toMatch(/min-h-11|min-h-12/)
    const seen: number[] = []
    for (const t of ts) {
      await t.trigger('click')
      for (const b of w.findAll('[data-tray-item]')) seen.push(Number(b.attributes('data-index')))
    }
    expect(seen.sort((a, b) => a - b)).toEqual(FREE_PLAY_TRAY.map((_, i) => i))
  })

  it('an item keeps its index into items in the pick event', async () => {
    const w = await mountSuspended(Tray, { props: { items: FREE_PLAY_TRAY } })
    await tabs(w)[3]!.trigger('click')
    const ldr = w.find('[data-tray-item="ldr"]')
    await ldr.trigger('click')
    expect(w.emitted('pick')![0]).toEqual([FREE_PLAY_TRAY.find((i) => i.kind === 'ldr')])
  })

  it('a highlight in a hidden group switches to that group', async () => {
    const idx = FREE_PLAY_TRAY.findIndex((i) => i.kind === 'transistor')
    const w = await mountSuspended(Tray, { props: { items: FREE_PLAY_TRAY, highlight: [] } })
    expect(kinds(w)).not.toContain('transistor')
    await w.setProps({ highlight: [idx] })
    expect(kinds(w)).toContain('transistor')
    expect(w.find('[data-tray-group="parts"]').attributes('aria-selected')).toBe('true')
  })

  it('arrow keys move between tabs', async () => {
    const w = await mountSuspended(Tray, { props: { items: FREE_PLAY_TRAY } })
    await tabs(w)[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(w.find('[data-tray-group="control"]').attributes('aria-selected')).toBe('true')
  })

  it('a 16-item tray has no tabs and shows everything', async () => {
    const items: TrayItem[] = FREE_PLAY_TRAY.slice(0, 16)
    const w = await mountSuspended(Tray, { props: { items } })
    expect(tabs(w)).toHaveLength(0)
    expect(w.findAll('[data-tray-item]')).toHaveLength(16)
  })
})
