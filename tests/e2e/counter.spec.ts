import { test, expect, type CDPSession, type Page } from '@playwright/test'
import { dropFromTray, holdWhile, onboard, partId, showInTray, wire } from './helpers'

test.use({ hasTouch: true, locale: 'es-MX', viewport: { width: 1024, height: 600 } })

type Pin = [string, string]
type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5

async function wires(page: Page, cdp: CDPSession, list: [Pin, Pin][]) {
  for (const [a, b] of list) await wire(page, cdp, a, b)
}

/** From the map to the guided phase of a World 4 project. */
async function openProject(page: Page, id: string) {
  await page.locator(`[data-node="${id}"]`).scrollIntoViewIfNeeded()
  await page.locator(`[data-node="${id}"]`).tap()
  await expect(page).toHaveURL(new RegExp(`/proyecto/${id}$`))
  await page.locator('[data-action="start"]').tap()
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'guided')
}

/** A real finger on the button for `ms`, then up. */
const press = (page: Page, cdp: CDPSession, btn: string, ms = 350) => holdWhile(page, cdp, `[data-part-id="${btn}"]`, () => page.waitForTimeout(ms))

test('w4-p5 is done: the next button leads to w4-p6, "El contador"', async ({ page }) => {
  test.setTimeout(120_000)
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await openProject(page, 'w4-p5')
  // The 555 monostable of the timer spec: 10 kΩ pull-up on TRIG and the button to the -, 10 kΩ and a capacitor on THR and DIS.
  await dropFromTray(page, cdp, 'battery', 0.08, 0.5, '9 V')
  await dropFromTray(page, cdp, 'timer555', 0.4, 0.5)
  await dropFromTray(page, cdp, 'resistor', 0.62, 0.12, '10 kΩ')
  await dropFromTray(page, cdp, 'resistor', 0.2, 0.12, '10 kΩ')
  await dropFromTray(page, cdp, 'button', 0.2, 0.88)
  await dropFromTray(page, cdp, 'capacitor', 0.4, 0.88)
  await dropFromTray(page, cdp, 'resistor', 0.62, 0.72, '330 Ω')
  await dropFromTray(page, cdp, 'led', 0.85, 0.72)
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
  const player = page.locator('[data-phase]')
  await page.waitForTimeout(1500)
  // The guided "holds" step (a 1.1 s light), then the challenge asks for 3 to 6 s: the 470 µF size gives 5.2 s.
  for (let i = 0; i < 6 && (await player.getAttribute('data-phase')) === 'guided'; i++) {
    await press(page, cdp, btn, 150)
    await page.waitForTimeout(2500)
  }
  await expect(player).toHaveAttribute('data-phase', 'challenge', { timeout: 10_000 })
  const at = (await page.locator(`[data-part-id="${cap}"]`).boundingBox())!
  await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2)
  await expect(page.locator('[data-action="value"]')).toContainText('100 µF')
  const hit = (await page.locator('[data-action="value"] [data-hit]').boundingBox())!
  await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2)
  await expect(page.locator('[data-action="value"]')).toContainText('470 µF')
  for (let i = 0; i < 4 && (await player.getAttribute('data-phase')) === 'challenge'; i++) {
    await press(page, cdp, btn, 150)
    await page.waitForTimeout(7000)
  }
  await expect(player).toHaveAttribute('data-phase', 'done')
  await page.locator('[data-action="next"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w4-p6$/)
})

