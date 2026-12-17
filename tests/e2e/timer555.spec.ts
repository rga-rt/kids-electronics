import { test, expect, type CDPSession, type Page } from '@playwright/test'
import { centre, dropFromTray, holdWhile, onboard, partId, showInTray, terminal, touchDrag } from './helpers'

test.use({ hasTouch: true, locale: 'es-MX', viewport: { width: 1024, height: 600 } })

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5

// Counts what the simulation worker sends back, by message type, from the first page script on (the "spy on the worker").
const SPY = () => {
  const w = window as unknown as { __workerMsgs: Record<string, number> }
  w.__workerMsgs = {}
  const Orig = window.Worker
  window.Worker = class extends Orig {
    constructor(...args: ConstructorParameters<typeof Worker>) {
      super(...args)
      this.addEventListener('message', (e: MessageEvent) => {
        const type = String((e.data as { type?: string } | null)?.type)
        w.__workerMsgs[type] = (w.__workerMsgs[type] ?? 0) + 1
      })
    }
  }
}
test.beforeEach(async ({ page }) => { await page.addInitScript(SPY) })
const seen = (page: Page, type: string) => page.evaluate((t) => (window as unknown as { __workerMsgs: Record<string, number> }).__workerMsgs[t] ?? 0, type)

/** The Taller libre of a fresh profile, loaded (the Taller libre's own title is on screen). */
async function openTaller(page: Page) {
  await onboard(page)
  await page.locator('[data-action="sandbox"]').tap()
  await expect(page.locator('[data-taller]')).toContainText('Mi circuito 1')
  await expect(page.locator('[data-workbench]')).toBeVisible()
}

type Pin = [string, string]
async function wires(page: Page, cdp: CDPSession, list: [Pin, Pin][]) {
  let n = await page.locator('[data-wire-id]').count()
  for (const [a, b] of list) {
    await touchDrag(cdp, await terminal(page, ...a), await terminal(page, ...b))
    await expect(page.locator('[data-wire-id]'), `wire ${a.join(':')} to ${b.join(':')}`).toHaveCount(++n)
  }
}

async function tapPart(page: Page, id: string) {
  const at = await centre(page, `[data-part-id="${id}"]`)
  await page.touchscreen.tap(at.x, at.y)
}
async function tapAction(page: Page, action: string) {
  const hit = (await page.locator(`[data-action="${action}"] [data-hit]`).boundingBox())!
  await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2)
}

const out = (page: Page, id: string) => page.locator(`[data-part-id="${id}"]`).getAttribute('data-out')
const lit = async (page: Page, id: string) => Number(await page.locator(`[data-part-id="${id}"]`).getAttribute('data-lit'))

/** Records every change of `data-out` of the chip and `data-lit` of the LED as [ms, value], from now on, in window.__log. */
async function record(page: Page, chip: string, led: string) {
  await page.evaluate(([c, l]) => {
    const w = window as unknown as { __log: { out: [number, string][]; lit: [number, number][] } }
    const chipEl = document.querySelector(`[data-part-id="${c}"]`)!
    const ledEl = document.querySelector(`[data-part-id="${l}"]`)!
    w.__log = { out: [[performance.now(), chipEl.getAttribute('data-out')!]], lit: [[performance.now(), Number(ledEl.getAttribute('data-lit'))]] }
    new MutationObserver(() => w.__log.out.push([performance.now(), chipEl.getAttribute('data-out')!])).observe(chipEl, { attributes: true, attributeFilter: ['data-out'] })
    new MutationObserver(() => w.__log.lit.push([performance.now(), Number(ledEl.getAttribute('data-lit'))])).observe(ledEl, { attributes: true, attributeFilter: ['data-lit'] })
  }, [chip, led])
}
const log = (page: Page) => page.evaluate(() => (window as unknown as { __log: { out: [number, string][]; lit: [number, number][] } }).__log)

// Where the parts go on the Taller libre's bench at 1024x600 (fractions): the 555 in the middle, the battery left of it.
const AT = {
  bat: [0.08, 0.5], chip: [0.4, 0.5], r1: [0.62, 0.12], r2: [0.8, 0.3], cap: [0.2, 0.88], r3: [0.62, 0.72], led: [0.85, 0.72],
} as const

