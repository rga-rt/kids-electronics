import { test, expect, type Page } from '@playwright/test'
import { onboard } from './helpers'

// 4x CPU throttle on a fast dev machine approximates the reference device (Galaxy Tab A7 Lite class): 16 ms x 4 = 64 ms.
// Shared CI runners are already several times slower than a dev machine, so 4x on top would overshoot the reference
// device; there the test runs unthrottled against the same 64 ms budget as a regression gate (the knob tests use
// KNOB_BUDGET). The engine's own CI proxy (< 4 ms per solve) lives in tests/engine/solve-linear.test.ts. The CDP throttle
// slows the page's main thread only, not the engine's Web Worker, so these gates time the main-thread work around a solve; the real tablet check still matters.
const THROTTLE = process.env.CI ? 1 : 4

test(`toggling a switch in a 50-part circuit relights the lamp in under 64 ms at ${THROTTLE}x CPU throttle (median)`, async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await page.goto('/dev/workbench?fixture=perf50')
  await expect(page.locator('[data-part-id]')).toHaveCount(50)
  await expect.poll(async () => Number(await page.locator('[data-part-id="lamp"]').getAttribute('data-lit'))).toBeGreaterThan(0.5)
  // The fixture must be able to sit still: a part that overloads would pop on a slow start (after 600 ms) and
  // leave the toggles with nothing to relight.
  await page.waitForTimeout(1000)
  await expect(page.locator('[data-part-id][data-state="ok"]')).toHaveCount(50)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })

  const times = await page.evaluate(async () => {
    const lamp = document.querySelector('[data-part-id="lamp"]')!
    const sw = document.querySelector('[data-part-id="sw"]')!
    const out: number[] = []
    for (let i = 0; i < 20; i++) {
      const before = lamp.getAttribute('data-lit')
      const changed = new Promise<number>((resolve) => {
        const mo = new MutationObserver(() => {
          if (lamp.getAttribute('data-lit') !== before) { mo.disconnect(); resolve(performance.now()) }
        })
        mo.observe(lamp, { attributes: true, attributeFilter: ['data-lit'] })
      })
      const t0 = performance.now()
      const opts = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX: 0, clientY: 0 }
      const r = sw.getBoundingClientRect()
      const at = { ...opts, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }
      sw.dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 1 }))
      sw.dispatchEvent(new PointerEvent('pointerup', at))
      out.push((await changed) - t0)
      await new Promise(r2 => setTimeout(r2, 100))
    }
    return out
  })
  const sorted = [...times].sort((a, b) => a - b)
  const median = (sorted[9]! + sorted[10]!) / 2
  console.log(`PERF toggle->lit median ${median.toFixed(1)} ms (min ${sorted[0]!.toFixed(1)}, max ${sorted[19]!.toFixed(1)}) at ${THROTTLE}x CPU`)
  expect(median).toBeLessThan(64)
})

