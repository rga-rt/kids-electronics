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
})
