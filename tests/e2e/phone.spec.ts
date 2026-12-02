import { test, expect } from '@playwright/test'
import { touchDrag, dropFromTray, terminal, partId } from './helpers'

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