/** Slides sensor `s` 20 times between 0.2 and 0.9 and times each slide until LED `eye` shows its new light; the median must stay under 64 ms. */
async function measureLightSlides(page: Page, label: string) {
  const turns = await page.evaluate(async () => {
    const eye = document.querySelector('[data-part-id="eye"]')!
    const sensor = document.querySelector('[data-part-id="s"]')!
    const track = sensor.querySelector('[data-light-track]')!
    const out: { ms: number; aimed: number; got: number }[] = []
    for (let i = 0; i < 20; i++) {
      const aimed = i % 2 === 0 ? 0.2 : 0.9
      const r = track.getBoundingClientRect()
      // The track is 44 canvas units wide, centred on the sensor: the slider reads light from the pointer's x.
      const perUnit = (sensor as unknown as SVGGraphicsElement).getScreenCTM()!.a
      const centreX = r.x + r.width / 2
      const opts = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientY: r.y + r.height / 2 }
      const on = (light: number) => ({ ...opts, clientX: centreX + (light - 0.5) * 44 * perUnit })
      const from = Number(sensor.getAttribute('data-light'))
      const before = eye.getAttribute('data-lit')
      const changed = new Promise<number>((resolve, reject) => {
        const mo = new MutationObserver(() => {
          if (eye.getAttribute('data-lit') !== before) { mo.disconnect(); resolve(performance.now()) }
        })
        mo.observe(eye, { attributes: true, attributeFilter: ['data-lit'] })
        setTimeout(() => reject(new Error(`slide ${i}: the LED never changed from ${before}`)), 5000)
      })
      const t0 = performance.now()
      track.dispatchEvent(new PointerEvent('pointerdown', { ...on(from), buttons: 1 }))
      track.dispatchEvent(new PointerEvent('pointermove', { ...on(aimed), buttons: 1 }))
      track.dispatchEvent(new PointerEvent('pointerup', on(aimed)))
      const ms = (await changed) - t0
      out.push({ ms, aimed, got: Number(sensor.getAttribute('data-light')) })
      await new Promise((r2) => setTimeout(r2, 100))
    }
    return out
  })
  for (const t of turns) expect(Math.abs(t.got - t.aimed)).toBeLessThan(0.06)
  await expect(page.locator('[data-part-id][data-state="popped"]')).toHaveCount(0)
  const sorted = turns.map((t) => t.ms).sort((a, b) => a - b)
  const median = (sorted[9]! + sorted[10]!) / 2
  console.log(`PERF ${label} median ${median.toFixed(1)} ms (min ${sorted[0]!.toFixed(1)}, max ${sorted[19]!.toFixed(1)}) at ${THROTTLE}x CPU`)
  expect(median).toBeLessThan(64)
}

test(`sliding a light sensor in a 50-part circuit relights the LED in under 64 ms at ${THROTTLE}x CPU throttle (median)`, async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await page.goto('/dev/workbench?fixture=perf50light')
  await expect(page.locator('[data-part-id]')).toHaveCount(50)
  await expect.poll(async () => Number(await page.locator('[data-part-id="eye"]').getAttribute('data-lit'))).toBeGreaterThan(0.05)
  await page.waitForTimeout(1000)
  await expect(page.locator('[data-part-id][data-state="ok"]')).toHaveCount(50)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })

  await measureLightSlides(page, 'light slider->LED')
})

const KNOB_FIXTURE = '/dev/workbench?fixture=perf50knobs'
// The knob tests swing the most on shared CI runners (about 21 to 87 ms for the same code), so CI only catches a large
// slowdown here. The 64 ms target still holds on a dev machine.
const KNOB_BUDGET = process.env.CI ? 100 : 64

/** The fixture is what the budget is quoted for: 50 parts, 4 knobs, 2 motors and 2 buzzers, all of them working. */
async function expectKnobFixture(page: Page) {
  await expect(page.locator('[data-part-id]')).toHaveCount(50)
  for (const [kind, n] of [['knob', 4], ['motor', 2], ['buzzer', 2]] as const) await expect(page.locator(`[data-part-id][data-kind="${kind}"]`)).toHaveCount(n)
  for (const id of ['m0', 'm1', 'bz0', 'bz1', 'l0', 'l19']) await expect.poll(async () => Number(await page.locator(`[data-part-id="${id}"]`).getAttribute('data-lit')), { message: id }).toBeGreaterThan(0)
}

/**
 * Turns knob k0 20 times on its dial, between 0.3 and 0.7, and times each turn from the finger going down to
 * the motor behind it showing its new speed (gesture, store, autosave watcher if any, worker solve, render).
 * Fails unless every turn landed where it was aimed and nothing popped.
 */
