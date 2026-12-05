import { test, expect } from '@playwright/test'
import { centre, dropFromTray, onboard, partId, terminal, touchDrag } from './helpers'

test.use({ viewport: { width: 1024, height: 600 }, hasTouch: true, locale: 'es-MX' })

test('w2-p5 by touch: the fan spins on 3 V, then on 9 V the propeller launches and the challenge ends with stars', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await page.locator('[data-node="w2-p5"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w2-p5$/)
  const player = page.locator('[data-phase]')
  await page.locator('[data-action="start"]').tap()
  await expect(player).toHaveAttribute('data-phase', 'guided')

  // Guided: the 3 V battery, the motor, + to the red dot.
  await dropFromTray(page, cdp, 'battery', 0.25, 0.45)
  await expect(player).toHaveAttribute('data-step', '1')
  await dropFromTray(page, cdp, 'motor', 0.65, 0.45)
  await expect(player).toHaveAttribute('data-step', '2')
  const bat3 = await partId(page, 'battery')
  const motorId = await partId(page, 'motor')
  const motor = page.locator(`[data-part-id="${motorId}"]`)
  await touchDrag(cdp, await terminal(page, bat3, 'a'), await terminal(page, motorId, 'a'))
  await touchDrag(cdp, await terminal(page, motorId, 'b'), await terminal(page, bat3, 'b'))

  // The fan spins: forwards, with its blades really animating, and 3 V is not enough to take off.
  await expect(motor).toHaveAttribute('data-spin', '1')
  const fan = motor.locator('[data-fan]')
  await expect.poll(() => fan.evaluate((f) => f.getAnimations()[0]?.playState)).toBe('running')
  await expect(player).toHaveAttribute('data-phase', 'challenge')
  await expect(motor).not.toHaveAttribute('data-flying', 'true')

  // Swap in the 9 V battery: delete the 3 V one (its wires go too), bring the 9 V one, wire it the same way.
  const old = await centre(page, `[data-part-id="${bat3}"]`)
  await page.touchscreen.tap(old.x, old.y)
  const del = await centre(page, '[data-action="delete"] circle')
  await page.touchscreen.tap(del.x, del.y)
  await expect(page.locator('[data-part-id][data-kind="battery"]')).toHaveCount(0)
  await expect(page.locator('[data-wire-id]')).toHaveCount(0)
  const bench = (await page.locator('[data-workbench]').boundingBox())!
  await touchDrag(cdp, await centre(page, '[data-tray-item="battery"][aria-label$="9 V"]'), { x: bench.x + bench.width * 0.25, y: bench.y + bench.height * 0.45 })
  const bat9 = await partId(page, 'battery')
  await touchDrag(cdp, await terminal(page, bat9, 'a'), await terminal(page, motorId, 'a'))

  // The flight lasts about a second: record it as it happens rather than hoping a poll lands inside it.
  await motor.evaluate((m) => {
    new MutationObserver(() => {
      const prop = m.querySelector('[data-flight]')!
      if (m.getAttribute('data-flying') === 'true' && prop.getAnimations().length > 0) m.setAttribute('data-e2e-flew', 'true')
    }).observe(m, { attributes: true, subtree: true, attributeFilter: ['data-flying', 'class'] })
  })
  await touchDrag(cdp, await terminal(page, motorId, 'b'), await terminal(page, bat9, 'b'))
  await expect(motor).toHaveAttribute('data-e2e-flew', 'true')
  await expect(motor).toHaveAttribute('data-state', 'ok')

  // The challenge completes with 2 or more stars, on the banner and then on the map.
  await expect(player).toHaveAttribute('data-phase', 'done')
  const banner = page.locator('[data-done]')
  await expect(banner).toBeVisible()
  await expect.poll(() => banner.locator('[data-star][data-filled="true"]').count()).toBeGreaterThanOrEqual(2)
  await banner.locator('[data-action="map"]').tap()
  await expect(page).toHaveURL(/\/mapa$/)
  expect(Number(await page.locator('[data-node="w2-p5"]').getAttribute('data-stars'))).toBeGreaterThanOrEqual(2)
})