/**
 * A 555 as an astable on 9 V: pin 8 to the battery's +, pin 1 to the −; 1 kΩ (R1) from the + to pin 7, 10 kΩ (R2) from pin 7 to pins 6 and 2,
 * a capacitor from pin 6 to the −, and OUT through 330 Ω to a LED. f = 1.44 / ((R1 + 2 R2) C): 100 µF gives 0.69 Hz.
 * The capacitor (the tray's 100 µF) is left out for the "ghost" 555 that has none. `drop` places a part by a project's own tray when given.
 */
async function buildAstable(page: Page, cdp: CDPSession, opts: { cap?: boolean } = {}) {
  const cap = opts.cap ?? true
  await dropFromTray(page, cdp, 'battery', ...AT.bat, '9 V')
  await dropFromTray(page, cdp, 'timer555', ...AT.chip)
  await dropFromTray(page, cdp, 'resistor', ...AT.r1, '1 kΩ')
  await dropFromTray(page, cdp, 'resistor', ...AT.r2, '10 kΩ')
  if (cap) await dropFromTray(page, cdp, 'capacitor', ...AT.cap)
  await dropFromTray(page, cdp, 'resistor', ...AT.r3, '330 Ω')
  await dropFromTray(page, cdp, 'led', ...AT.led)
  await expect(page.locator('[data-part-id]')).toHaveCount(cap ? 7 : 6)
  const ids = {
    bat: await partId(page, 'battery'), chip: await partId(page, 'timer555'), r1: await partId(page, 'resistor', 0), r2: await partId(page, 'resistor', 1),
    r3: await partId(page, 'resistor', 2), led: await partId(page, 'led'), cap: cap ? await partId(page, 'capacitor') : '',
  }
  const { bat, chip, r1, r2, r3, led } = ids
  const list: [Pin, Pin][] = [
    [[bat, 'a'], [chip, 'vcc']], [[bat, 'b'], [chip, 'gnd']],
    [[chip, 'vcc'], [r1, 'a']], [[r1, 'b'], [chip, 'dis']], [[chip, 'dis'], [r2, 'a']], [[r2, 'b'], [chip, 'thr']], [[chip, 'thr'], [chip, 'trig']],
    ...(cap ? [[[chip, 'thr'], [ids.cap, 'a']], [[ids.cap, 'b'], [bat, 'b']]] as [Pin, Pin][] : []),
    [[chip, 'out'], [r3, 'a']], [[r3, 'b'], [led, 'a']], [[led, 'b'], [bat, 'b']],
  ]
  await wires(page, cdp, list)
  return ids
}

test('a 555 with two resistors and a capacitor blinks a LED by itself at the rate of the formula, and earns "El reloj"', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  const { chip, led } = await buildAstable(page, cdp)
  await record(page, chip, led)
  const t0 = Date.now()
  // 100 µF, 1 kΩ and 10 kΩ: f = 1.44 / (21 kΩ x 100 µF) = 0.686 Hz, a period of 1.46 s.
  // Six rises (the first, from a cold start, is left out of the rate) take about 9 s.
  await expect.poll(async () => (await log(page)).out.filter(([, v]) => v === 'high').length, { timeout: 14_000 }).toBeGreaterThanOrEqual(6)
  const { out: flips, lit: lights } = await log(page)
  expect(new Set(flips.map(([, v]) => v))).toEqual(new Set(['high', 'low']))
  expect(Math.max(...lights.map(([, v]) => v))).toBeGreaterThan(0.3) // the LED took both values
  expect(Math.min(...lights.map(([, v]) => v))).toBeLessThan(0.05)
  // The rate: the mean time between the chip's output going high (the first one is the cold start, so it is left out).
  const rises = flips.filter(([, v], i) => v === 'high' && flips[i - 1]?.[1] === 'low').map(([t]) => t).slice(1)
  expect(rises.length).toBeGreaterThanOrEqual(3)
  const period = (rises.at(-1)! - rises[0]!) / (rises.length - 1) / 1000
  const rate = 1 / period
  const formula = 1.44 / ((1000 + 2 * 10000) * 100e-6)
  console.log(`555 astable: ${rate.toFixed(3)} Hz observed over ${rises.length} periods in ${((Date.now() - t0) / 1000).toFixed(1)} s, formula ${formula.toFixed(3)} Hz`)
  expect(Math.abs(rate - formula) / formula).toBeLessThan(0.15)
  // The chip and the LED agree: the LED is lit when OUT is high.
  await expect.poll(async () => ((await out(page, chip)) === 'high') === (await lit(page, led)) > 0.3, { timeout: 3000 }).toBe(true)
  // A circuit that blinks by itself is a find.
  await expect(page.locator('[data-discovery-toast="clock"]')).toBeVisible({ timeout: 8000 })
  await expect(page.locator('[data-discovery-toast="clock"]')).toContainText('El reloj')
})