async function measureKnobTurns(page: Page, label: string) {
  // A real tap on an empty corner first: audio may only start after a gesture, and the buzzers' tones are part of the cost.
  const bench = (await page.locator('[data-workbench]').boundingBox())!
  await page.mouse.click(bench.x + 4, bench.y + 4)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })

  const turns = await page.evaluate(async () => {
    const motor = document.querySelector('[data-part-id="m0"]')!
    const knob = document.querySelector('[data-part-id="k0"]')!
    const cap = knob.querySelector('[data-knob-cap]')!
    const out: { ms: number; aimed: number; got: number }[] = []
    for (let i = 0; i < 20; i++) {
      const aimed = i % 2 === 0 ? 0.3 : 0.7
      const r = cap.getBoundingClientRect()
      const opts = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 }
      // The dial runs from -135 degrees (position 0) to +135 (position 1), clockwise from straight up.
      const on = (position: number) => {
        const a = ((2 * position - 1) * 135 * Math.PI) / 180
        return { ...opts, clientX: r.x + r.width / 2 + 0.4 * r.width * Math.sin(a), clientY: r.y + r.height / 2 - 0.4 * r.width * Math.cos(a) }
      }
      const from = Number(knob.getAttribute('data-position'))
      const before = motor.getAttribute('data-lit')
      const changed = new Promise<number>((resolve, reject) => {
        const mo = new MutationObserver(() => {
          if (motor.getAttribute('data-lit') !== before) { mo.disconnect(); resolve(performance.now()) }
        })
        mo.observe(motor, { attributes: true, attributeFilter: ['data-lit'] })
        setTimeout(() => reject(new Error(`turn ${i}: the motor never changed from ${before}`)), 5000)
      })
      const t0 = performance.now()
      cap.dispatchEvent(new PointerEvent('pointerdown', { ...on(from), buttons: 1 }))
      cap.dispatchEvent(new PointerEvent('pointermove', { ...on(aimed), buttons: 1 }))
      cap.dispatchEvent(new PointerEvent('pointerup', on(aimed)))
      const ms = (await changed) - t0
      out.push({ ms, aimed, got: Number(knob.getAttribute('data-position')) })
      await new Promise((r2) => setTimeout(r2, 100))
    }
    return out
  })
  for (const t of turns) expect(Math.abs(t.got - t.aimed)).toBeLessThan(0.05)
  await expect(page.locator('[data-part-id][data-state="popped"]')).toHaveCount(0)
  const sorted = turns.map((t) => t.ms).sort((a, b) => a - b)
  const median = (sorted[9]! + sorted[10]!) / 2
  console.log(`PERF ${label} median ${median.toFixed(1)} ms (min ${sorted[0]!.toFixed(1)}, max ${sorted[19]!.toFixed(1)}) at ${THROTTLE}x CPU`)
  expect(median).toBeLessThan(KNOB_BUDGET)
}

test(`turning a knob in a 50-part circuit (4 knobs, 2 motors, 2 buzzers) updates in under ${KNOB_BUDGET} ms at ${THROTTLE}x CPU throttle (median)`, async ({ page }) => {
  await page.goto(KNOB_FIXTURE)
  await expectKnobFixture(page)
  await measureKnobTurns(page, 'knob->motor')
})

/** Saves `json` (a circuit doc) over the first circuit of a fresh profile, ready to open at /taller. */
async function saveIntoTaller(page: Page, json: string) {
  await onboard(page)
  await page.locator('[data-action="sandbox"]').tap()
  await expect(page.locator('[data-taller]')).toContainText('Mi circuito 1')
  await page.locator('[data-taller] [data-action="back"]').tap()
  await expect(page).toHaveURL(/\/mapa$/)
  await page.evaluate((json) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('chispa')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('circuits', 'readwrite')
      const store = tx.objectStore('circuits')
      const all = store.getAll()
      all.onsuccess = () => { store.put({ ...all.result[0], doc: JSON.parse(json) }) }
      tx.oncomplete = () => { open.result.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
  }), json)
}

