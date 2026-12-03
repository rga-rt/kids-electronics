import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { RouterView } from 'vue-router'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { useRouter } from '#imports'
import Workbench from '~/components/workbench/Workbench.vue'
import Tray from '~/components/workbench/Tray.vue'
import { partArt } from '~/components/workbench/partArt'
import BuzzerPart from '~/components/workbench/parts/BuzzerPart.vue'
import MotorPart from '~/components/workbench/parts/MotorPart.vue'
import { useWorkbenchStore } from '~/stores/workbench'
import { solve } from '~/engine/solve'
import { PART_DEFS } from '~/lib/circuit/parts'
import { FLIGHT_MS } from '~/composables/useLaunch'
import type { CircuitDoc, PlacedPart, Wire } from '~/lib/circuit/doc'
import { fakeAudio } from '../unit/fixtures/fake-audio'

const motion = vi.hoisted(() => ({ reduced: false }))
const audio = vi.hoisted(() => ({ ctx: null as AudioContext | null }))
vi.mock('~/composables/useMotion', () => ({ useMotion: () => ({ reduced: ref(motion.reduced) }) }))
vi.mock('~/lib/sound', () => ({ playSound: () => {}, sharedAudioContext: () => audio.ctx }))
vi.mock('~/composables/useSimulation', async () => {
  const { createSimulation } = await vi.importActual<typeof import('~/composables/useSimulation')>('~/composables/useSimulation')
  return {
    useSimulation: () => {
      const sim = createSimulation((m) => {
        if (m.type === 'solve') sim.receive({ type: 'result', seq: m.seq, result: solve(m.netlist) } as never)
      })
      return sim
    },
  }
})

const battery = (voltage: 3 | 9): PlacedPart => ({ id: 'bat', kind: 'battery', x: 150, y: 300, rotation: 0, params: { voltage } })
const part = (id: string, kind: 'buzzer' | 'motor' | 'switch' | 'lamp', x: number, y: number, params: PlacedPart['params'] = {}): PlacedPart =>
  ({ id, kind, x, y, rotation: 0, params })
const wires = (...pairs: Array<[Wire['from'], Wire['to']]>): Wire[] => pairs.map(([from, to], i) => ({ id: `w${i}`, from, to }))

/** Battery → switch → buzzer. */
const bell: CircuitDoc = {
  parts: [battery(9), part('sw', 'switch', 400, 100, { closed: true }), part('z1', 'buzzer', 600, 300)],
  wires: wires(['bat:a', 'sw:a'], ['sw:b', 'z1:a'], ['z1:b', 'bat:b']),
}
/** Battery → switch → motor; `flipped` puts the motor's + to the battery's −. */
function fan(voltage: 3 | 9, flipped = false, closed = true, rotation: 0 | 180 = 0): CircuitDoc {
  const [near, far] = flipped ? ['b', 'a'] : ['a', 'b']
  return {
    parts: [battery(voltage), part('sw', 'switch', 400, 100, { closed }), { ...part('m1', 'motor', 600, 300), rotation }],
    wires: wires(['bat:a', 'sw:a'], ['sw:b', `m1:${near}`], [`m1:${far}`, 'bat:b']),
  }
}

async function render(doc: CircuitDoc, props: Record<string, unknown> = {}) {
  const store = useWorkbenchStore()
  store.loadDoc(doc)
  const w = await mountSuspended(Workbench, { props })
  await flushPromises()
  const p = (id: string) => w.find(`[data-part-id="${id}"]`)
  return { w, store, p }
}
function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

let fake = fakeAudio()
enableAutoUnmount(afterEach)
beforeEach(() => {
  motion.reduced = false
  fake = fakeAudio()
  audio.ctx = fake.ctx
})
afterEach(() => { Reflect.deleteProperty(document, 'visibilityState') })