test('a 555 with no capacitor does not blink and does not earn "El reloj"', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  const { chip, led } = await buildAstable(page, cdp, { cap: false })
  await record(page, chip, led)
  await page.waitForTimeout(7000)
  const { out: flips } = await log(page)
  console.log(`capacitor-less 555: ${flips.length - 1} changes of OUT in 7 s`)
  // Without a capacitor nothing keeps time: the latch may flutter, but the LED is not a blinker.
  expect(await page.locator('[data-discovery-toast]').count()).toBe(0)
  await page.locator('[data-taller] [data-action="back"]').tap()
  await expect(page).toHaveURL(/\/mapa$/)
  await expect(page.locator('[data-action="discoveries"]')).toContainText('0 / 13')
})

test('a button-triggered 555 monostable holds the LED for 1.1 R C after a press, then turns it off', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  // TRIG is pulled up by 10 kΩ and the button takes it to the −. 10 kΩ from the + to pins 7 and 6, 100 µF from pin 6 to the −: 1.1 s.
  await dropFromTray(page, cdp, 'battery', 0.08, 0.5, '9 V')
  await dropFromTray(page, cdp, 'timer555', 0.4, 0.5)
  await dropFromTray(page, cdp, 'resistor', 0.62, 0.12, '10 kΩ')
  await dropFromTray(page, cdp, 'resistor', 0.2, 0.12, '10 kΩ')
  await dropFromTray(page, cdp, 'button', 0.2, 0.88)
  await dropFromTray(page, cdp, 'capacitor', 0.4, 0.88)
  await dropFromTray(page, cdp, 'resistor', 0.62, 0.72, '330 Ω')
  await dropFromTray(page, cdp, 'led', 0.85, 0.72)
  await expect(page.locator('[data-part-id]')).toHaveCount(8)
  const bat = await partId(page, 'battery')
  const chip = await partId(page, 'timer555')
  const rt = await partId(page, 'resistor', 0)
  const pull = await partId(page, 'resistor', 1)
  const r3 = await partId(page, 'resistor', 2)
  const btn = await partId(page, 'button')
  const cap = await partId(page, 'capacitor')
  const led = await partId(page, 'led')
  await wires(page, cdp, [
    [[bat, 'a'], [chip, 'vcc']], [[bat, 'b'], [chip, 'gnd']],
    [[chip, 'vcc'], [rt, 'a']], [[rt, 'b'], [chip, 'thr']], [[chip, 'thr'], [chip, 'dis']], [[chip, 'thr'], [cap, 'a']], [[cap, 'b'], [bat, 'b']],
    [[chip, 'vcc'], [pull, 'a']], [[pull, 'b'], [chip, 'trig']], [[chip, 'trig'], [btn, 'a']], [[btn, 'b'], [bat, 'b']],
    [[chip, 'out'], [r3, 'a']], [[r3, 'b'], [led, 'a']], [[led, 'b'], [bat, 'b']],
  ])
  // Resting: the output is low and the LED is dark, and it stays that way.
  await page.waitForTimeout(1500)
  expect(await out(page, chip)).toBe('low')
  expect(await lit(page, led)).toBeLessThan(0.05)

  await record(page, chip, led)
  await holdWhile(page, cdp, `[data-part-id="${btn}"]`, () => page.waitForTimeout(150)) // a quick press, through real touch events
  await expect.poll(() => out(page, chip), { timeout: 3000 }).toBe('high')
  await expect.poll(() => lit(page, led)).toBeGreaterThan(0.3)
  await expect.poll(() => out(page, chip), { timeout: 5000 }).toBe('low')
  await expect.poll(() => lit(page, led)).toBeLessThan(0.05)
  const { out: flips } = await log(page)
  const rise = flips.find(([, v]) => v === 'high')![0]
  const fall = flips.find(([, v], i) => v === 'low' && i > 0 && flips[i - 1]![1] === 'high')![0]
  const held = (fall - rise) / 1000
  const expected = 1.1 * 10000 * 100e-6
  console.log(`555 monostable: held ${held.toFixed(2)} s, expected ${expected.toFixed(2)} s`)
  expect(Math.abs(held - expected) / expected).toBeLessThan(0.15)
  expect(flips.filter(([, v]) => v === 'high')).toHaveLength(1) // one press, one pulse
  await page.waitForTimeout(1500)
  expect(await out(page, chip)).toBe('low') // it does not start again by itself
})

