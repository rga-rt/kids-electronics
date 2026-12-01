import { test, expect, type CDPSession, type Page } from '@playwright/test'

test.use({ viewport: { width: 1024, height: 600 }, hasTouch: true })

type Pt = { x: number; y: number }

async function centre(page: Page, selector: string): Promise<Pt> {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error(`no box for ${selector}`)
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

// Real touch input via CDP: Chromium turns these into pointer events with pointerType 'touch'.
async function touchDrag(cdp: CDPSession, from: Pt, to: Pt) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  for (let i = 1; i <= 10; i++) {
    const t = i / 10
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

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