describe('the buzzer tone on the workbench', () => {
  it('sounds one tone for a powered buzzer, pitched by its level', async () => {
    const { p } = await render(bell)
    expect(fake.sounding()).toHaveLength(1)
    const level = Number(p('z1').attributes('data-lit'))
    expect(fake.sounding()[0]!.frequency.value).toBeCloseTo(600 + 400 * level, -1)
  })

  it('stays silent on a muted profile', async () => {
    await render(bell, { muted: true })
    expect(fake.oscillators).toHaveLength(0)
  })

  it('Review Focus 2: muting while it sounds silences it without a new result; unmuting brings it back', async () => {
    const { w } = await render(bell)
    await w.setProps({ muted: true })
    await flushPromises()
    expect(fake.sounding()).toEqual([])
    await w.setProps({ muted: false })
    await flushPromises()
    expect(fake.sounding()).toHaveLength(1)
  })

  it('Review Focus 2: opening the switch, removing or popping the buzzer silences it', async () => {
    const { store } = await render(bell)
    store.toggleSwitch('sw')
    await flushPromises()
    expect(fake.sounding()).toEqual([])
    store.toggleSwitch('sw')
    await flushPromises()
    expect(fake.sounding()).toHaveLength(1)
    store.health = { z1: { overloadedMs: 600, popped: true } }
    await flushPromises()
    expect(fake.sounding()).toEqual([])
    store.repair('z1')
    await flushPromises()
    expect(fake.sounding()).toHaveLength(1)
    store.removePart('z1')
    await flushPromises()
    expect(fake.sounding()).toEqual([])
  })

  it('Review Focus 2: unmounting the workbench silences it', async () => {
    const { w } = await render(bell)
    w.unmount()
    expect(fake.oscillators).toHaveLength(1)
    expect(fake.sounding()).toEqual([])
  })

  it('Review Focus 2: hiding the page silences it, also through new results; showing it resumes', async () => {
    const { store } = await render(bell)
    setVisibility('hidden')
    expect(fake.sounding()).toEqual([])
    store.toggleSwitch('sw')
    await flushPromises()
    store.toggleSwitch('sw')
    await flushPromises()
    expect(fake.sounding()).toEqual([])
    setVisibility('visible')
    expect(fake.sounding()).toHaveLength(1)
  })

  it('Review Focus 2: leaving the route silences it at once', async () => {
    const router = useRouter()
    const remove = router.addRoute({ path: '/test-bench', component: defineComponent({ render: () => h(Workbench) }) })
    await router.push('/test-bench')
    useWorkbenchStore().loadDoc(bell)
    const w = await mountSuspended(defineComponent({ render: () => h(RouterView) }), { route: '/test-bench' })
    await flushPromises()
    expect(fake.sounding()).toHaveLength(1)
    // Hold the navigation right after the leave guards: the bench is still mounted, and already quiet.
    const offResolve = router.beforeResolve(() => false)
    await router.push('/mapa')
    expect(w.find('[data-workbench]').exists()).toBe(true)
    expect(fake.sounding()).toEqual([])
    offResolve()
    remove()
  })
})

describe('buzzer art', () => {
  it('draws sound rings that grow and brighten with the level, none when quiet', async () => {
    const { store, p } = await render(bell)
    const rings = () => p('z1').find('[data-sound-rings]')
    const scale = () => Number(/scale\(([\d.]+)\)/.exec(rings().attributes('transform')!)![1])
    const loud = { scale: scale(), opacity: Number(rings().attributes('opacity')) }
    expect(rings().find('.ring-pulse').exists()).toBe(true)
    store.setParam('bat', { voltage: 3 })
    await flushPromises()
    expect(scale()).toBeLessThan(loud.scale)
    expect(Number(rings().attributes('opacity'))).toBeLessThan(loud.opacity)
    store.toggleSwitch('sw')
    await flushPromises()
    expect(rings().exists()).toBe(false)
  })

  it('keeps the rings still under reduced motion', async () => {
    motion.reduced = true
    const { p } = await render(bell)
    expect(p('z1').find('[data-sound-rings]').exists()).toBe(true)
    expect(p('z1').find('.ring-pulse').exists()).toBe(false)
  })
})

describe('the motor on the workbench', () => {
  it('has its own art, as the buzzer does', async () => {
    expect(partArt.motor).toBe(MotorPart)
    expect(partArt.buzzer).toBe(BuzzerPart)
    const tray = await mountSuspended(Tray, { props: { items: [{ kind: 'motor' }, { kind: 'buzzer' }] } })
    expect(tray.find('[data-tray-item="motor"] [data-fan]').exists()).toBe(true)
    expect(tray.find('[data-tray-item="motor"] [data-liftoff]').exists()).toBe(false)
    expect(tray.find('[data-tray-item="buzzer"] [data-sound-rings]').exists()).toBe(false)
  })

  it('marks pin a with the red + dot', async () => {
    const { p } = await render(fan(3))
    const dot = p('m1').find('[data-plus-dot] circle')
    expect(dot.attributes('fill')).toBe('var(--danger)')
    const pin = PART_DEFS.motor.pins.a!
    expect(Math.hypot(Number(dot.attributes('cx')) - pin.dx, Number(dot.attributes('cy')) - pin.dy)).toBeLessThan(24)
  })

  it('spins forward, backward when wired the other way, and not at all unpowered', async () => {
    const { store, p } = await render(fan(3))
    expect(p('m1').attributes('data-spin')).toBe('1')
    const blades = () => p('m1').find('[data-fan]')
    expect(blades().classes()).toContain('fan-spin')
    expect(blades().attributes('style')).toContain('animation-direction: normal')
    expect(blades().attributes('style')).toContain('animation-play-state: running')
    store.loadDoc(fan(3, true))
    await flushPromises()
    expect(p('m1').attributes('data-spin')).toBe('-1')
    expect(blades().attributes('style')).toContain('animation-direction: reverse')
    store.toggleSwitch('sw')
    await flushPromises()
    expect(p('m1').attributes('data-spin')).toBe('0')
    expect(blades().attributes('style')).toContain('animation-play-state: paused')
    // Other parts carry no spin.
    expect(p('bat').attributes('data-spin')).toBeUndefined()
  })

  it('turns faster with more level, keeping the same fan element', async () => {
    const { store, p } = await render(fan(3))
    const el = p('m1').find('[data-fan]').element
    const duration = () => parseFloat(/--fan-dur:\s*([\d.]+)s/.exec(p('m1').find('[data-fan]').attributes('style')!)![1]!)
    const slow = duration()
    store.setParam('bat', { voltage: 9 })
    await flushPromises()
    expect(duration()).toBeLessThan(slow)
    expect(p('m1').find('[data-fan]').element).toBe(el)
  })

  it('under reduced motion the fan is static and an arrow shows which way it turns', async () => {
    motion.reduced = true
    const { store, p } = await render(fan(3))
    expect(p('m1').find('[data-fan]').classes()).not.toContain('fan-spin')
    expect(p('m1').find('[data-spin-arrow]').attributes('data-spin-arrow')).toBe('1')
    store.loadDoc(fan(3, true))
    await flushPromises()
    expect(p('m1').find('[data-spin-arrow]').attributes('data-spin-arrow')).toBe('-1')
    store.toggleSwitch('sw')
    await flushPromises()
    expect(p('m1').find('[data-spin-arrow]').exists()).toBe(false)
  })
})

