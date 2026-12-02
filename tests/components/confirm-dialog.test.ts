import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ConfirmDialog from '~/components/ConfirmDialog.vue'

const props = { title: 'T', body: 'B', confirmLabel: 'Sí', cancelLabel: 'No' }

describe('ConfirmDialog', () => {
  it('is a modal dialog that opens with focus on Cancel', async () => {
    const spy = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    const w = mount(ConfirmDialog, { props, attachTo: document.body })
    const d = document.querySelector('dialog')!
    expect(spy).toHaveBeenCalled()
    expect(d.hasAttribute('open')).toBe(true)
    spy.mockRestore()
    expect(document.activeElement?.textContent).toBe('No')
    w.unmount()
  })

  it('Escape cancels even when focus is outside the dialog', () => {
    const w = mount(ConfirmDialog, { props, attachTo: document.body })
    ;(document.activeElement as HTMLElement).blur()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(w.emitted('cancel')).toBeTruthy()
    w.unmount()
  })

  it('restores focus to the trigger when it closes', () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()
    const w = mount(ConfirmDialog, { props, attachTo: document.body })
    expect(document.activeElement).not.toBe(trigger)
    w.unmount()
    expect(document.activeElement).toBe(trigger)
    trigger.remove()
  })
})
