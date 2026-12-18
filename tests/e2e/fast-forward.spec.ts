import { test, expect, type CDPSession, type Page } from '@playwright/test'
import { centre, dropFromTray, onboard, partId, terminal, touchDrag } from './helpers'

test.use({ hasTouch: true, locale: 'es-MX', viewport: { width: 1024, height: 600 } })

async function openTaller(page: Page) {
  await onboard(page)
  await page.locator('[data-action="sandbox"]').tap()
  await expect(page.locator('[data-workbench]')).toBeVisible()
}

async function wires(page: Page, cdp: CDPSession, list: [string, string, string, string][]) {
  let n = await page.locator('[data-wire-id]').count()
  for (const [a, pa, b, pb] of list) {
    await touchDrag(cdp, await terminal(page, a, pa), await terminal(page, b, pb))
    await expect(page.locator('[data-wire-id]')).toHaveCount(++n)
  }
}

const charge = async (page: Page, id: string) => Number(await page.locator(`[data-part-id="${id}"]`).getAttribute('data-charge'))

test('fast-forward settles a slow RC circuit at once, and the button is a full-size target', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  const ff = page.locator('[data-testid="fast-forward"]')
  await expect(ff).toHaveCount(0) // no capacitor yet

  await dropFromTray(page, cdp, 'battery', 0.12, 0.5, '9 V')
  await dropFromTray(page, cdp, 'resistor', 0.45, 0.2, '10 kΩ')
  await dropFromTray(page, cdp, 'capacitor', 0.6, 0.7)
  const bat = await partId(page, 'battery')
  const res = await partId(page, 'resistor')
  const cap = await partId(page, 'capacitor')
  await wires(page, cdp, [[bat, 'a', res, 'a'], [res, 'b', cap, 'a'], [cap, 'b', bat, 'b']])
  // The biggest capacitor (100 -> 470 -> 1000 µF): time constant 10 s, too slow to wait for.
  const at = await centre(page, `[data-part-id="${cap}"]`)
  await page.touchscreen.tap(at.x, at.y)
  const value = page.locator('[data-action="value"]')
  for (const v of ['470 µF', '000 µF']) {
    const hit = (await value.locator('[data-hit]').boundingBox())!
    await page.touchscreen.tap(hit.x + hit.width / 2, hit.y + hit.height / 2)
    await expect(value).toContainText(v)
  }
  await expect(ff).toBeVisible()
  await expect(ff).toBeEnabled()
  await expect(ff).toContainText('Adelantar')
  const box = (await ff.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
  expect(await charge(page, cap) * 16).toBeLessThan(6) // still charging (tau is 10 s; a slow runner may have taken a few seconds)

  await ff.tap()
  await expect.poll(async () => Math.abs((await charge(page, cap)) * 16 - 9) / 9, { timeout: 1500 }).toBeLessThan(0.02)
})

test('with a 555 on the board the button is disabled and says why', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await openTaller(page)
  await dropFromTray(page, cdp, 'capacitor', 0.3, 0.5)
  await dropFromTray(page, cdp, 'timer555', 0.6, 0.5)
  const ff = page.locator('[data-testid="fast-forward"]')
  await expect(ff).toBeDisabled()
  await expect(page.locator('[data-fast-forward-hint]')).toHaveText('Este circuito late solo: no hay nada que adelantar.')
})
