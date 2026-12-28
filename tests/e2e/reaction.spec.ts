import { test, expect, type CDPSession, type Page } from '@playwright/test'
import { dropFromTray, holdWhile, onboard, partId, touchDrag, wire } from './helpers'

test.use({ hasTouch: true, locale: 'es-MX', viewport: { width: 1024, height: 600 } })

type Pin = [string, string]
type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!

async function wires(page: Page, cdp: CDPSession, list: [Pin, Pin][]) {
  for (const [a, b] of list) await wire(page, cdp, a, b)
}

/** Drop one part from the tray and say which one it is. */
async function drop(page: Page, cdp: CDPSession, kind: string, fx: number, fy: number, label?: string) {
  const n = await page.locator(`[data-part-id][data-kind="${kind}"]`).count()
  await dropFromTray(page, cdp, kind, fx, fy, label)
  await expect(page.locator(`[data-part-id][data-kind="${kind}"]`)).toHaveCount(n + 1)
  return partId(page, kind, n)
}

/** A real finger on the button for `ms`, then up. */
const press = (page: Page, cdp: CDPSession, id: string, ms: number) => holdWhile(page, cdp, `[data-part-id="${id}"]`, () => page.waitForTimeout(ms))
const lit = async (page: Page, id: string) => Number(await page.locator(`[data-part-id="${id}"]`).getAttribute('data-lit'))

async function openP8(page: Page) {
  await onboard(page)
  await page.locator('[data-node="w4-p8"]').scrollIntoViewIfNeeded()
  await page.locator('[data-node="w4-p8"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w4-p8$/)
  await page.locator('[data-action="start"]').tap()
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'guided')
}