// The Taller libre adds the autosave: every change of the bench copies the whole circuit (stores/sandbox.ts).
test.describe('in the Taller libre', () => {
  test.use({ hasTouch: true, locale: 'es-MX' })

  test(`turning a knob in a saved 50-part circuit updates in under ${KNOB_BUDGET} ms at ${THROTTLE}x CPU throttle (median)`, async ({ page }) => {
    // The same fixture, read off the dev bench, saved over a new circuit of a fresh profile.
    await page.goto(KNOB_FIXTURE)
    await expect(page.locator('[data-part-id]')).toHaveCount(50)
    const doc = await page.evaluate(() => {
      const app = (document.querySelector('#__nuxt') as unknown as { __vue_app__: { config: { globalProperties: { $pinia: { state: { value: { workbench: { doc: unknown } } } } } } } }).__vue_app__
      return JSON.stringify(app.config.globalProperties.$pinia.state.value.workbench.doc)
    })
    await saveIntoTaller(page, doc)
    await page.goto('/taller')
    await expectKnobFixture(page)
    await measureKnobTurns(page, 'Taller libre knob->motor')
    await expect(page.locator('[data-saved]')).toBeVisible() // the autosave was running all along
  })
})

// Discoveries are watching the bench in the Taller libre: each solve is also read for finds. Two lamps in parallel on
// their own battery are lit beside the 50-part light circuit (their find is in the baseline, so no toast gets in the way).
test.describe('discoveries on in the Taller libre', () => {
  test.use({ hasTouch: true, locale: 'es-MX' })

  test(`sliding a light sensor with two lamps lit and discoveries on updates the LED in under 64 ms at ${THROTTLE}x CPU throttle (median)`, async ({ page }) => {
    await page.goto('/dev/workbench?fixture=perf50light')
    await expect(page.locator('[data-part-id]')).toHaveCount(50)
    const doc = await page.evaluate(() => {
      const app = (document.querySelector('#__nuxt') as unknown as { __vue_app__: { config: { globalProperties: { $pinia: { state: { value: { workbench: { doc: { parts: unknown[]; wires: unknown[] } } } } } } } } }).__vue_app__
      const d = JSON.parse(JSON.stringify(app.config.globalProperties.$pinia.state.value.workbench.doc)) as { parts: unknown[]; wires: unknown[] }
      d.parts.push(
        { id: 'pb', kind: 'battery', x: 60, y: 600, rotation: 0, params: { voltage: 3 } },
        { id: 'pl1', kind: 'lamp', x: 300, y: 600, rotation: 0, params: {} },
        { id: 'pl2', kind: 'lamp', x: 500, y: 600, rotation: 0, params: {} },
      )
      d.wires.push(
        { id: 'pw1', from: 'pb:a', to: 'pl1:a' }, { id: 'pw2', from: 'pl1:b', to: 'pb:b' },
        { id: 'pw3', from: 'pb:a', to: 'pl2:a' }, { id: 'pw4', from: 'pl2:b', to: 'pb:b' },
      )
      return JSON.stringify(d)
    })
    await saveIntoTaller(page, doc)
    await page.goto('/taller')
    await expect(page.locator('[data-part-id]')).toHaveCount(53)
    for (const id of ['eye', 'pl1', 'pl2']) await expect.poll(async () => Number(await page.locator(`[data-part-id="${id}"]`).getAttribute('data-lit')), { message: id }).toBeGreaterThan(0.05)
    await page.waitForTimeout(1000)
    await expect(page.locator('[data-part-id][data-state="ok"]')).toHaveCount(53)
    await expect(page.locator('[data-discovery-toast]')).toHaveCount(0)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })
    await measureLightSlides(page, 'Taller libre light slider->LED, discoveries on')
    await expect(page.locator('[data-discovery-toast]')).toHaveCount(0)
    await expect(page.locator('[data-saved]')).toBeVisible()
  })
})

