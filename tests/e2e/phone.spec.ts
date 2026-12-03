import { test, expect } from '@playwright/test'
import { touchDrag, touchArc, centre, dropFromTray, terminal, partId } from './helpers'

// Portrait phone: the workbench gets a portrait viewBox, so parts stay big enough to wire by touch.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'es-MX' })

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

test('390×844: place a battery and a lamp by touch, wire them, and the lamp lights', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await page.goto('/')
  await page.locator('#name').fill('Sofi')
  await page.getByTestId('next').tap()
  await page.locator('[data-age="10"]').tap()
  await page.getByTestId('next').tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await page.getByTestId('go').tap()
  await page.locator('[data-node="w1-p1"]').tap()
  await page.locator('[data-action="start"]').tap()
  const player = page.locator('[data-phase]')
  await expect(player).toHaveAttribute('data-phase', 'guided')

  await dropFromTray(page, cdp, 'battery', 0.3, 0.4)
  await expect(page.locator('[data-part-id]')).toHaveCount(1)
  await dropFromTray(page, cdp, 'lamp', 0.7, 0.6)
  await expect(page.locator('[data-part-id]')).toHaveCount(2)
  const bat = await partId(page, 'battery')
  const lamp = await partId(page, 'lamp')

  // Parts render at ≥ 0.6 px per unit (the battery is 100 units tall), so terminal hit areas (22 px) don't overlap.
  const body = (await page.locator(`[data-part-id="${bat}"]`).boundingBox())!
  expect(body.height).toBeGreaterThanOrEqual(60)
  expect(dist(await terminal(page, bat, 'a'), await terminal(page, bat, 'b'))).toBeGreaterThanOrEqual(44)
  expect(dist(await terminal(page, lamp, 'a'), await terminal(page, lamp, 'b'))).toBeGreaterThanOrEqual(44)

  await touchDrag(cdp, await terminal(page, bat, 'a'), await terminal(page, lamp, 'a'))
  await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, bat, 'b'))
  await expect(page.locator('[data-wire-id]')).toHaveCount(2)
  await expect
    .poll(async () => Number(await page.locator(`[data-part-id="${lamp}"]`).getAttribute('data-lit')))
    .toBeGreaterThan(0.5)
  await expect(player).toHaveAttribute('data-phase', 'challenge')
})

test('390×844: a kid turns the knob by touch, taps it, and uses its slider', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await page.goto('/dev/workbench?demo=knob')
  const knob = page.locator('[data-part-id="knob"]')
  const led = page.locator('[data-part-id="led"]')
  const lit = async () => Number(await led.getAttribute('data-lit'))
  await expect.poll(lit).toBeGreaterThan(0.05)
  const where = await knob.getAttribute('transform')
  const cap = (await knob.locator('[data-knob-cap]').boundingBox())!
  expect(cap.width).toBeGreaterThanOrEqual(43.9)
  const c = { x: cap.x + cap.width / 2, y: cap.y + cap.height / 2 }

  // Turning around the cap: to the top is the middle, then past the right end. The part stays put.
  await touchArc(cdp, c, 14, -80, 0)
  await expect(knob).toHaveAttribute('data-position', '0.5')
  const middle = await lit()
  await touchArc(cdp, c, 14, 0, 200)
  await expect(knob).toHaveAttribute('data-position', '1')
  await expect.poll(lit).toBeLessThan(middle)
  await expect(knob).toHaveAttribute('transform', where!)

  // A tap on the cap selects it; the slider is a full touch target and sets the position.
  await page.touchscreen.tap(c.x, c.y)
  const slider = page.locator('[data-knob-slider]')
  await expect(slider).toBeVisible()
  const hit = (await slider.locator('[data-hit]').boundingBox())!
  expect(hit.height).toBeGreaterThanOrEqual(43.9)
  expect(hit.x).toBeGreaterThanOrEqual(0)
  expect(hit.x + hit.width).toBeLessThanOrEqual(390)
  const track = (await slider.locator('[data-knob-track]').boundingBox())!
  const y = hit.y + hit.height / 2
  await touchDrag(cdp, await centre(page, '[data-knob-slider] [data-hit]'), { x: track.x - 40, y })
  await expect(knob).toHaveAttribute('data-position', '0')
  await expect(knob).toHaveAttribute('transform', where!)

  // Real keys: one press on the focused slider is one 0.05 step.
  await slider.press('ArrowRight')
  await expect(knob).toHaveAttribute('data-position', '0.05')
  await knob.press('ArrowRight')
  await expect(knob).toHaveAttribute('data-position', '0.1')
})

test('390×844: zoomed far out, a finger on the knob body still moves it, without turning it', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await page.goto('/dev/workbench?demo=knob')
  const knob = page.locator('[data-part-id="knob"]')
  await expect.poll(async () => Number(await page.locator('[data-part-id="led"]').getAttribute('data-lit'))).toBeGreaterThan(0.05)
  // Wheel out to the minimum zoom (0.5): about 0.33 px per canvas unit.
  const at = await centre(page, '[data-knob-cap]')
  await page.mouse.move(at.x, at.y)
  await page.mouse.wheel(0, 2000)
  await expect(page.locator('[data-canvas-layer]')).toHaveAttribute('transform', /scale\(0\.5\)/)
  await expect(knob.locator('[data-knob-cap]')).toHaveAttribute('r', '34')
  const cap = (await knob.locator('[data-knob-cap]').boundingBox())!
  const grab = (await knob.locator('[data-knob-grab]').boundingBox())!
  // A real hit test: halfway between the top of the cap and the top of the grab area.
  const from = { x: cap.x + cap.width / 2, y: (grab.y + cap.y) / 2 }
  const where = (await knob.getAttribute('transform'))!
  await touchDrag(cdp, from, { x: from.x + 50, y: from.y - 60 })
  await expect(knob).not.toHaveAttribute('transform', where)
  await expect(knob).toHaveAttribute('data-position', '0.3')
})
