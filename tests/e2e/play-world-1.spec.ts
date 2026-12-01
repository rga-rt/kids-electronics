import { test, expect, type CDPSession, type Page } from '@playwright/test'

test.use({ viewport: { width: 1024, height: 600 }, hasTouch: true, locale: 'es-MX' })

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

async function dropFromTray(page: Page, cdp: CDPSession, kind: string, fx: number, fy: number) {
  const svg = (await page.locator('[data-workbench]').boundingBox())!
  await touchDrag(cdp, await centre(page, `[data-tray-item="${kind}"]`), { x: svg.x + svg.width * fx, y: svg.y + svg.height * fy })
}

const terminal = (page: Page, id: string, p: 'a' | 'b') => centre(page, `[data-terminal="${id}:${p}"]`)
const partId = async (page: Page, kind: string, n = 0) =>
  (await page.locator(`[data-part-id][data-kind="${kind}"]`).nth(n).getAttribute('data-part-id'))!

test('onboard as Sofi, play w1-p1 to the end by touch, and see the stars on the map', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await page.goto('/')
  await expect(page).toHaveURL(/\/bienvenida$/)
  await page.locator('#name').fill('Sofi')
  await page.getByTestId('next').tap()
  await page.locator('[data-age="10"]').tap()
  await page.getByTestId('next').tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await page.getByTestId('go').tap()
  await expect(page).toHaveURL(/\/mapa$/)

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
  await expect(page.getByText('¡Lo lograste, Sofi!')).toBeVisible()
  await expect(player).toHaveAttribute('data-phase', 'challenge')

  // Challenge: two lamps in series. Delete the wire back to −, add a lamp, rewire.
  await dropFromTray(page, cdp, 'lamp', 0.45, 0.85)
  await expect(page.locator('[data-part-id][data-kind="lamp"]')).toHaveCount(2)
  const lamp2 = await partId(page, 'lamp', 1)
  const backId = (await page.locator('[data-wire-id]').nth(1).getAttribute('data-wire-id'))!
  // Tap the middle of the wire back to − (its point at half length, in screen pixels).
  const mid = await page.evaluate((id) => {
    const p = document.querySelector(`[data-wire-id="${id}"] path[stroke="transparent"]`) as SVGPathElement
    const pt = p.getPointAtLength(p.getTotalLength() / 2)
    const q = new DOMPoint(pt.x, pt.y).matrixTransform(p.getScreenCTM()!)
    return { x: q.x, y: q.y }
  }, backId)
  await page.touchscreen.tap(mid.x, mid.y)
  await page.locator('[data-action="delete-wire"]').tap()
  await expect(page.locator('[data-wire-id]')).toHaveCount(1)
  await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, lamp2, 'a'))
  await touchDrag(cdp, await terminal(page, lamp2, 'b'), await terminal(page, bat, 'b'))
  await expect(player).toHaveAttribute('data-phase', 'done')

  // Tap skips the celebration; then back to the map.
  await page.touchscreen.tap(20, 300)
  await page.locator('[data-action="map"]').tap()
  await expect(page).toHaveURL(/\/mapa$/)
  const stars = Number(await page.locator('[data-node="w1-p1"]').getAttribute('data-stars'))
  expect(stars).toBeGreaterThanOrEqual(2)
  await expect(page.locator('[data-node="w1-p1"] [data-star-filled="true"]')).toHaveCount(stars)
  await expect(page.locator('[data-node="w1-p2"]')).toHaveAttribute('data-recommended', 'true')
})
