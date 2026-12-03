import { test, expect } from '@playwright/test'
import { touchDrag, dropFromTray, terminal, partId, wireMid } from './helpers'
import type { Page } from '@playwright/test'

test.use({ viewport: { width: 1024, height: 600 }, hasTouch: true, locale: 'es-MX' })

async function onboard(page: Page) {
  await page.goto('/')
  await expect(page).toHaveURL(/\/bienvenida$/)
  await page.locator('#name').fill('Sofi')
  await page.getByTestId('next').tap()
  await page.locator('[data-age="10"]').tap()
  await page.getByTestId('next').tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await page.getByTestId('go').tap()
  await expect(page).toHaveURL(/\/mapa$/)
}

test('onboard as Sofi, play w1-p1 to the end by touch, keep playing, and see the stars on the map', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)

  const node1 = page.locator('[data-node="w1-p1"]')
  await expect(node1).toHaveAttribute('data-recommended', 'true')
  await node1.tap()
  await expect(page).toHaveURL(/\/proyecto\/w1-p1$/)
  const player = page.locator('[data-phase]')
  await expect(player).toHaveAttribute('data-phase', 'intro')
  await page.locator('[data-action="start"]').tap()
  await expect(player).toHaveAttribute('data-phase', 'guided')

  // Guided: battery, lamp, two wires.
  await dropFromTray(page, cdp, 'battery', 0.25, 0.45)
  await expect(player).toHaveAttribute('data-step', '1')
  await dropFromTray(page, cdp, 'lamp', 0.7, 0.45)
  await expect(player).toHaveAttribute('data-step', '2')
  const bat = await partId(page, 'battery')
  const lamp = await partId(page, 'lamp')
  await touchDrag(cdp, await terminal(page, bat, 'a'), await terminal(page, lamp, 'a'))
  await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, bat, 'b'))
  // Shown once in the bubble (aria-hidden) and announced once by the live region: exactly one
  // occurrence outside aria-hidden subtrees, and exactly one visible bubble.
  await expect(page.locator('[data-peek="cheer"]').getByText('¡Lo lograste, Sofi!')).toBeVisible()
  await expect(page.locator('[data-peek="cheer"]')).toHaveCount(1)
  expect(await page.evaluate((s) => {
    const all = [...document.querySelectorAll('body *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.includes(s)))
    return all.filter((e) => !e.closest('[aria-hidden="true"]')).length
  }, '¡Lo lograste, Sofi!')).toBe(1)
  await expect(player).toHaveAttribute('data-phase', 'challenge')

  // Challenge: two lamps in series. Delete the wire back to −, add a lamp, rewire.
  await dropFromTray(page, cdp, 'lamp', 0.45, 0.85)
  await expect(page.locator('[data-part-id][data-kind="lamp"]')).toHaveCount(2)
  const lamp2 = await partId(page, 'lamp', 1)
  const backId = (await page.locator('[data-wire-id]').nth(1).getAttribute('data-wire-id'))!
  // Tap the middle of the wire back to −.
  const mid = await wireMid(page, backId)
  await page.touchscreen.tap(mid.x, mid.y)
  await page.locator('[data-action="delete-wire"]').tap()
  await expect(page.locator('[data-wire-id]')).toHaveCount(1)
  await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, lamp2, 'a'))
  await touchDrag(cdp, await terminal(page, lamp2, 'b'), await terminal(page, bat, 'b'))
  await expect(player).toHaveAttribute('data-phase', 'done')

  // The banner shows, nothing blocks the bench, and the tray now offers every World 1 and World 2 part.
  const banner = page.locator('[data-done]')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('¡Reto logrado, Sofi!')
  await expect(page.locator('[data-tray-item]')).toHaveCount(16)
  await dropFromTray(page, cdp, 'switch', 0.2, 0.2)
  await expect(page.locator('[data-part-id]')).toHaveCount(4)
  await expect(page.locator('[data-part-id][data-kind="switch"]')).toHaveCount(1)
  await expect(player).toHaveAttribute('data-phase', 'done')

  await banner.locator('[data-action="map"]').tap()
  await expect(page).toHaveURL(/\/mapa$/)
  const stars = Number(await page.locator('[data-node="w1-p1"]').getAttribute('data-stars'))
  expect(stars).toBeGreaterThanOrEqual(2)
  await expect(page.locator('[data-node="w1-p1"] [data-star-filled="true"]')).toHaveCount(stars)
  await expect(page.locator('[data-node="w1-p2"]')).toHaveAttribute('data-recommended', 'true')
})

test('w1-p2: the switch goals wait until the kid toggles the switch by touch', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await page.locator('[data-node="w1-p2"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w1-p2$/)
  const player = page.locator('[data-phase]')
  await page.locator('[data-action="start"]').tap()

  await dropFromTray(page, cdp, 'battery', 0.15, 0.4)
  await dropFromTray(page, cdp, 'lamp', 0.8, 0.4)
  await expect(player).toHaveAttribute('data-step', '1')
  await dropFromTray(page, cdp, 'switch', 0.48, 0.2)
  await expect(player).toHaveAttribute('data-step', '2')
  const bat = await partId(page, 'battery')
  const sw = await partId(page, 'switch')
  const lamp = await partId(page, 'lamp')
  await touchDrag(cdp, await terminal(page, bat, 'a'), await terminal(page, sw, 'a'))
  await touchDrag(cdp, await terminal(page, sw, 'b'), await terminal(page, lamp, 'a'))
  await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, bat, 'b'))
  await expect(page.locator('[data-wire-id]')).toHaveCount(3)
  // Wired right, but the kid hasn't tried the switch: the step waits.
  await page.waitForTimeout(1500)
  await expect(player).toHaveAttribute('data-step', '2')
  const tapPart = async (id: string) => {
    const b = (await page.locator(`[data-part-id="${id}"]`).boundingBox())!
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
  }
  await tapPart(sw) // on: the kid has now seen it off and on
  await expect(player).toHaveAttribute('data-phase', 'challenge')

  // Challenge: a second lamp in series, with the switch still on.
  await dropFromTray(page, cdp, 'lamp', 0.8, 0.8)
  const lamp2 = await partId(page, 'lamp', 1)
  await page.touchscreen.tap(5, 300) // deselect
  const back = (await page.locator('[data-wire-id]').nth(2).getAttribute('data-wire-id'))!
  const mid = await wireMid(page, back)
  await page.touchscreen.tap(mid.x, mid.y)
  await page.locator('[data-action="delete-wire"]').tap()
  await expect(page.locator('[data-wire-id]')).toHaveCount(2)
  await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, lamp2, 'a'))
  await touchDrag(cdp, await terminal(page, lamp2, 'b'), await terminal(page, bat, 'b'))
  await expect.poll(async () => Number(await page.locator(`[data-part-id="${lamp2}"]`).getAttribute('data-lit'))).toBeGreaterThan(0.1)
  // Both lamps glow, but nobody has switched them off yet.
  await page.waitForTimeout(1500)
  await expect(player).toHaveAttribute('data-phase', 'challenge')
  await tapPart(sw) // off
  await expect(player).toHaveAttribute('data-phase', 'done')
  await expect(page.locator('[data-done]')).toBeVisible()
})
