import { test, expect, type CDPSession, type Page } from '@playwright/test'
import { centre, dropFromTray, onboard, partId, showInTray, terminal, touchDrag } from './helpers'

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

const charge = async (page: Page, id: string) => Number(await page.locator(`[data-part-id="${id}"]`).getAttribute('data-charge'))
const lit = async (page: Page, id: string) => Number(await page.locator(`[data-part-id="${id}"]`).getAttribute('data-lit'))

async function wires(page: Page, cdp: CDPSession, list: [string, string, string, string][]) {
  let n = await page.locator('[data-wire-id]').count()
  for (const [a, pa, b, pb] of list) {
    await touchDrag(cdp, await terminal(page, a, pa), await terminal(page, b, pb))
    await expect(page.locator('[data-wire-id]')).toHaveCount(++n)
  }
}

async function tapPart(page: Page, id: string) {
  const at = await centre(page, `[data-part-id="${id}"]`)
  await page.touchscreen.tap(at.x, at.y)
}

/**
 * Battery 9 V, a switch (open), a 10 kΩ resistor and a 100 µF capacitor in a loop: the capacitor fills with a time constant of 1 s once the
 * switch closes. A capacitor's charge is its voltage as a share of its 16 V rating, so it settles at 9/16 = 0.56 on a 9 V battery (never brim-full from a battery).
 */
async function buildCharger(page: Page, cdp: CDPSession) {
  await dropFromTray(page, cdp, 'battery', 0.12, 0.5, '9 V')
  await dropFromTray(page, cdp, 'switch', 0.35, 0.18)
  await dropFromTray(page, cdp, 'resistor', 0.65, 0.18, '10 kΩ')
  await dropFromTray(page, cdp, 'capacitor', 0.6, 0.72)
  await expect(page.locator('[data-part-id]')).toHaveCount(4)
  const ids = { bat: await partId(page, 'battery'), sw: await partId(page, 'switch'), res: await partId(page, 'resistor'), cap: await partId(page, 'capacitor') }
  await wires(page, cdp, [[ids.bat, 'a', ids.sw, 'a'], [ids.sw, 'b', ids.res, 'a'], [ids.res, 'b', ids.cap, 'a'], [ids.cap, 'b', ids.bat, 'b']])
  return ids
}

test('a capacitor fills up over time through a resistor, and tapping the empty button empties it', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  const { sw, cap } = await buildCharger(page, cdp)
  await expect(page.locator(`[data-part-id="${cap}"]`)).toHaveAttribute('data-charge', '0.00')
  await expect(page.locator('[data-saved]')).toBeVisible()

  await tapPart(page, sw) // close the switch
  await expect.poll(() => charge(page, cap)).toBeGreaterThan(0)
  const first = await charge(page, cap)
  expect(first).toBeLessThan(0.5)
  await page.waitForTimeout(500)
  const second = await charge(page, cap)
  expect(second).toBeGreaterThan(first)
  await expect(page.locator(`[data-part-id="${cap}"]`)).toHaveAttribute('data-state', 'ok')
  // About 5 time constants later it has settled at 9 V of the 16 V rating.
  await expect.poll(() => charge(page, cap), { timeout: 15_000 }).toBeGreaterThan(0.54)
  expect(await charge(page, cap)).toBeLessThan(0.58)

  // The switch opens: nothing can draw it down, so it keeps its charge until it is emptied.
  await tapPart(page, sw)
  await page.waitForTimeout(600)
  expect(await charge(page, cap)).toBeGreaterThan(0.54)
  await tapPart(page, cap)
  const empty = page.locator('[data-action="empty"]')
  await expect(empty).toHaveAttribute('aria-label', 'Vaciar el capacitor')
  expect((await empty.locator('[data-hit]').boundingBox())!.width).toBeGreaterThanOrEqual(43.9)
  const hit = (await empty.locator('[data-hit]').boundingBox())!
  await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2)
  await expect.poll(() => charge(page, cap)).toBeLessThan(0.05)
  await page.waitForTimeout(500)
  expect(await charge(page, cap)).toBeLessThan(0.05) // it stays empty (the switch is open)
})

