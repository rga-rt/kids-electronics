import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import Tray from '~/components/workbench/Tray.vue'
import type { TrayItem } from '~/lib/circuit/doc'

// Chrome can drop the synthesized click after a touch (seen on CI: a tray tap right after drawing a wire
// added nothing): tap-to-place must work from the touch itself.
const items: TrayItem[] = [{ kind: 'lamp' }, { kind: 'buzzer' }]
const ptr = (type: string, o: PointerEventInit = {}) =>
  new PointerEvent(type, { pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: 10, clientY: 10, bubbles: true, ...o })

async function mount() {
  const w = await mountSuspended(Tray, { props: { items } })
  const [lamp, buzzer] = w.findAll('[data-tray-item]').map((b) => b.element)
  return { w, lamp: lamp!, buzzer: buzzer! }
}
const lift = (el: Element, o: PointerEventInit = {}) => {
  el.dispatchEvent(ptr('pointerdown', o))
  el.dispatchEvent(ptr('pointerup', o))
}
const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }))

describe('Tray touch taps', () => {
  it('a touch lift places the part even when no click event follows', async () => {
    const { w, buzzer } = await mount()
    lift(buzzer)
    expect(w.emitted('pick')).toEqual([[items[1]]])
  })

  it('places once when the browser also sends its click', async () => {
    const { w, buzzer } = await mount()
    lift(buzzer)
    click(buzzer)
    expect(w.emitted('pick')).toHaveLength(1)
  })

  it('two quick taps place two parts', async () => {
    const { w, buzzer } = await mount()
    for (let i = 0; i < 2; i++) {
      lift(buzzer)
      click(buzzer)
    }
    expect(w.emitted('pick')).toHaveLength(2)
  })

  it('mouse and keyboard still place through the click', async () => {
    const { w, lamp } = await mount()
    lift(lamp, { pointerType: 'mouse' })
    expect(w.emitted('pick')).toBeUndefined()
    click(lamp)
    click(lamp) // keyboard: a click with no pointer
    expect(w.emitted('pick')).toHaveLength(2)
  })

  // Past the drag threshold but still within the tap's slop: it is a drag, so the tap stays out of it.
  it('a short drag places nothing by tap', async () => {
    const { w, lamp } = await mount()
    lamp.dispatchEvent(ptr('pointerdown'))
    lamp.dispatchEvent(ptr('pointermove', { clientX: 19 }))
    lamp.dispatchEvent(ptr('pointerup', { clientX: 19 }))
    expect(w.emitted('pick')).toBeUndefined()
  })

  it('a drag, a cancelled touch and another finger lifting place nothing by tap', async () => {
    const { w, lamp, buzzer } = await mount()
    lamp.dispatchEvent(ptr('pointerdown'))
    lamp.dispatchEvent(ptr('pointermove', { clientX: 60 }))
    lamp.dispatchEvent(ptr('pointerup', { clientX: 60 }))
    lamp.dispatchEvent(ptr('pointerdown'))
    lamp.dispatchEvent(ptr('pointercancel'))
    lamp.dispatchEvent(ptr('pointerdown'))
    buzzer.dispatchEvent(ptr('pointerup', { pointerId: 8, isPrimary: false }))
    expect(w.emitted('pick')).toBeUndefined()
  })
})
