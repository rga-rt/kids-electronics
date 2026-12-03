import { describe, it, expect } from 'vitest'
import { LAUNCH_HOLD_MS, useLaunch } from '../../composables/useLaunch'
import es from '../../locales/es.json'
import en from '../../locales/en.json'

describe('useLaunch', () => {
  it('launches once, after the motor has been ready for 400 ms', () => {
    expect(LAUNCH_HOLD_MS).toBe(400)
    const { step, launched } = useLaunch()
    expect(step('m', true, 300)).toBe(false)
    expect(launched.value.has('m')).toBe(false)
    expect(step('m', true, 100)).toBe(true)
    expect(launched.value.has('m')).toBe(true)
    expect(step('m', true, 400)).toBe(false)
    expect(step('m', true, 4000)).toBe(false)
  })

  it('launches again after the power drops and comes back', () => {
    const { step, launched } = useLaunch()
    expect(step('m', true, 400)).toBe(true)
    expect(step('m', false, 16)).toBe(false)
    expect(launched.value.has('m')).toBe(false)
    expect(step('m', true, 399)).toBe(false)
    expect(step('m', true, 1)).toBe(true)
  })

  it('starts the 400 ms over when the power drops early', () => {
    const { step } = useLaunch()
    step('m', true, 300)
    step('m', false, 0)
    expect(step('m', true, 300)).toBe(false)
    expect(step('m', true, 100)).toBe(true)
  })

  it('times each motor on its own', () => {
    const { step, launched } = useLaunch()
    step('m1', true, 300)
    expect(step('m2', true, 100)).toBe(false)
    expect(step('m1', true, 100)).toBe(true)
    expect([...launched.value]).toEqual(['m1'])
  })
})

describe('the launch tag', () => {
  it('is worded in both languages', () => {
    expect(es.workbench.launched).toBe('¡Despegó!')
    expect(en.workbench.launched).toBe('Liftoff!')
  })
})
