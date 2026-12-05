import { test, expect, type Page } from '@playwright/test'
import { touchDrag, dropFromTray, terminal, partId, wireMid } from './helpers'

test.use({ hasTouch: true, locale: 'es-MX' })

// Set SHOTS=<dir> to also save the review screenshots.
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.waitForTimeout(400) // let the sheet / banner finish arriving
  await page.screenshot({ path: `${process.env.SHOTS}/task-11-${name}.png` })
}

async function onboard(page: Page) {
  await page.goto('/')
  await page.locator('#name').fill('Sofi')
  await page.getByTestId('next').tap()
  await page.locator('[data-age="10"]').tap()
  await page.getByTestId('next').tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await page.getByTestId('go').tap()
  await expect(page).toHaveURL(/\/mapa$/)
}

/** Battery, lamp, LED and a knob on the bench; the battery and lamp wired up. */
async function build(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await dropFromTray(page, cdp, 'battery', 0.22, 0.45)
  await dropFromTray(page, cdp, 'lamp', 0.6, 0.3)
  await dropFromTray(page, cdp, 'led', 0.6, 0.68)
  await dropFromTray(page, cdp, 'knob', 0.85, 0.5)
  await expect(page.locator('[data-part-id]')).toHaveCount(4)
  const bat = await partId(page, 'battery')
  const lamp = await partId(page, 'lamp')
  await touchDrag(cdp, await terminal(page, bat, 'a'), await terminal(page, lamp, 'a'))
  await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, bat, 'b'))
  await expect(page.locator('[data-wire-id]')).toHaveCount(2)
}

const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const [width, height, tag] of [[1024, 600, '1024'], [390, 844, '390']] as const) {
  test(`${width}×${height}: build in the Taller libre, it saves itself and survives a reload; Mis circuitos lists it`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await onboard(page)
    await page.locator('[data-action="sandbox"]').tap()
    await expect(page).toHaveURL(/\/taller\?c=/)
    await expect(page.locator('[data-taller]')).toContainText('Mi circuito 1')
    await expect(page.locator('[data-tray-item]')).toHaveCount(16)
    await build(page)
    await expect(page.locator('[data-saved]')).toBeVisible()
    await shot(page, `taller-${tag}`)
    expect(await horizontalOverflow(page)).toBe(0)
    for (const a of ['back', 'my-circuits', 'new-circuit']) expect((await page.locator(`[data-taller] header [data-action="${a}"]`).boundingBox())!.height).toBeGreaterThanOrEqual(44)

    // Saved for real (IndexedDB): a reload brings the same circuit back, including an edit made just
    // before it (well inside the autosave second: saved as the page goes away).
    await page.locator('[data-tray-item="buzzer"]').tap()
    await expect(page.locator('[data-part-id]')).toHaveCount(5)
    await page.reload()
    await expect(page.locator('[data-part-id]')).toHaveCount(5)
    await expect(page.locator('[data-wire-id]')).toHaveCount(2)

    // A second circuit, then the sheet.
    await page.locator('[data-taller] header [data-action="new-circuit"]').tap()
    await expect(page.locator('[data-taller]')).toContainText('Mi circuito 2')
    await expect(page.locator('[data-part-id]')).toHaveCount(0)
    await dropFromTray(page, await page.context().newCDPSession(page), 'motor', 0.5, 0.5)
    await page.locator('[data-action="my-circuits"]').tap()
    const sheet = page.locator('[data-sheet="circuits"]')
    await expect(sheet.locator('[data-circuit-item]')).toHaveCount(2)
    // Measure the sheet once it has arrived: mid-slide, a 44 px button can read as 43.99997.
    await expect(sheet.locator('[role="dialog"]')).not.toHaveClass(/transition-|translate-/)
    await shot(page, `sheet-${tag}`)
    for (const b of await sheet.locator('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await sheet.locator('[data-circuit-item]').filter({ hasText: 'Mi circuito 1' }).locator('[data-action="open"]').tap()
    await expect(sheet).toHaveCount(0)
    await expect(page.locator('[data-part-id]')).toHaveCount(5)
  })
}

test('a battery and a buzzer placed in the Taller libre are still there after a reload; Mis circuitos lists "Mi circuito 1"', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 })
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await page.locator('[data-action="sandbox"]').tap()
  await expect(page.locator('[data-taller]')).toContainText('Mi circuito 1')
  await dropFromTray(page, cdp, 'battery', 0.3, 0.5)
  await dropFromTray(page, cdp, 'buzzer', 0.7, 0.5)
  await expect(page.locator('[data-part-id]')).toHaveCount(2)
  await page.waitForTimeout(1200) // past the autosave second
  await expect(page.locator('[data-saved]')).toBeVisible() // saved by the timer, not just on the way out
  await page.reload()
  await expect(page.locator('[data-part-id]')).toHaveCount(2)
  await expect(page.locator('[data-part-id][data-kind="battery"]')).toHaveCount(1)
  await expect(page.locator('[data-part-id][data-kind="buzzer"]')).toHaveCount(1)
  await page.locator('[data-action="my-circuits"]').tap()
  const items = page.locator('[data-sheet="circuits"] [data-circuit-item]')
  await expect(items).toHaveCount(1)
  await expect(items).toContainText('Mi circuito 1')
})