test('the time frames stop while the tab is hidden, and the blinking starts again with no burst when it is back', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  const { chip, led } = await buildAstable(page, cdp)
  await expect.poll(() => seen(page, 'frame')).toBeGreaterThan(5)
  const setHidden = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  await setHidden(true)
  await page.waitForTimeout(300) // a frame already on its way may still land
  const frozen = await seen(page, 'frame')
  await record(page, chip, led)
  await page.waitForTimeout(1600) // more than a whole half period of the blink
  expect(await seen(page, 'frame')).toBe(frozen)
  expect((await log(page)).out).toHaveLength(1) // the chip did not move while nobody was looking
  const back = await page.evaluate(() => performance.now())
  await setHidden(false)
  await expect.poll(() => seen(page, 'frame')).toBeGreaterThan(frozen + 5)
  await page.waitForTimeout(500)
  // The 1.6 s it was hidden are not played back: after the return the output flips only as often as the time since the return allows
  // (a half period is 0.73 s), so a slow machine that takes longer to come back is not mistaken for a burst.
  const sinceBack = (await page.evaluate(() => performance.now()) - back) / 1000
  expect((await log(page)).out.length - 1).toBeLessThanOrEqual(Math.floor(sinceBack / 0.73) + 1)
  // And it blinks on.
  await expect.poll(async () => (await log(page)).out.length, { timeout: 4000 }).toBeGreaterThan(2)
})

test('a 555 on 18 V (two batteries in a row) pops, shows the repair button, and the frame loop goes idle', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  await dropFromTray(page, cdp, 'battery', 0.15, 0.3, '9 V')
  await dropFromTray(page, cdp, 'battery', 0.15, 0.75, '9 V')
  await dropFromTray(page, cdp, 'timer555', 0.5, 0.5)
  const b1 = await partId(page, 'battery', 0)
  const b2 = await partId(page, 'battery', 1)
  const chip = await partId(page, 'timer555')
  await wires(page, cdp, [[[b1, 'a'], [chip, 'vcc']], [[b1, 'b'], [b2, 'a']], [[b2, 'b'], [chip, 'gnd']]])
  const part = page.locator(`[data-part-id="${chip}"]`)
  await expect(part).toHaveAttribute('data-state', 'popped', { timeout: 8000 })
  await tapPart(page, chip)
  await expect(page.locator('[data-action="repair"]')).toBeVisible()
  // Nothing moves any more: after the last frame in flight, no more arrive.
  await page.waitForTimeout(500)
  const idle = await seen(page, 'frame')
  await page.waitForTimeout(1500)
  expect(await seen(page, 'frame')).toBe(idle)
  await page.locator('[data-action="repair"]').tap()
  await expect(part).not.toHaveAttribute('data-state', 'popped')
})