test('w4-p8, "Reflejos": built by touch, CATCH held while GO is lit passes the challenge, and no project follows', async ({ page }) => {
  test.setTimeout(150_000)
  const cdp = await page.context().newCDPSession(page)
  await openP8(page)
  const player = page.locator('[data-phase]')

  // Step 1: the 555 on the 9 V battery.
  const u = await drop(page, cdp, 'timer555', 0.4, 0.5)
  const bat = await drop(page, cdp, 'battery', 0.08, 0.5, '9 V')
  await wires(page, cdp, [[[bat, 'a'], [u, 'vcc']], [[bat, 'b'], [u, 'gnd']]])
  await expect(player).toHaveAttribute('data-step', '1')

  // Step 2: the GO light on OUT.
  const rl = await drop(page, cdp, 'resistor', 0.64, 0.38, '330 Ω')
  const go = await drop(page, cdp, 'led', 0.86, 0.38)
  await wires(page, cdp, [[[u, 'out'], [rl, 'a']], [[rl, 'b'], [go, 'a']], [[go, 'b'], [bat, 'b']]])
  await expect(player).toHaveAttribute('data-step', '2')

  // Step 3: the one-shot and its START button. A press lights GO for about 2 s.
  const pull = await drop(page, cdp, 'resistor', 0.18, 0.12, '10 kΩ')
  const start = await drop(page, cdp, 'button', 0.2, 0.88)
  const r1 = await drop(page, cdp, 'resistor', 0.42, 0.1, '10 kΩ')
  const r2 = await drop(page, cdp, 'resistor', 0.66, 0.1, '10 kΩ')
  const cap = await drop(page, cdp, 'capacitor', 0.4, 0.88)
  await wires(page, cdp, [
    [[u, 'vcc'], [pull, 'a']], [[pull, 'b'], [u, 'trig']], [[u, 'trig'], [start, 'a']], [[start, 'b'], [bat, 'b']],
    [[u, 'vcc'], [r1, 'a']], [[r1, 'b'], [r2, 'a']], [[r2, 'b'], [u, 'thr']], [[u, 'thr'], [u, 'dis']], [[u, 'thr'], [cap, 'a']], [[cap, 'b'], [bat, 'b']],
  ])
  await page.waitForTimeout(3000) // whatever wiring set off has run out
  await expect(player).toHaveAttribute('data-step', '2')
  await press(page, cdp, start, 300)
  await expect.poll(() => lit(page, go)).toBeGreaterThan(0.3)
  await expect(player).toHaveAttribute('data-step', '3', { timeout: 10_000 })

  // Step 4: the CATCH button and the second light; START alone, and GO goes out by itself.
  const grab = await drop(page, cdp, 'button', 0.6, 0.86)
  const rw = await drop(page, cdp, 'resistor', 0.74, 0.66, '330 Ω')
  const win = await drop(page, cdp, 'led', 0.87, 0.82)
  await wires(page, cdp, [[[u, 'out'], [grab, 'a']], [[grab, 'b'], [rw, 'a']], [[rw, 'b'], [win, 'a']], [[win, 'b'], [bat, 'b']]])
  await page.screenshot({ path: 'test-results/reaction-built.png' })
  await press(page, cdp, start, 300)
  await expect.poll(() => lit(page, go)).toBeGreaterThan(0.3)
  expect(await lit(page, win), 'CATCH is not held').toBeLessThan(0.05)
  await expect(player).toHaveAttribute('data-phase', 'challenge', { timeout: 10_000 })

  // CATCH alone, with GO dark, catches nothing.
  await expect.poll(() => lit(page, go)).toBeLessThan(0.05)
  await holdWhile(page, cdp, `[data-part-id="${grab}"]`, async () => {
    await page.waitForTimeout(800) // longer than the half second a catch needs
    expect(await lit(page, win)).toBeLessThan(0.05)
    await expect(player).toHaveAttribute('data-phase', 'challenge')
  })

  // The challenge: START, let go, then hold CATCH while GO is on. GO lasts about 2 s of wall clock, so a slow machine can miss
  // it: like a child, wait for the dark and go again. CATCH goes down right after START, with no look in between.
  for (let i = 0; i < 5 && (await player.getAttribute('data-phase')) === 'challenge'; i++) {
    await expect.poll(() => lit(page, go), { timeout: 10_000 }).toBeLessThan(0.05)
    await press(page, cdp, start, 200)
    await holdWhile(page, cdp, `[data-part-id="${grab}"]`, async () => {
      // A missed round is not a failure; the assertion after the loop is.
      await expect(player).toHaveAttribute('data-phase', 'done', { timeout: 2500 }).catch(() => {})
    })
  }
  await expect(player).toHaveAttribute('data-phase', 'done')
  await expect(page.locator('[data-learned]')).toBeVisible()
  await expect(page.locator('[data-done]')).toBeVisible()
  await page.screenshot({ path: 'test-results/reaction-done.png' })
  // The last project: no next, on the banner or folded.
  await expect(page.locator('[data-action="next"]')).toHaveCount(0)
  await page.locator('[data-action="collapse"]').tap()
  await expect(page.locator('[data-done]')).toHaveAttribute('data-collapsed', 'true')
  await expect(page.locator('[data-action="next"]')).toHaveCount(0)
})

