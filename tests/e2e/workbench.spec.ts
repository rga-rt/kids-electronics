import { test, expect } from '@playwright/test'
import { centre, touchDrag } from './helpers'

test.use({ viewport: { width: 1024, height: 600 }, hasTouch: true })

test('build battery -> lamp with two wires on a touch device and light the lamp', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await page.addInitScript(() => {
    const w = window as unknown as { __ptrTypes: Set<string> }
    w.__ptrTypes = new Set()
    window.addEventListener('pointerdown', (e) => w.__ptrTypes.add(e.pointerType), true)
  })
  await page.goto('/dev/workbench?empty=1')
  await expect(page.locator('[data-tray-item="battery"]')).toBeVisible()
  const svg = (await page.locator('[data-workbench]').boundingBox())!

  await touchDrag(cdp, await centre(page, '[data-tray-item="battery"]'), { x: svg.x + svg.width * 0.25, y: svg.y + svg.height * 0.5 })
  await touchDrag(cdp, await centre(page, '[data-tray-item="lamp"]'), { x: svg.x + svg.width * 0.7, y: svg.y + svg.height * 0.5 })
  await expect(page.locator('[data-part-id]')).toHaveCount(2)

  const bat = (await page.locator('[data-part-id][data-kind="battery"]').getAttribute('data-part-id'))!
  const lamp = (await page.locator('[data-part-id][data-kind="lamp"]').getAttribute('data-part-id'))!
  const t = (id: string, p: 'a' | 'b') => centre(page, `[data-terminal="${id}:${p}"]`)

  await touchDrag(cdp, await t(bat, 'a'), await t(lamp, 'a'))
  await touchDrag(cdp, await t(lamp, 'b'), await t(bat, 'b'))

  await expect(page.locator('[data-wire-id]')).toHaveCount(2)
  await expect
    .poll(async () => Number(await page.locator(`[data-part-id="${lamp}"]`).getAttribute('data-lit')))
    .toBeGreaterThan(0.5)

  // Tap the battery: its card and the floating rotate/delete buttons (>= 44 px) appear; rotate by touch.
  await page.touchscreen.tap((await centre(page, `[data-part-id="${bat}"]`)).x, (await centre(page, `[data-part-id="${bat}"]`)).y)
  await expect(page.locator('[data-component-card]')).toBeVisible()
  const rot = (await page.locator('[data-action="rotate"] circle').first().boundingBox())!
  expect(rot.width).toBeGreaterThanOrEqual(44)
  const del = (await page.locator('[data-action="delete"] circle').first().boundingBox())!
  expect(del.width).toBeGreaterThanOrEqual(44)
  const card = (await page.locator('[data-component-card]').boundingBox())!
  expect(card.y + card.height).toBeLessThanOrEqual(600)
  await page.touchscreen.tap(rot.x + rot.width / 2, rot.y + rot.height / 2)
  await expect(page.locator(`[data-part-id="${bat}"]`)).toHaveAttribute('transform', /rotate\(90\)/)

  const types = await page.evaluate(() => [...(window as unknown as { __ptrTypes: Set<string> }).__ptrTypes])
  expect(types).toEqual(['touch'])
})

test('an LED on 9 V with no resistor flickers, then pops and can be repaired', async ({ page }) => {
  await page.goto('/dev/workbench?demo=pop')
  const led = page.locator('[data-part-id="led"]')
  await expect(led).toHaveAttribute('data-state', 'popped', { timeout: 5000 })
  await led.click()
  await page.locator('[data-action="repair"]').click()
  await expect(led).not.toHaveAttribute('data-state', 'popped')
})