test('a plain direct-current project (World 1) never receives time frames', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await page.locator('[data-node="w1-p1"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w1-p1$/)
  await page.locator('[data-action="start"]').tap()
  await dropFromTray(page, cdp, 'battery', 0.25, 0.45)
  await dropFromTray(page, cdp, 'lamp', 0.7, 0.45)
  const bat = await partId(page, 'battery')
  const lamp = await partId(page, 'lamp')
  await wires(page, cdp, [[[bat, 'a'], [lamp, 'a']], [[lamp, 'b'], [bat, 'b']]])
  await expect.poll(() => lit(page, lamp)).toBeGreaterThan(0.5)
  await page.waitForTimeout(1000)
  expect(await seen(page, 'result')).toBeGreaterThan(0)
  expect(await seen(page, 'frame')).toBe(0)
})

test('World 4, "Luz intermitente": from the map to a LED that blinks, through the guided steps and the 10 µF challenge', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await page.locator('[data-node="w4-p2"]').scrollIntoViewIfNeeded()
  await page.locator('[data-node="w4-p2"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w4-p2$/)
  await page.locator('[data-action="start"]').tap()
  const player = page.locator('[data-phase]')
  await expect(player).toHaveAttribute('data-phase', 'guided')
  await expect(player).toHaveAttribute('data-step', '0')

  // Step 1: bring the 555.
  await dropFromTray(page, cdp, 'timer555', ...AT.chip)
  await expect(player).toHaveAttribute('data-step', '1')
  // Step 2 asks for the LED (with its wiring); step 3 for three resistors; the rest is wires and the capacitor.
  await dropFromTray(page, cdp, 'battery', ...AT.bat)
  await dropFromTray(page, cdp, 'led', ...AT.led)
  await expect(player).toHaveAttribute('data-step', '2')
  await dropFromTray(page, cdp, 'resistor', ...AT.r1, '1 kΩ')
  await dropFromTray(page, cdp, 'resistor', ...AT.r2, '10 kΩ')
  await dropFromTray(page, cdp, 'resistor', ...AT.r3, '330 Ω')
  await expect(player).toHaveAttribute('data-step', '3')
  await dropFromTray(page, cdp, 'capacitor', ...AT.cap)
  const ids = {
    bat: await partId(page, 'battery'), chip: await partId(page, 'timer555'), r1: await partId(page, 'resistor', 0), r2: await partId(page, 'resistor', 1),
    r3: await partId(page, 'resistor', 2), led: await partId(page, 'led'), cap: await partId(page, 'capacitor'),
  }
  const { bat, chip, r1, r2, r3, led, cap } = ids
  await wires(page, cdp, [
    [[bat, 'a'], [chip, 'vcc']], [[bat, 'b'], [chip, 'gnd']],
    [[chip, 'vcc'], [r1, 'a']], [[r1, 'b'], [chip, 'dis']], [[chip, 'dis'], [r2, 'a']], [[r2, 'b'], [chip, 'thr']], [[chip, 'thr'], [chip, 'trig']],
    [[chip, 'thr'], [cap, 'a']], [[cap, 'b'], [bat, 'b']],
    [[chip, 'out'], [r3, 'a']], [[r3, 'b'], [led, 'a']], [[led, 'b'], [bat, 'b']],
  ])
  // Three blinks at 0.7 Hz take a few seconds; then the challenge: more than three a second.
  await expect(player).toHaveAttribute('data-phase', 'challenge', { timeout: 15_000 })
  // The capacitor's size button: 100 -> 470 -> 1000 -> 10 µF.
  await tapPart(page, cap)
  const value = page.locator('[data-action="value"]')
  await expect(value).toContainText('100 µF')
  for (const v of ['470 µF', /1.?000 µF/, '10 µF']) {
    await tapAction(page, 'value')
    await expect(value).toContainText(v)
  }
  await expect(player).toHaveAttribute('data-phase', 'done', { timeout: 20_000 })
})