test('w4-p6, "El contador": a button clocks the counter, three LEDs take the light one at a time, and the challenge passes', async ({ page }) => {
  test.setTimeout(120_000)
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await openProject(page, 'w4-p6')
  const player = page.locator('[data-phase]')
  await dropFromTray(page, cdp, 'counter4017', 0.45, 0.5)
  await expect(player).toHaveAttribute('data-step', '1')
  await dropFromTray(page, cdp, 'battery', 0.08, 0.5, '9 V')
  await dropFromTray(page, cdp, 'resistor', 0.85, 0.85, '330 Ω')
  await dropFromTray(page, cdp, 'led', 0.75, 0.2)
  await dropFromTray(page, cdp, 'led', 0.75, 0.4)
  await dropFromTray(page, cdp, 'led', 0.75, 0.6)
  await dropFromTray(page, cdp, 'button', 0.4, 0.85)
  const n = await partId(page, 'counter4017')
  const bat = await partId(page, 'battery')
  const rl = await partId(page, 'resistor')
  const leds = [await partId(page, 'led', 0), await partId(page, 'led', 1), await partId(page, 'led', 2)]
  const btn = await partId(page, 'button')
  await wires(page, cdp, [
    [[bat, 'a'], [n, 'vcc']], [[bat, 'b'], [n, 'gnd']], [[n, 'rst'], [bat, 'b']],
    [[n, 'q0'], [leds[0]!, 'a']], [[n, 'q1'], [leds[1]!, 'a']], [[n, 'q2'], [leds[2]!, 'a']],
    [[leds[0]!, 'b'], [rl, 'a']], [[leds[1]!, 'b'], [rl, 'a']], [[leds[2]!, 'b'], [rl, 'a']], [[rl, 'b'], [bat, 'b']],
    [[n, 'vcc'], [btn, 'a']], [[btn, 'b'], [n, 'clk']],
  ])
  // Q0 is lit at power-up; each press moves the light one LED on.
  const lit = async (id: string) => Number(await page.locator(`[data-part-id="${id}"]`).getAttribute('data-lit'))
  await expect.poll(() => lit(leds[0]!)).toBeGreaterThan(0.3)
  await press(page, cdp, btn)
  await expect.poll(() => lit(leds[1]!)).toBeGreaterThan(0.3)
  await expect.poll(() => lit(leds[0]!)).toBeLessThan(0.05)
  // Six presses finish the guided step, then eight more take three LEDs round twice for the challenge.
  for (let i = 0; i < 24 && (await player.getAttribute('data-phase')) !== 'done'; i++) {
    await press(page, cdp, btn)
    await page.waitForTimeout(400)
  }
  await expect(player).toHaveAttribute('data-phase', 'done')
})

test('w4-p7, "Luces que corren": a 555 clocks the counter, five LEDs chase by themselves, the challenge passes, and w4-p8 is next', async ({ page }) => {
  test.setTimeout(150_000)
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await openProject(page, 'w4-p7')
  const player = page.locator('[data-phase]')
  await dropFromTray(page, cdp, 'counter4017', 0.62, 0.5)
  await dropFromTray(page, cdp, 'timer555', 0.3, 0.62)
  await dropFromTray(page, cdp, 'battery', 0.08, 0.62, '9 V')
  await dropFromTray(page, cdp, 'resistor', 0.22, 0.88, '330 Ω')
  for (let i = 0; i < 5; i++) await dropFromTray(page, cdp, 'led', 0.37 + i * 0.125, 0.82)
  await dropFromTray(page, cdp, 'resistor', 0.15, 0.3, '1 kΩ')
  for (let i = 0; i < 3; i++) await dropFromTray(page, cdp, 'resistor', 0.38 + i * 0.12, 0.08, '10 kΩ')
  await dropFromTray(page, cdp, 'capacitor', 0.05, 0.88)
  await expect(page.locator('[data-part-id]')).toHaveCount(14)
  const n = await partId(page, 'counter4017')
  const u = await partId(page, 'timer555')
  const bat = await partId(page, 'battery')
  const kinds = async (k: string, count: number) => Promise.all(Array.from({ length: count }, (_, i) => partId(page, k, i)))
  const [r330, r1k, r10a, r10b, r10c] = await kinds('resistor', 5)
  const leds = await kinds('led', 5)
  const cap = await partId(page, 'capacitor')
  await wires(page, cdp, [
    [[bat, 'a'], [n, 'vcc']], [[bat, 'b'], [n, 'gnd']],
    ...leds.flatMap((l, i): [Pin, Pin][] => [[[n, `q${i}`], [l, 'a']], [[l, 'b'], [r330!, 'a']]]),
    [[r330!, 'b'], [bat, 'b']],
    [[bat, 'a'], [u, 'vcc']], [[bat, 'b'], [u, 'gnd']], [[u, 'vcc'], [r1k!, 'a']], [[r1k!, 'b'], [u, 'dis']],
    [[u, 'dis'], [r10a!, 'a']], [[r10a!, 'b'], [r10b!, 'a']], [[r10b!, 'b'], [r10c!, 'a']],
    [[r10c!, 'b'], [u, 'thr']], [[u, 'thr'], [u, 'trig']], [[u, 'thr'], [cap, 'a']], [[cap, 'b'], [bat, 'b']],
    [[u, 'out'], [n, 'clk']], [[n, 'q5'], [n, 'rst']],
  ])
  await expect(player).toHaveAttribute('data-phase', 'done', { timeout: 60_000 })
  await page.locator('[data-action="next"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w4-p8$/)
})

test('every pin of the counter has a hit target of at least 44 x 44 px at 1024 x 600', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await page.locator('[data-action="sandbox"]').tap()
  await expect(page.locator('[data-workbench]')).toBeVisible()
  await dropFromTray(page, cdp, 'counter4017', 0.5, 0.45)
  const n = await partId(page, 'counter4017')
  const pins = ['gnd', 'vcc', 'clk', 'rst', 'q0', 'q1', 'q2', 'q3', 'q4', 'q5']
  const boxes: Box[] = []
  for (const pin of pins) {
    const b = (await page.locator(`[data-terminal="${n}:${pin}"]`).boundingBox())!
    expect(b, `${pin} has a box`).not.toBeNull()
    expect(b.width, `${pin} width`).toBeGreaterThanOrEqual(43.9)
    expect(b.height, `${pin} height`).toBeGreaterThanOrEqual(43.9)
    boxes.push(b)
  }
  // Each pin's centre is far enough from every other's to be told apart by touch.
  const c = boxes.map((b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 }))
  for (let i = 0; i < pins.length; i++) {
    for (let j = i + 1; j < pins.length; j++) expect(Math.hypot(c[i]!.x - c[j]!.x, c[i]!.y - c[j]!.y), `${pins[i]} and ${pins[j]}`).toBeGreaterThanOrEqual(44)
  }
})

