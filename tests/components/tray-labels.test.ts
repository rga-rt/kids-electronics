import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import Tray from '~/components/workbench/Tray.vue'

describe('tray value labels', () => {
  it('shows resistor ohms and battery volts so kids can tell items apart', async () => {
    const w = await mountSuspended(Tray, {
      props: {
        items: [
          { kind: 'battery', params: { voltage: 3 } },
          { kind: 'battery', params: { voltage: 9 } },
          { kind: 'battery', params: { voltage: 1.5 } },
          { kind: 'resistor', params: { ohms: 330 } },
          { kind: 'resistor', params: { ohms: 1000 } },
          { kind: 'lamp', params: {} },
        ],
      },
    })
    const labels = w.findAll('[data-tray-item]').map((b) => b.find('[data-value]').exists() ? b.find('[data-value]').text() : '')
    expect(labels).toEqual(['3 V', '9 V', '1.5 V', '330 Ω', '1 kΩ', ''])
    expect(w.findAll('[data-tray-item]')[4]!.attributes('aria-label')).toBe('Resistencia, 1 kΩ')
  })

  it('shows the knob with its name, value and passive-part border', async () => {
    const w = await mountSuspended(Tray, { props: { items: [{ kind: 'knob', params: { ohms: 1000 } }] } })
    const item = w.find('[data-tray-item="knob"]')
    expect(item.attributes('aria-label')).toBe('Perilla, 1 kΩ')
    expect(item.find('[data-value]').text()).toBe('1 kΩ')
    expect(item.classes()).toContain('border-yellow')
    expect(item.find('svg').element.children.length).toBeGreaterThan(0)
  })

  it('shows the buzzer and the motor with their names and the mockup legend colours', async () => {
    const w = await mountSuspended(Tray, { props: { items: [{ kind: 'buzzer' }, { kind: 'motor' }] } })
    for (const [kind, name, border] of [['buzzer', 'Zumbador', 'border-lime'], ['motor', 'Motor', 'border-yellow']] as const) {
      const item = w.find(`[data-tray-item="${kind}"]`)
      expect(item.attributes('aria-label')).toBe(name)
      expect(item.classes()).toContain(border)
      expect(item.find('[data-value]').exists()).toBe(false)
      expect(item.find('svg').element.children.length).toBeGreaterThan(0)
    }
  })

  it('shows the transistor with its name, the lime border and its labelled pins', async () => {
    const w = await mountSuspended(Tray, { props: { items: [{ kind: 'transistor' }] } })
    const item = w.find('[data-tray-item="transistor"]')
    expect(item.attributes('aria-label')).toBe('Transistor')
    expect(item.classes()).toContain('border-lime')
    expect(item.find('[data-value]').exists()).toBe(false)
    expect(item.findAll('[data-pin-label]').map((t) => t.text())).toEqual(['B', 'C', 'E'])
  })

  it('names each LED colour, and paints the LED art in it', async () => {
    const w = await mountSuspended(Tray, {
      props: { items: (['red', 'yellow', 'green', 'blue'] as const).map((color) => ({ kind: 'led' as const, params: { color } })) },
    })
    const items = w.findAll('[data-tray-item]')
    expect(items.map((b) => b.attributes('aria-label'))).toEqual(['LED, rojo', 'LED, amarillo', 'LED, verde', 'LED, azul'])
    expect(items.map((b) => b.find('[data-led-color]').attributes('data-led-color'))).toEqual(['red', 'yellow', 'green', 'blue'])
  })

  it('the free-play tray is compact (icons and value tags, names for screen readers) and wraps', async () => {
    const { FREE_PLAY_TRAY } = await import('~/content/parts')
    const w = await mountSuspended(Tray, { props: { items: FREE_PLAY_TRAY } })
    expect(w.find('[role="toolbar"]').attributes('data-compact')).toBe('true')
    expect(w.find('[role="toolbar"]').classes()).toContain('flex-wrap')
    for (const b of w.findAll('[data-tray-item]')) {
      expect(b.attributes('aria-label')).toBeTruthy()
      expect(b.classes()).toContain('min-h-12')
      expect(b.classes()).toContain('min-w-12')
    }
  })
})
