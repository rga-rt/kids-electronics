import { test, expect } from '@playwright/test'
import { centre, deselect, dropFromTray, dropLabelled, holdWhile, onboard, partId, playP1, reading, showInTray, tapWire, term, touchDrag, wire } from './helpers'

test.use({ viewport: { width: 1024, height: 600 }, hasTouch: true, locale: 'es-MX' })

test('w3-p1 by touch: drag the probes onto the battery for volts, tap a wire for mA, then measure two batteries in a row', async ({ page }) => {
  test.setTimeout(60_000)
  const cdp = await page.context().newCDPSession(page)
  await playP1(page, cdp, { near: [0.5, 0.5], far: [0.85, 0.5], delete: 'button' })
  await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'done')
})

test('w3-p3 by touch: the transistor, two measured wires, a weak motor on 10 kΩ nudged to 1 kΩ, and the challenge ends', async ({ page }) => {
  test.setTimeout(60_000)
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await page.locator('[data-node="w3-p3"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w3-p3$/)
  const player = page.locator('[data-phase]')
  await page.locator('[data-action="start"]').tap()
  await expect(player).toHaveAttribute('data-phase', 'guided')

  // Step 0 and 1: the transistor, then both paths: button + 10 kΩ into the base, 330 Ω + LED on the collector.
  await dropFromTray(page, cdp, 'transistor', 0.9, 0.5)
  await expect(player).toHaveAttribute('data-step', '1')
  await dropFromTray(page, cdp, 'battery', 0.4, 0.8)
  await dropFromTray(page, cdp, 'button', 0.5, 0.15)
  await dropLabelled(page, cdp, 'resistor', '10 kΩ', 0.7, 0.15)
  await dropLabelled(page, cdp, 'resistor', '330 Ω', 0.55, 0.55)
  await dropFromTray(page, cdp, 'led', 0.75, 0.85)
  const t = await partId(page, 'transistor')
  const bat = await partId(page, 'battery')
  const bt = await partId(page, 'button')
  const rb = await partId(page, 'resistor', 0)
  const r = await partId(page, 'resistor', 1)
  const led = await partId(page, 'led')
  await wire(page, cdp, [bat, 'a'], [bt, 'a'])
  await wire(page, cdp, [bt, 'b'], [rb, 'a'])
  await wire(page, cdp, [rb, 'b'], [t, 'b']) // wire 2: into the base
  await wire(page, cdp, [bat, 'a'], [r, 'a'])
  await wire(page, cdp, [r, 'b'], [led, 'a']) // wire 4: to the LED
  await wire(page, cdp, [led, 'b'], [t, 'c'])
  await wire(page, cdp, [t, 'e'], [bat, 'b'])
  // The kid presses the button: the LED lights while it is held and the goal is met.
  await holdWhile(page, cdp, `[data-part-id="${bt}"]`, async () => {
    await expect.poll(async () => Number(await page.locator(`[data-part-id="${led}"]`).getAttribute('data-lit'))).toBeGreaterThan(0.3)
  })
  await expect(player).toHaveAttribute('data-step', '2')

  // Steps 2 and 3: the button is held while a different wire is tapped for each reading.
  await page.locator('[data-action="meter"]').tap()
  await tapWire(page, 2)
  await holdWhile(page, cdp, `[data-part-id="${bt}"]`, async () => {
    await expect(reading(page)).toContainText(/0[.,]\d+ ?mA/)
    await expect(player).toHaveAttribute('data-step', '3')
  })
  await tapWire(page, 4)
  await holdWhile(page, cdp, `[data-part-id="${bt}"]`, async () => {
    await expect(reading(page)).toContainText(/(19|20|21|22)[.,]?\d* ?mA/)
  })
  await expect(player).toHaveAttribute('data-phase', 'challenge')
  await page.locator('[data-action="meter"]').tap()

  // Challenge: the motor on the collector, still behind 10 kΩ: it hardly turns, and Chispa nudges toward a smaller resistor.
  await deselect(page)
  await dropFromTray(page, cdp, 'motor', 0.9, 0.2)
  const m = await partId(page, 'motor')
  await wire(page, cdp, [bat, 'a'], [m, 'a'])
  await wire(page, cdp, [m, 'b'], [t, 'c'])
  await expect(page.locator('[data-peek]')).toContainText('Casi no se mueve', { timeout: 15_000 })
  await expect(player).toHaveAttribute('data-phase', 'challenge')

  // Swap 10 kΩ for 1 kΩ: the motor spins hard and the challenge is done.
  const old = await centre(page, `[data-part-id="${rb}"]`)
  await page.touchscreen.tap(old.x, old.y)
  const del = await centre(page, '[data-action="delete"] circle')
  await page.touchscreen.tap(del.x, del.y)
  await expect(page.locator('[data-part-id][data-kind="resistor"]')).toHaveCount(1)
  await deselect(page)
  await dropLabelled(page, cdp, 'resistor', '1 kΩ', 0.7, 0.15)
  const rk = (await page.locator('[data-part-id][data-kind="resistor"]').nth(1).getAttribute('data-part-id'))!
  await wire(page, cdp, [bt, 'b'], [rk, 'a'])
  await wire(page, cdp, [rk, 'b'], [t, 'b'])
  // The kid tries the button: held, the motor spins hard; let go, it stops.
  await holdWhile(page, cdp, `[data-part-id="${bt}"]`, async () => {
    await expect(page.locator(`[data-part-id="${m}"]`)).toHaveAttribute('data-spin', '1')
  })
  await expect(player).toHaveAttribute('data-phase', 'done', { timeout: 15_000 })
  const banner = page.locator('[data-done]')
  await expect(banner).toBeVisible()
  await expect.poll(() => banner.locator('[data-star][data-filled="true"]').count()).toBeGreaterThanOrEqual(1)
})

test('w3-p5 by touch: wire the door alarm with the magnet beside the reed switch, then drag the magnet away and the buzzer sounds', async ({ page }) => {
  test.setTimeout(60_000)
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await page.locator('[data-node="w3-p5"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w3-p5$/)
  const player = page.locator('[data-phase]')
  await page.locator('[data-action="start"]').tap()
  await expect(player).toHaveAttribute('data-phase', 'guided')

  await dropFromTray(page, cdp, 'reed', 0.55, 0.4)
  await expect(player).toHaveAttribute('data-step', '1')
  await dropFromTray(page, cdp, 'transistor', 0.9, 0.5)
  await dropFromTray(page, cdp, 'battery', 0.15, 0.7)
  await dropLabelled(page, cdp, 'resistor', '10 kΩ', 0.45, 0.12)
  await dropFromTray(page, cdp, 'buzzer', 0.8, 0.85)
  const reed = await partId(page, 'reed')
  const t = await partId(page, 'transistor')
  const bat = await partId(page, 'battery')
  const rb = await partId(page, 'resistor')
  const bz = await partId(page, 'buzzer')
  // The magnet goes just under the reed switch: close enough to close it.
  const at = await centre(page, `[data-part-id="${reed}"]`)
  const svg = (await page.locator('[data-workbench]').boundingBox())!
  await showInTray(page, '[data-tray-item="magnet"]')
  await touchDrag(cdp, await centre(page, '[data-tray-item="magnet"]'), { x: at.x, y: at.y + 40 })
  const mg = await partId(page, 'magnet')
  await expect(page.locator(`[data-part-id="${reed}"]`)).toHaveAttribute('data-caught', 'true')

  // Base: 10 kΩ to the +, the reed switch from the base to the −. Collector: the buzzer up to the +. Emitter to the −.
  await wire(page, cdp, [bat, 'a'], [rb, 'a'])
  await wire(page, cdp, [rb, 'b'], [t, 'b'])
  await wire(page, cdp, [t, 'b'], [reed, 'a'])
  await wire(page, cdp, [reed, 'b'], [bat, 'b'])
  await wire(page, cdp, [bat, 'a'], [bz, 'a'])
  await wire(page, cdp, [bz, 'b'], [t, 'c'])
  await wire(page, cdp, [t, 'e'], [bat, 'b'])
  const buzzer = page.locator(`[data-part-id="${bz}"]`)
  // With the magnet at the reed, the transistor is off and the buzzer is quiet.
  await expect(buzzer).toHaveAttribute('data-lit', '0')

  // The finger drags the magnet away: the reed opens, the base fills, and the buzzer sounds.
  await touchDrag(cdp, await centre(page, `[data-part-id="${mg}"]`), { x: svg.x + svg.width * 0.3, y: svg.y + svg.height * 0.3 })
  await expect(page.locator(`[data-part-id="${reed}"]`)).toHaveAttribute('data-caught', 'false')
  await expect.poll(async () => Number(await buzzer.getAttribute('data-lit'))).toBeGreaterThan(0.3)
  // Back close again and it falls quiet: the goal is met when the buzzer has done both.
  await touchDrag(cdp, await centre(page, `[data-part-id="${mg}"]`), { x: at.x, y: at.y + 40 })
  await expect(page.locator(`[data-part-id="${reed}"]`)).toHaveAttribute('data-caught', 'true')
  await expect(player).toHaveAttribute('data-phase', 'challenge')
})