describe('the propeller launch', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] }) })
  afterEach(() => { vi.useRealTimers() })
  async function advance(ms: number) {
    await vi.advanceTimersByTimeAsync(ms)
    await flushPromises()
  }

  it('flies after 400 ms at 7 V or more, lands about a second later, and flies again after a new start', async () => {
    const { store, p } = await render(fan(9))
    const motor = () => p('m1')
    await advance(300)
    expect(motor().attributes('data-flying')).toBeUndefined()
    await advance(150)
    expect(motor().attributes('data-flying')).toBe('true')
    const flight = motor().find('[data-flight]')
    expect(flight.classes()).toContain('prop-flight')
    expect(flight.classes()).toContain('pointer-events-none')
    expect(motor().find('[data-liftoff]').exists()).toBe(false)
    await advance(FLIGHT_MS)
    expect(motor().attributes('data-flying')).toBeUndefined()
    expect(motor().find('[data-flight]').classes()).not.toContain('prop-flight')
    // Still powered: no second launch.
    await advance(2000)
    expect(motor().attributes('data-flying')).toBeUndefined()
    store.toggleSwitch('sw')
    await flushPromises()
    store.toggleSwitch('sw')
    await flushPromises()
    await advance(450)
    expect(motor().attributes('data-flying')).toBe('true')
  })

  it('a tap shorter than 400 ms does not launch; one that cuts the power mid-air still lands', async () => {
    const { store, p } = await render(fan(9))
    await advance(200)
    store.toggleSwitch('sw')
    await flushPromises()
    await advance(1000)
    expect(p('m1').attributes('data-flying')).toBeUndefined()
    store.toggleSwitch('sw')
    await flushPromises()
    await advance(450)
    store.toggleSwitch('sw')
    await flushPromises()
    expect(p('m1').attributes('data-flying')).toBe('true')
    await advance(FLIGHT_MS)
    expect(p('m1').attributes('data-flying')).toBeUndefined()
  })

  it('never launches below 7 V', async () => {
    const { p } = await render(fan(3))
    await advance(3000)
    expect(p('m1').attributes('data-flying')).toBeUndefined()
  })

  it('flies up the screen however the motor is turned', async () => {
    const { p } = await render(fan(9, false, true, 180))
    await advance(450)
    expect(p('m1').find('[data-upright]').attributes('transform')).toBe('rotate(-180)')
  })

  it('under reduced motion shows the "¡Despegó!" tag while launched, with no arc', async () => {
    motion.reduced = true
    const { store, p } = await render(fan(9))
    await advance(450)
    expect(p('m1').find('[data-flight]').classes()).not.toContain('prop-flight')
    const tag = () => p('m1').find('[data-liftoff]')
    expect(tag().text()).toBe('¡Despegó!')
    expect(tag().classes()).toContain('pointer-events-none')
    await advance(3000)
    expect(tag().exists()).toBe(true)
    store.toggleSwitch('sw')
    await flushPromises()
    await advance(FLIGHT_MS)
    expect(tag().exists()).toBe(false)
  })
})

describe('first light', () => {
  it('flashes lights, not the buzzer or the motor (a white burst would read as light)', async () => {
    const doc: CircuitDoc = {
      parts: [battery(3), part('l1', 'lamp', 500, 150), part('m1', 'motor', 500, 300), part('z1', 'buzzer', 500, 450)],
      wires: wires(['bat:a', 'l1:a'], ['l1:b', 'bat:b'], ['bat:a', 'm1:a'], ['m1:b', 'bat:b'], ['bat:a', 'z1:a'], ['z1:b', 'bat:b']),
    }
    const { w, p } = await render(doc, { celebrate: 0 })
    await w.setProps({ celebrate: 1 })
    await flushPromises()
    expect(p('l1').find('[data-light-flash]').exists()).toBe(true)
    expect(p('m1').find('[data-light-flash]').exists()).toBe(false)
    expect(p('z1').find('[data-light-flash]').exists()).toBe(false)
  })
})