test('a lamp in parallel with a 1000 µF capacitor goes dark within a frame of the switch opening, and drains the capacitor', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  await dropFromTray(page, cdp, 'battery', 0.12, 0.5, '3 V')
  await dropFromTray(page, cdp, 'switch', 0.35, 0.18)
  await dropFromTray(page, cdp, 'capacitor', 0.6, 0.35)
  await dropFromTray(page, cdp, 'lamp', 0.6, 0.75)
  await expect(page.locator('[data-part-id]')).toHaveCount(4)
  const bat = await partId(page, 'battery')
  const sw = await partId(page, 'switch')
  const cap = await partId(page, 'capacitor')
  const lamp = await partId(page, 'lamp')
  await wires(page, cdp, [[bat, 'a', sw, 'a'], [sw, 'b', cap, 'a'], [sw, 'b', lamp, 'a'], [cap, 'b', bat, 'b'], [lamp, 'b', bat, 'b']])
  // The biggest capacitor (100 -> 470 -> 1000 µF): the slowest fade.
  await tapPart(page, cap)
  const value = page.locator('[data-action="value"]')
  for (const v of ['470 µF', '000 µF']) {
    const hit = (await value.locator('[data-hit]').boundingBox())!
    await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2)
    await expect(value).toContainText(v)
  }
  await tapPart(page, sw)
  await expect.poll(() => lit(page, lamp)).toBeGreaterThan(0.3)
  await expect.poll(() => charge(page, cap)).toBeGreaterThan(0.15) // about 3 V of the 16 V rating (the battery sags under the lamp)

  // Record every change of the lamp's light from the moment the switch opens.
  await page.evaluate(() => {
    const el = document.querySelector('[data-part-id][data-kind="lamp"]')!
    const w = window as unknown as { __lit: number[] }
    w.__lit = [Number(el.getAttribute('data-lit'))]
    new MutationObserver(() => w.__lit.push(Number(el.getAttribute('data-lit')))).observe(el, { attributes: true, attributeFilter: ['data-lit'] })
  })
  await tapPart(page, sw)
  await expect.poll(() => lit(page, lamp)).toBeLessThan(0.05)
  await expect.poll(() => charge(page, cap)).toBeLessThan(0.02) // the lamp drained it
  const series = await page.evaluate(() => (window as unknown as { __lit: number[] }).__lit)
  console.log(`CAP lamp light after the switch opens: ${series.join(' ')}`)
  expect(series[0]).toBeGreaterThan(0.3)
  expect(series[series.length - 1]).toBeLessThan(0.05)
  // Never brighter than before. (A 10 Ω lamp across 1000 µF empties it in about 10 ms, less than one frame: no gradual fade to see; the LED test below checks a visible fade.)
  expect(Math.max(...series)).toBeLessThanOrEqual(series[0]! + 0.02)
})

test('an LED with a 330 Ω resistor across a charged 470 µF capacitor fades out slowly after the switch opens', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  await dropFromTray(page, cdp, 'battery', 0.12, 0.5, '9 V')
  await dropFromTray(page, cdp, 'switch', 0.3, 0.15)
  await dropFromTray(page, cdp, 'capacitor', 0.5, 0.4)
  await dropFromTray(page, cdp, 'resistor', 0.75, 0.15, '330 Ω')
  await dropFromTray(page, cdp, 'led', 0.75, 0.7)
  await expect(page.locator('[data-part-id]')).toHaveCount(5)
  const bat = await partId(page, 'battery')
  const sw = await partId(page, 'switch')
  const cap = await partId(page, 'capacitor')
  const res = await partId(page, 'resistor')
  const led = await partId(page, 'led')
  await wires(page, cdp, [[bat, 'a', sw, 'a'], [sw, 'b', cap, 'a'], [sw, 'b', res, 'a'], [res, 'b', led, 'a'], [led, 'b', bat, 'b'], [cap, 'b', bat, 'b']])
  await tapPart(page, cap)
  const value = page.locator('[data-action="value"]')
  const hit = (await value.locator('[data-hit]').boundingBox())!
  await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2) // 100 -> 470 µF
  await expect(value).toContainText('470 µF')
  await tapPart(page, sw)
  await expect.poll(() => lit(page, led)).toBeGreaterThan(0.3)
  await expect.poll(() => charge(page, cap)).toBeGreaterThan(0.5)
  await expect(page.locator(`[data-part-id="${led}"]`)).toHaveAttribute('data-state', 'ok')

  await page.evaluate(() => {
    const el = document.querySelector('[data-part-id][data-kind="led"]')!
    const w = window as unknown as { __lit: number[] }
    w.__lit = [Number(el.getAttribute('data-lit'))]
    new MutationObserver(() => w.__lit.push(Number(el.getAttribute('data-lit')))).observe(el, { attributes: true, attributeFilter: ['data-lit'] })
  })
  await tapPart(page, sw)
  await expect.poll(() => lit(page, led)).toBeLessThan(0.02)
  const series = await page.evaluate(() => (window as unknown as { __lit: number[] }).__lit)
  console.log(`CAP LED light after the switch opens: ${series.join(' ')}`)
  const start = series[0]!
  expect(start).toBeGreaterThan(0.3)
  const between = new Set(series.filter((v) => v > 0.03 && v < start - 0.03))
  expect(between.size, `distinct in-between levels in ${series.join(' ')}`).toBeGreaterThanOrEqual(3)
  for (let i = 1; i < series.length; i++) expect(series[i]!).toBeLessThanOrEqual(series[i - 1]! + 0.02) // only ever dimmer
})