for (const [width, height] of [[390, 844], [1024, 600]] as const) {
  for (const [locale, texts] of [
    ['es-MX', { tray: 'Temporizador 555', name: 'Temporizador 555', about: 'relojito que hace parpadear' }],
    ['en-US', { tray: '555 timer', name: '555 timer', about: 'tiny clock that makes a light blink' }],
  ] as const) {
    test.describe(`${width}x${height} ${locale}`, () => {
      test.use({ locale, viewport: { width, height }, isMobile: width < 500 })

      test('the 555 tray entry, its card and its six pins fit, do not overlap and are easy to hit', async ({ page }) => {
        const cdp = await page.context().newCDPSession(page)
        await onboard(page)
        await page.locator('[data-action="sandbox"]').tap()
        await expect(page.locator('[data-workbench]')).toBeVisible()
        await dropFromTray(page, cdp, 'timer555', 0.5, 0.45)
        await expect(page.locator('[data-part-id][data-kind="timer555"]')).toHaveCount(1)
        const chip = await partId(page, 'timer555')

        await showInTray(page, '[data-tray-item="timer555"]')
        const entry = page.locator('[data-tray-item="timer555"]')
        await expect(entry).toHaveAttribute('aria-label', texts.tray)
        const eb = (await entry.boundingBox())!
        expect(eb.width).toBeGreaterThanOrEqual(44)
        expect(eb.height).toBeGreaterThanOrEqual(44)
        expect(eb.x).toBeGreaterThanOrEqual(0)
        expect(eb.x + eb.width).toBeLessThanOrEqual(width)
        expect(eb.y + eb.height).toBeLessThanOrEqual(height)

        // The six pins: each hit target is at least 44 px wide, they are all on screen and none covers another's centre.
        const pins = ['gnd', 'trig', 'out', 'thr', 'dis', 'vcc']
        const hits: Record<string, Box> = {}
        for (const pin of pins) {
          const b = (await page.locator(`[data-terminal="${chip}:${pin}"]`).boundingBox())!
          expect(b.width, `${pin} hit width`).toBeGreaterThanOrEqual(43.9)
          expect(b.height, `${pin} hit height`).toBeGreaterThanOrEqual(43.9)
          expect(b.x, `${pin} on screen`).toBeGreaterThanOrEqual(-0.5)
          expect(b.x + b.width, `${pin} on screen`).toBeLessThanOrEqual(width + 0.5)
          expect(b.y, `${pin} on screen`).toBeGreaterThanOrEqual(-0.5)
          expect(b.y + b.height, `${pin} on screen`).toBeLessThanOrEqual(height + 0.5)
          hits[pin] = b
        }
        const c = Object.fromEntries(pins.map((p) => [p, { x: hits[p]!.x + hits[p]!.width / 2, y: hits[p]!.y + hits[p]!.height / 2 }]))
        for (let i = 0; i < pins.length; i++) {
          for (let j = i + 1; j < pins.length; j++) {
            const d = Math.hypot(c[pins[i]!]!.x - c[pins[j]!]!.x, c[pins[i]!]!.y - c[pins[j]!]!.y)
            expect(d, `${pins[i]} and ${pins[j]} are far enough apart to tell apart by touch`).toBeGreaterThanOrEqual(44)
          }
        }

        // Select it: the card names it and says what it is; its buttons are >= 44 px, apart, and off the card.
        await tapPart(page, chip)
        const card = page.locator('[data-component-card]')
        await expect(card).toBeVisible()
        await expect(card).toContainText(texts.name)
        await expect(card).toContainText(texts.about)
        const cb = (await card.boundingBox())!
        expect(cb.x).toBeGreaterThanOrEqual(0)
        expect(cb.x + cb.width).toBeLessThanOrEqual(width)
        expect(cb.y + cb.height).toBeLessThanOrEqual(height)
        await expect(page.locator('[data-action="empty"]')).toHaveCount(0)
        await expect(page.locator('[data-action="value"]')).toHaveCount(0)
        const boxes: Record<string, Box> = {}
        for (const a of ['rotate', 'delete']) {
          const b = (await page.locator(`[data-action="${a}"] [data-hit]`).boundingBox())!
          expect(b.width, `${a} width`).toBeGreaterThanOrEqual(43.9)
          expect(b.height, `${a} height`).toBeGreaterThanOrEqual(43.9)
          expect(overlap(b, cb), `${a} overlaps the card`).toBe(false)
          boxes[a] = b
        }
        expect(overlap(boxes.rotate!, boxes.delete!)).toBe(false)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      })
    })
  }
}
