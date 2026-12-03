import { describe, it, expect, vi } from 'vitest'
import { defineComponent, h, ref, withDirectives } from 'vue'
import { mount } from '@vue/test-utils'
import { vTap } from '~/lib/tap'

const touch = (type: string, x = 10) => new PointerEvent(type, { pointerType: 'touch', isPrimary: true, pointerId: 3, clientX: x, clientY: 10, bubbles: true })

function mountButton(fn: () => void, disabled = ref(false)) {
  const which = ref(fn)
  const w = mount(defineComponent({
    setup: () => () => withDirectives(h('button', { type: 'button', disabled: disabled.value }, 'ok'), [[vTap, which.value]]),
  }))
  return { w, el: w.get('button').element, which, disabled }
}

describe('v-tap', () => {
  it('runs on a touch lift alone, and once when the browser also clicks', () => {
    const fn = vi.fn()
    const { el } = mountButton(fn)
    el.dispatchEvent(touch('pointerdown'))
    el.dispatchEvent(touch('pointerup'))
    expect(fn).toHaveBeenCalledTimes(1)
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('mouse and keyboard go through the normal click', async () => {
    const fn = vi.fn()
    const { w } = mountButton(fn)
    await w.get('button').trigger('click')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('a slide is not a tap', () => {
    const fn = vi.fn()
    const { el } = mountButton(fn)
    el.dispatchEvent(touch('pointerdown'))
    el.dispatchEvent(touch('pointerup', 60))
    expect(fn).not.toHaveBeenCalled()
  })

  it('follows a new handler, ignores taps while disabled, and lets go on unmount', async () => {
    const a = vi.fn(), b = vi.fn()
    const { w, el, which, disabled } = mountButton(a)
    which.value = b
    await w.vm.$nextTick()
    el.dispatchEvent(touch('pointerdown'))
    el.dispatchEvent(touch('pointerup'))
    expect(a).not.toHaveBeenCalled()
    expect(b).toHaveBeenCalledTimes(1)
    disabled.value = true
    await w.vm.$nextTick()
    el.dispatchEvent(touch('pointerdown'))
    el.dispatchEvent(touch('pointerup'))
    expect(b).toHaveBeenCalledTimes(1)
    w.unmount()
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(b).toHaveBeenCalledTimes(1)
  })
})

describe('v-tap: the click that follows a tap', () => {
  it('is dropped even when it lands on another button the tap just put there', () => {
    const first = vi.fn(), second = vi.fn(), plain = vi.fn()
    const a = mountButton(first), b = mountButton(second)
    const other = document.createElement('button')
    other.addEventListener('click', plain)
    document.body.append(other, a.el, b.el)
    a.el.dispatchEvent(touch('pointerdown'))
    a.el.dispatchEvent(touch('pointerup'))
    expect(first).toHaveBeenCalledTimes(1)
    // The browser's click for that touch arrives on what now sits under the finger.
    b.el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }))
    expect(second).not.toHaveBeenCalled()
    // Only that one click: the next one goes through, and so does a click somewhere else.
    other.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }))
    expect(plain).toHaveBeenCalledTimes(1)
    a.el.dispatchEvent(touch('pointerdown'))
    a.el.dispatchEvent(touch('pointerup'))
    other.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 300, clientY: 10 }))
    expect(plain).toHaveBeenCalledTimes(2)
    other.remove()
  })

  it('never eats a real next tap when the browser skipped its click (a new press disarms the guard)', () => {
    const first = vi.fn(), plain = vi.fn()
    const a = mountButton(first)
    const trayItem = document.createElement('button') // a click-only control, e.g. a tray item
    trayItem.addEventListener('click', plain)
    document.body.append(trayItem, a.el)
    a.el.dispatchEvent(touch('pointerdown'))
    a.el.dispatchEvent(touch('pointerup'))
    expect(first).toHaveBeenCalledTimes(1)
    // No synthesized click arrives (busy page). The kid taps the control now under the finger.
    trayItem.dispatchEvent(touch('pointerdown'))
    trayItem.dispatchEvent(touch('pointerup'))
    trayItem.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }))
    expect(plain).toHaveBeenCalledTimes(1)
    trayItem.remove()
  })
})