// The time engine: the page's own thread (which the CPU throttle slows) runs the same Transient the worker runs, on a
// 50-part circuit with two capacitors. The worker streams a frame every ~33 ms (FRAME_MS), which at h = 2 ms is about 16
// steps; the page's 16 ms fallback frame is 8 steps. Both must cost under 16 ms (median).
const STEP_MS = 2
async function measureFrames(page: Page, fixture: string) {
  const cdp = await page.context().newCDPSession(page)
  await page.goto(`/dev/workbench?fixture=${fixture}`)
  await expect(page.locator('[data-part-id]')).toHaveCount(50)
  await expect(page.locator('[data-part-id][data-kind="capacitor"]')).toHaveCount(2)
  await expect.poll(async () => Number(await page.locator('[data-part-id][data-kind="capacitor"]').first().getAttribute('data-charge'))).toBeGreaterThan(0.05)
  await page.waitForTimeout(1000)
  await expect(page.locator('[data-part-id][data-state="ok"]')).toHaveCount(50)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })

  const run = async (ms: number) => {
    const times = await page.evaluate(([m, n]) => (window as unknown as { __timeFrameBench: (ms: number, n: number) => number[] }).__timeFrameBench(m!, n!), [ms, 101])
    const sorted = [...times].sort((a, b) => a - b)
    return { median: sorted[50]!, min: sorted[0]!, max: sorted[100]! }
  }
  await run(16) // warm up
  const fallback = await run(16)
  const worker = await run(33)
  const fmt = (r: { median: number; min: number; max: number }) => `median ${r.median.toFixed(2)} ms (min ${r.min.toFixed(2)}, max ${r.max.toFixed(2)})`
  console.log(`PERF ${fixture}: 8-step fallback frame (16 ms at h = ${STEP_MS} ms) ${fmt(fallback)}; 33 ms worker frame (~16 steps) ${fmt(worker)} at ${THROTTLE}x CPU`)
  return { fallback, worker }
}

test(`a 33 ms frame (about 16 steps) and the 8-step fallback frame of a 50-part circuit with two capacitors each cost under 16 ms at ${THROTTLE}x CPU throttle (median)`, async ({ page }) => {
  const { fallback, worker } = await measureFrames(page, 'perf50cap')
  expect(fallback.median).toBeLessThan(16)
  expect(worker.median).toBeLessThan(16)
})

test(`the same with a running 555 astable in the circuit (its latch flips inside the frames), at ${THROTTLE}x CPU throttle (median)`, async ({ page }) => {
  const { fallback, worker } = await measureFrames(page, 'perf50timer')
  // The chip is really running: its output has been seen high and low by the time the numbers were taken.
  const outs = await page.evaluate(async () => {
    const seen = new Set<string>()
    const end = performance.now() + 3000
    while (performance.now() < end && seen.size < 2) {
      seen.add(document.querySelector('[data-part-id="chip"]')!.getAttribute('data-out')!)
      await new Promise((r) => setTimeout(r, 50))
    }
    return [...seen].sort()
  })
  expect(outs).toEqual(['high', 'low'])
  expect(fallback.median).toBeLessThan(16)
  expect(worker.median).toBeLessThan(16)
})

test(`the same with a 555 clocking a counter with 5 LEDs and a shared resistor (its count changes inside the frames), at ${THROTTLE}x CPU throttle (median)`, async ({ page }) => {
  const { fallback, worker } = await measureFrames(page, 'perf50counter')
  // The chain is really running: the 555 has been seen high and low and the counter has lit at least two different LEDs.
  const seen = await page.evaluate(async () => {
    const lit = new Set<string>()
    const outs = new Set<string>()
    const end = performance.now() + 4000
    while (performance.now() < end && (lit.size < 2 || outs.size < 2)) {
      outs.add(document.querySelector('[data-part-id="chip"]')!.getAttribute('data-out')!)
      for (let i = 0; i < 5; i++) if (Number(document.querySelector(`[data-part-id="q${i}"]`)!.getAttribute('data-lit')) > 0.1) lit.add(`q${i}`)
      await new Promise((r) => setTimeout(r, 30))
    }
    return { outs: [...outs].sort(), lit: lit.size }
  })
  expect(seen.outs).toEqual(['high', 'low'])
  expect(seen.lit).toBeGreaterThanOrEqual(2)
  expect(fallback.median).toBeLessThan(16)
  expect(worker.median).toBeLessThan(16)
})