test('a lamp in parallel with a charged capacitor also goes dark when the battery is removed', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  await dropFromTray(page, cdp, 'battery', 0.12, 0.5, '3 V')
  await dropFromTray(page, cdp, 'capacitor', 0.6, 0.3)
  await dropFromTray(page, cdp, 'lamp', 0.6, 0.75)
  const bat = await partId(page, 'battery')
  const cap = await partId(page, 'capacitor')
  const lamp = await partId(page, 'lamp')
  await wires(page, cdp, [[bat, 'a', cap, 'a'], [bat, 'a', lamp, 'a'], [cap, 'b', bat, 'b'], [lamp, 'b', bat, 'b']])
  await expect.poll(() => charge(page, cap)).toBeGreaterThan(0.15) // about 3 V of the 16 V rating (the battery sags under the lamp)
  await expect.poll(() => lit(page, lamp)).toBeGreaterThan(0.3)
  // Delete the battery (select it, then its delete button).
  await tapPart(page, bat)
  const del = (await page.locator('[data-action="delete"] [data-hit]').boundingBox())!
  await page.touchscreen.tap(del.x + del.width / 2, del.y + del.height / 2)
  await expect(page.locator('[data-part-id][data-kind="battery"]')).toHaveCount(0)
  await expect.poll(() => lit(page, lamp)).toBeLessThan(0.05)
})

test('a capacitor connected backwards pops, and can be repaired', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  await dropFromTray(page, cdp, 'battery', 0.15, 0.5, '9 V')
  await dropFromTray(page, cdp, 'resistor', 0.55, 0.2, '330 Ω')
  await dropFromTray(page, cdp, 'capacitor', 0.6, 0.7)
  const bat = await partId(page, 'battery')
  const res = await partId(page, 'resistor')
  const cap = await partId(page, 'capacitor')
  // The battery's + goes to the capacitor's − leg.
  await wires(page, cdp, [[bat, 'a', res, 'a'], [res, 'b', cap, 'b'], [cap, 'a', bat, 'b']])
  const part = page.locator(`[data-part-id="${cap}"]`)
  await expect(part).toHaveAttribute('data-state', 'popped', { timeout: 8000 })
  await tapPart(page, cap)
  await expect(page.locator('[data-action="empty"]')).toHaveCount(0) // nothing to empty while it is popped
  await page.locator('[data-action="repair"]').tap()
  await expect(part).not.toHaveAttribute('data-state', 'popped')
})

