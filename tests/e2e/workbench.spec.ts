import { test, expect, type Page } from '@playwright/test'

test.use({ viewport: { width: 1024, height: 600 }, hasTouch: true })

async function centre(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error(`no box for ${selector}`)
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 })
  await page.mouse.move(to.x, to.y, { steps: 5 })
  await page.mouse.up()
}

test('build battery -> lamp with two wires and light the lamp', async ({ page }) => {
  await page.goto('/dev/workbench?empty=1')
  await expect(page.locator('[data-tray-item="battery"]')).toBeVisible()
  const svg = (await page.locator('[data-workbench]').boundingBox())!

  await drag(page, await centre(page, '[data-tray-item="battery"]'), { x: svg.x + svg.width * 0.25, y: svg.y + svg.height * 0.5 })
  await drag(page, await centre(page, '[data-tray-item="lamp"]'), { x: svg.x + svg.width * 0.7, y: svg.y + svg.height * 0.5 })
  await expect(page.locator('[data-part-id]')).toHaveCount(2)

  const bat = (await page.locator('[data-part-id]:has(text)').first().getAttribute('data-part-id'))!
  const lamp = (await page.locator('[data-part-id]').nth(1).getAttribute('data-part-id'))!
  const t = (id: string, p: 'a' | 'b') => centre(page, `[data-terminal="${id}:${p}"]`)

  await drag(page, await t(bat, 'a'), await t(lamp, 'a'))
  await drag(page, await t(lamp, 'b'), await t(bat, 'b'))

  await expect(page.locator('[data-wire-id]')).toHaveCount(2)
  await expect
    .poll(async () => Number(await page.locator(`[data-part-id="${lamp}"]`).getAttribute('data-lit')))
    .toBeGreaterThan(0.5)
})