test.describe('phone', () => {
  const openTaller = async (page: Page) => {
    await onboard(page)
    await page.locator('[data-action="sandbox"]').tap()
    await expect(page.locator('[data-workbench]')).toBeVisible()
  }

  test.describe('390 x 700', () => {
    test.use({ viewport: { width: 390, height: 700 }, isMobile: true })

    test('the fast-forward button is a full-size target named "Adelantar" even with its label hidden', async ({ page }) => {
      const cdp = await page.context().newCDPSession(page)
      await openTaller(page)
      await dropFromTray(page, cdp, 'capacitor', 0.5, 0.5)
      const ff = page.locator('[data-testid="fast-forward"]')
      await expect(ff).toBeVisible()
      const box = (await ff.boundingBox())!
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.x + box.width).toBeLessThanOrEqual(390)
      await expect(page.getByRole('button', { name: 'Adelantar', exact: true })).toHaveCount(1)
    })
  })

  test.describe('360 x 740', () => {
    test.use({ viewport: { width: 360, height: 740 }, isMobile: true })

    test('the counter tray tile draws its chip at least 64 px wide, inside the screen', async ({ page }) => {
      await openTaller(page)
      await showInTray(page, '[data-tray-item="counter4017"]')
      const tile = page.locator('[data-tray-item="counter4017"]')
      expect((await tile.locator('svg').boundingBox())!.width).toBeGreaterThanOrEqual(64)
      const box = (await tile.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(360)
      expect(box.y + box.height).toBeLessThanOrEqual(740)
    })

    test('with a clocked circuit and the meter panel open, the fast-forward hint and the panel do not overlap', async ({ page }) => {
      const cdp = await page.context().newCDPSession(page)
      await openTaller(page)
      // Meter first (as the other phone specs do): a tap right after a drop can land mid-gesture and be lost.
      await page.locator('[data-action="meter"]').tap()
      await expect(page.locator('[data-meter-panel]')).toBeVisible()
      await dropFromTray(page, cdp, 'capacitor', 0.5, 0.7)
      await dropFromTray(page, cdp, 'timer555', 0.5, 0.45)
      const hint = page.locator('[data-fast-forward-hint]')
      await expect(hint).toBeVisible()
      const h = (await hint.boundingBox())!
      const panel = (await page.locator('[data-meter-panel]').boundingBox())!
      const button = (await page.locator('[data-testid="fast-forward"]').boundingBox())!
      expect(overlap(h, panel), 'hint and meter panel').toBe(false)
      expect(overlap(button, panel), 'fast-forward button and meter panel').toBe(false)
      expect(h.x).toBeGreaterThanOrEqual(0)
      expect(h.x + h.width).toBeLessThanOrEqual(360)
      // A narrow column of a few lines, not a tall sliver: at most about four lines of its own text (plus padding).
      const lineHeight = await hint.evaluate((e) => parseFloat(getComputedStyle(e).lineHeight))
      expect(h.height, `hint ${h.height}px for ${lineHeight}px lines`).toBeLessThanOrEqual(5 * lineHeight)
    })
  })
})