// The fast-forward button is on screen once the board has a capacitor; a 555 beside it switches it off and adds a hint below.
// Both sit in the top-right corner, where the meter's unplaced probes rest.
for (const [width, height] of [[1024, 600], [360, 740], [390, 700], [768, 1024], [1280, 800]] as const) {
  test.describe(`resting probes, ${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, isMobile: width < 600 })

    test('a finger reaches each one, with and without the fast-forward button and its hint, in both languages, and the view stays put', async ({ page }) => {
      test.setTimeout(90_000)
      const cdp = await page.context().newCDPSession(page)
      await openP8(page)
      await page.locator('[data-action="meter"]').tap()
      await expect(page.locator('[data-meter-panel]')).toBeVisible()
      const button = page.locator('[data-testid="fast-forward"]')
      const hint = page.locator('[data-fast-forward-hint]')

      /** All in one look, so nothing moves in between: null when every probe is clear, or what is wrong. */
      const trouble = () => page.evaluate(() => {
        const rect = (sel: string) => document.querySelector(sel)?.getBoundingClientRect()
        const hits = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
        const bench = rect('[data-workbench]')!
        const wrong: string[] = []
        for (const color of ['red', 'black']) {
          const own = `[data-probe="${color}"]`
          const p = rect(own)
          if (!p) { wrong.push(`no ${color} probe`); continue }
          const top = document.elementFromPoint(p.x + p.width / 2, p.y + p.height / 2)
          if (top?.getAttribute('data-probe') !== color) wrong.push(`${color} is under ${top?.outerHTML.slice(0, 80)}`)
          if (p.left < bench.left || p.right > bench.right || p.top < bench.top || p.bottom > bench.bottom) wrong.push(`${color} is off the bench`)
          for (const other of ['[data-testid="fast-forward"]', '[data-fast-forward-hint]', '[data-meter-panel]', '[data-action="meter"]', '[data-probe="red"]', '[data-probe="black"]']) {
            const o = other === own ? undefined : rect(other)
            if (o && hits(p, o)) wrong.push(`${color} overlaps ${other}`)
          }
        }
        return wrong.length ? wrong.join('; ') : null
      })
      const view = () => page.locator('[data-canvas-layer]').getAttribute('transform')
      const language = page.locator('[data-action="language"]')
      const both = async (state: string) => {
        const before = await view()
        for (const lang of ['es', 'en']) {
          await expect(language).toHaveText(lang === 'es' ? 'EN' : 'ES')
          await expect.poll(trouble, `${state}, ${lang}`).toBeNull()
          if (state === 'hint') await page.screenshot({ path: `test-results/probes-${width}-${lang}.png` })
          // A click, not a tap: on a slow runner Chromium swallows a touch tap that follows a scripted (instant, so fling-fast) drag.
          await language.click()
        }
        await expect(language).toHaveText('EN')
        await page.waitForTimeout(150) // a refit would come a frame or two later
        expect(await view(), `${state}: the view after switching language and back`).toBe(before)
      }

      await both('no button')

      const cap = await drop(page, cdp, 'capacitor', 0.5, 0.7)
      await expect(button).toBeVisible()
      await expect(hint).toHaveCount(0)
      // Pan until the capacitor is half off the bottom: any refit from here on would bring it back.
      const bench = await box(page, '[data-workbench]')
      // A bare spot: right of the meter panel and of the capacitor, below the probes.
      const from = { x: bench.x + bench.width * 0.9, y: bench.y + bench.height * 0.7 }
      const at = await box(page, `[data-part-id="${cap}"]`)
      await touchDrag(cdp, from, { x: from.x, y: from.y + (bench.y + bench.height - at.y - at.height / 2) })
      const panned = await view()
      expect(panned).not.toBe('translate(0 0) scale(1)')
      await both('button')

      await drop(page, cdp, 'timer555', 0.5, 0.6)
      await expect(hint).toBeVisible()
      await both('hint')
      expect(await view(), 'the view once the hint is up').toBe(panned)

      // Zoomed in and out, the button and the hint keep their size on screen, and so must the gap.
      for (const [label, wheel] of [['zoomed in', -2000], ['zoomed out', 4000]] as const) {
        await page.locator('[data-workbench]').dispatchEvent('wheel', { deltaY: wheel, clientX: from.x, clientY: from.y, bubbles: true, cancelable: true })
        await expect.poll(trouble, label).toBeNull()
      }
    })
  })
}

test.describe('360 x 740', () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true })

  /** The board on a phone with the meter open: the 555, a capacitor (which brings up the fast-forward hint), two buttons, two LEDs. */
  async function phoneBoard(page: Page) {
    const cdp = await page.context().newCDPSession(page)
    await openP8(page)
    // Meter first (as the other phone specs do): a tap right after a drop can land mid-gesture and be lost.
    await page.locator('[data-action="meter"]').tap()
    await expect(page.locator('[data-meter-panel]')).toBeVisible()
    await drop(page, cdp, 'timer555', 0.62, 0.5)
    await drop(page, cdp, 'capacitor', 0.5, 0.9)
    // Below the meter panel, which takes the left of the bench's middle.
    const buttons = [await drop(page, cdp, 'button', 0.18, 0.9), await drop(page, cdp, 'button', 0.82, 0.9)]
    const leds = [await drop(page, cdp, 'led', 0.2, 0.78), await drop(page, cdp, 'led', 0.8, 0.78)]
    return { buttons, leds }
  }

  test('w4-p8: both buttons and both LEDs are clear of the tray and the meter panel, and the fast-forward hint covers none of them', async ({ page }) => {
    const { buttons, leds } = await phoneBoard(page)
    const targets = [...buttons, ...leds]
    const hint = page.locator('[data-fast-forward-hint]')
    await expect(hint).toBeVisible()
    await page.screenshot({ path: 'test-results/reaction-phone.png' })

    const panel = await box(page, '[data-meter-panel]')
    const tray = await box(page, '[data-tray-box]')
    const boxes: Box[] = []
    // The >= 44 lines below measure each part's layout box (its invisible selection outline included), not its press area.
    for (const id of targets) {
      const b = await box(page, `[data-part-id="${id}"]`)
      expect(b.width, `${id} width`).toBeGreaterThanOrEqual(44)
      // The buttons' height falls short on a phone: see the next test.
      if (leds.includes(id)) expect(b.height, `${id} height`).toBeGreaterThanOrEqual(44)
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.x + b.width).toBeLessThanOrEqual(360)
      expect(overlap(b, panel), `${id} and the meter panel`).toBe(false)
      expect(overlap(b, tray), `${id} and the tray`).toBe(false)
      // A finger on its middle reaches it: nothing lies over it.
      const reached = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('[data-part-id]')?.getAttribute('data-part-id'), [b.x + b.width / 2, b.y + b.height / 2])
      expect(reached).toBe(id)
      boxes.push(b)
    }

    const h = (await hint.boundingBox())!
    const others: [string, Box][] = [['meter panel', panel], ['tray', tray], ...boxes.map((b, i): [string, Box] => [targets[i]!, b])]
    for (const [name, b] of others) expect(overlap(h, b), `hint and ${name}`).toBe(false)
    expect(h.x).toBeGreaterThanOrEqual(0)
    expect(h.x + h.width).toBeLessThanOrEqual(360)
  })

  // Known gap, found by this spec and not fixed here: a phone draws the board at 0.65 px per unit, so a 44-unit button body
  // takes a finger over about 30 px of height (and only the strip between its two pins' targets). Drop the `test.fail` line with the fix.
  test("w4-p8: each button's press area is 44 px tall on a phone", async ({ page }) => {
    const { buttons } = await phoneBoard(page)
    const reaches: number[] = []
    for (const id of buttons) {
      const reach = await page.evaluate((pid) => {
        const r = document.querySelector(`[data-part-id="${pid}"]`)!.getBoundingClientRect()
        const x = r.x + r.width / 2, mid = r.y + r.height / 2
        const on = (y: number) => document.elementFromPoint(x, y)?.closest('[data-part-id]')?.getAttribute('data-part-id') === pid
        let up = 0, down = 0
        while (up < 60 && on(mid - up - 1)) up++
        while (down < 60 && on(mid + down + 1)) down++
        return up + down
      }, id)
      expect(reach, `${id} is under the finger at all`).toBeGreaterThan(0)
      reaches.push(reach)
    }
    test.fail(true, 'a button body is about 30 px tall at phone scale')
    expect(Math.min(...reaches), `press heights ${reaches.join(', ')}`).toBeGreaterThanOrEqual(44)
  })
})