test('the time frames stop while the tab is hidden and start again when it is back', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  const { sw } = await buildCharger(page, cdp)
  await tapPart(page, sw)
  await expect.poll(() => seen(page, 'frame')).toBeGreaterThan(5)
  const setHidden = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  await setHidden(true)
  await page.waitForTimeout(300) // a frame already on its way may still land
  const frozen = await seen(page, 'frame')
  await page.waitForTimeout(1000)
  expect(await seen(page, 'frame')).toBe(frozen)
  await setHidden(false)
  await expect.poll(() => seen(page, 'frame')).toBeGreaterThan(frozen + 5)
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
  await wires(page, cdp, [[bat, 'a', lamp, 'a'], [lamp, 'b', bat, 'b']])
  await expect.poll(() => lit(page, lamp)).toBeGreaterThan(0.5)
  await page.waitForTimeout(1000)
  expect(await seen(page, 'result')).toBeGreaterThan(0) // the worker did answer (the spy works)...
  expect(await seen(page, 'frame')).toBe(0) // ...and never with a frame
})

for (const [width, height] of [[390, 844], [1024, 600]] as const) {
  for (const [locale, texts] of [
    ['es-MX', { tray: 'Capacitor, 100 µF', name: 'Capacitor', empty: 'Vaciar el capacitor', about: 'guarda un poquito de electricidad', value: 'Cambiar tamaño del capacitor: ahora 100 µF' }],
    ['en-US', { tray: 'Capacitor, 100 µF', name: 'Capacitor', empty: 'Empty the capacitor', about: 'stores a little electricity', value: 'Change capacitor size: now 100 µF' }],
  ] as const) {
    test.describe(`${width}x${height} ${locale}`, () => {
      test.use({ locale, viewport: { width, height } })

      test('the capacitor tray entry, card and buttons fit, do not overlap and are easy to hit', async ({ page }) => {
        const cdp = await page.context().newCDPSession(page)
        await onboard(page)
        await page.locator('[data-action="sandbox"]').tap()
        await expect(page.locator('[data-workbench]')).toBeVisible()
        await dropFromTray(page, cdp, 'capacitor', 0.5, 0.45)
        await expect(page.locator('[data-part-id][data-kind="capacitor"]')).toHaveCount(1)

        // The tray entry: reachable, labelled, at least 44 px, on screen.
        await showInTray(page, '[data-tray-item="capacitor"]')
        const entry = page.locator('[data-tray-item="capacitor"]')
        await expect(entry).toHaveAttribute('aria-label', texts.tray)
        const eb = (await entry.boundingBox())!
        expect(eb.width).toBeGreaterThanOrEqual(44)
        expect(eb.height).toBeGreaterThanOrEqual(44)
        expect(eb.x).toBeGreaterThanOrEqual(0)
        expect(eb.x + eb.width).toBeLessThanOrEqual(width)
        expect(eb.y + eb.height).toBeLessThanOrEqual(height)

        // Select it: the card names it and explains the units; the four buttons are >= 44 px, apart, and off the card.
        await tapPart(page, await partId(page, 'capacitor'))
        const card = page.locator('[data-component-card]')
        await expect(card).toBeVisible()
        await expect(card).toContainText(texts.name)
        await expect(card).toContainText(texts.about)
        const cb = (await card.boundingBox())!
        expect(cb.x).toBeGreaterThanOrEqual(0)
        expect(cb.x + cb.width).toBeLessThanOrEqual(width)
        expect(cb.y + cb.height).toBeLessThanOrEqual(height)
        await expect(page.locator('[data-action="empty"]')).toHaveAttribute('aria-label', texts.empty)
        await expect(page.locator('[data-action="value"]')).toHaveAttribute('aria-label', texts.value)
        const boxes: Record<string, Box> = {}
        for (const a of ['rotate', 'value', 'empty', 'delete']) {
          const b = (await page.locator(`[data-action="${a}"] [data-hit]`).boundingBox())!
          expect(b.width, `${a} width`).toBeGreaterThanOrEqual(43.9)
          expect(b.height, `${a} height`).toBeGreaterThanOrEqual(43.9)
          expect(overlap(b, cb), `${a} overlaps the card`).toBe(false)
          boxes[a] = b
        }
        const names = Object.keys(boxes)
        for (let i = 0; i < names.length; i++) {
          for (let j = i + 1; j < names.length; j++) expect(overlap(boxes[names[i]!]!, boxes[names[j]!]!), `${names[i]} overlaps ${names[j]}`).toBe(false)
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        expect(overflow).toBe(0)
      })
    })
  }
}