test('"Llévalo al taller libre" copies a finished project into a new circuit and opens it', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 })
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await page.locator('[data-node="w1-p1"]').tap()
  const player = page.locator('[data-phase]')
  await page.locator('[data-action="start"]').tap()
  await dropFromTray(page, cdp, 'battery', 0.25, 0.45)
  await dropFromTray(page, cdp, 'lamp', 0.7, 0.45)
  const bat = await partId(page, 'battery')
  const lamp = await partId(page, 'lamp')
  await touchDrag(cdp, await terminal(page, bat, 'a'), await terminal(page, lamp, 'a'))
  await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, bat, 'b'))
  await expect(player).toHaveAttribute('data-phase', 'challenge')
  await dropFromTray(page, cdp, 'lamp', 0.45, 0.85)
  const lamp2 = await partId(page, 'lamp', 1)
  const back = (await page.locator('[data-wire-id]').nth(1).getAttribute('data-wire-id'))!
  const mid = await wireMid(page, back)
  await page.touchscreen.tap(mid.x, mid.y)
  await page.locator('[data-action="delete-wire"]').tap()
  await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, lamp2, 'a'))
  await touchDrag(cdp, await terminal(page, lamp2, 'b'), await terminal(page, bat, 'b'))
  await expect(player).toHaveAttribute('data-phase', 'done')
  const btn = page.locator('[data-done] [data-action="workshop"]')
  await expect(btn).toHaveText('Llévalo al taller libre')
  await shot(page, 'banner-1024')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot(page, 'banner-390')
  await btn.tap()
  await expect(page).toHaveURL(/\/taller\?c=/)
  await expect(page.locator('[data-taller]')).toContainText('Circuito de ¡Prende el…')
  await expect(page.locator('[data-part-id]')).toHaveCount(3)
  await expect(page.locator('[data-wire-id]')).toHaveCount(3)
})

test('leaving for the map right after an edit and coming back keeps the circuit', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 })
  await onboard(page)
  await page.locator('[data-action="sandbox"]').tap()
  await expect(page.locator('[data-tray-item]')).toHaveCount(16)
  await build(page)
  await page.locator('[data-tray-item="buzzer"]').tap()
  await expect(page.locator('[data-part-id]')).toHaveCount(5)
  await page.locator('[data-taller] [data-action="back"]').tap()
  await expect(page).toHaveURL(/\/mapa$/)
  await page.waitForTimeout(1500) // past the autosave second: nothing from the map may land in the circuit
  await page.locator('[data-action="sandbox"]').tap()
  await expect(page.locator('[data-taller]')).toContainText('Mi circuito 1')
  await expect(page.locator('[data-part-id]')).toHaveCount(5)
  await expect(page.locator('[data-wire-id]')).toHaveCount(2)
})
