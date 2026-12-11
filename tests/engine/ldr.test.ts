import { describe, it, expect } from 'vitest'
import { solve } from '../../engine/solve'
import { MODELS } from '../../engine/parts'
import { ldrLight, ldrOhms } from '../../engine/parts/ldr'
import { derive } from '../../engine/derive'
import type { NetPart, Netlist } from '../../engine/types'
import { PART_DEFS, slideValue } from '../../lib/circuit/parts'
import { COMPONENT_CARDS } from '../../content/components'
import { ProjectSchema } from '../../content/schema'
import { WORLD_1 } from '../../content/world-1'

const ldr = (light?: unknown): NetPart => ({ id: 'S', kind: 'ldr', nodes: { a: 'p', b: 'n' }, params: light === undefined ? {} : { light: light as number } })
const onBattery = (light?: unknown): Netlist => ({
  parts: [{ id: 'B', kind: 'battery', nodes: { a: 'p', b: 'n' }, params: { voltage: 9 } }, ldr(light)],
})
function sensorOf(net: Netlist) {
  const r = solve(net)
  if (!r.ok) throw new Error(r.reason)
  return r.parts.S!
}
const ohms = (light?: unknown) => {
  const r = sensorOf(onBattery(light))
  return r.voltage / r.current
}

describe('light sensor', () => {
  it('goes from about 300 Ω in full light to about 200 kΩ in the dark, logarithmically', () => {
    expect(ldrOhms(1)).toBeCloseTo(300, 6)
    expect(ldrOhms(0)).toBeCloseTo(200000, 6)
    expect(ldrOhms(0.5)).toBeCloseTo(Math.sqrt(300 * 200000), 6)
  })

  it('has pins a and b and conducts by its light level', () => {
    expect(MODELS.ldr.pins).toEqual(['a', 'b'])
    expect(ohms(1)).toBeCloseTo(300, 3)
    expect(ohms(0)).toBeCloseTo(200000, 0)
  })

  it('is in full light when the level is missing or not a number, and clamps it to 0..1', () => {
    for (const bad of [undefined, Number.NaN, 'x']) expect(ohms(bad), String(bad)).toBeCloseTo(300, 3)
    expect(ldrLight({ params: { light: -1 } })).toBe(0)
    expect(ldrLight({ params: { light: 3 } })).toBe(1)
  })

  it('never overloads', () => {
    expect(derive(ldr(1), sensorOf(onBattery(1))).overloaded).toBe(false)
  })

  it('slides its light, where the knob slides its position', () => {
    expect(PART_DEFS.ldr.size).toEqual({ w: 88, h: 88 })
    expect(Object.keys(PART_DEFS.ldr.pins)).toEqual(['a', 'b'])
    expect(PART_DEFS.ldr.value).toBeUndefined()
    expect(PART_DEFS.ldr.slide).toBe('light')
    expect(PART_DEFS.knob.slide).toBe('position')
    expect(slideValue({ kind: 'ldr', params: {} })).toBe(1)
    expect(slideValue({ kind: 'knob', params: {} })).toBe(0.5)
    expect(slideValue({ kind: 'lamp', params: {} })).toBeNull()
  })

  it('has a card, and content may put it in a tray with a light level from 0 to 1', () => {
    expect(COMPONENT_CARDS.ldr.name).toEqual({ es: 'Sensor de luz', en: 'Light sensor' })
    const project = WORLD_1[0]!
    const withLight = (light: number) => ProjectSchema.safeParse({ ...project, tray: [{ kind: 'ldr', params: { light } }] }).success
    expect(withLight(0.2)).toBe(true)
    expect(withLight(1.2)).toBe(false)
  })
})
