import type { CDPSession, Page } from '@playwright/test'

export type Pt = { x: number; y: number }

export async function centre(page: Page, selector: string): Promise<Pt> {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error(`no box for ${selector}`)
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

// Real touch input via CDP: Chromium turns these into pointer events with pointerType 'touch'.
export async function touchDrag(cdp: CDPSession, from: Pt, to: Pt) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  for (let i = 1; i <= 10; i++) {
    const t = i / 10
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

/** A real finger drag along an arc around `c`: degrees clockwise from straight up. */
export async function touchArc(cdp: CDPSession, c: Pt, radius: number, from: number, to: number) {
  const at = (deg: number) => ({ x: c.x + radius * Math.sin((deg * Math.PI) / 180), y: c.y - radius * Math.cos((deg * Math.PI) / 180) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(from)] })
  for (let i = 1; i <= 16; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(from + ((to - from) * i) / 16)] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

/** A big tray (Taller libre) shows one group tab at a time: open the group that holds `selector`. */
export async function showInTray(page: Page, selector: string) {
  const item = page.locator(selector).first()
  if (await item.count()) return
  const groups = await page.locator('[data-tray-group]').evaluateAll((els) => els.map((e) => e.getAttribute('data-tray-group')!))
  for (const g of groups) {
    await page.locator(`[data-tray-group="${g}"]`).tap()
    if (await item.count()) return
  }
}

export async function dropFromTray(page: Page, cdp: CDPSession, kind: string, fx: number, fy: number) {
  const svg = (await page.locator('[data-workbench]').boundingBox())!
  await showInTray(page, `[data-tray-item="${kind}"]`)
  await touchDrag(cdp, await centre(page, `[data-tray-item="${kind}"]`), { x: svg.x + svg.width * fx, y: svg.y + svg.height * fy })
}

/** First launch to the map, by touch, as Sofi (10, Lumi). Needs `hasTouch` and a Spanish locale. */
export async function onboard(page: Page) {
  await page.goto('/')
  await completeOnboarding(page)
}

/** The same, from the welcome form that is already on screen. */
export async function completeOnboarding(page: Page) {
  await page.locator('#name').fill('Sofi')
  await page.getByTestId('next').tap()
  await page.locator('[data-age="10"]').tap()
  await page.getByTestId('next').tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await page.getByTestId('go').tap()
  await page.waitForURL(/\/mapa$/)
}

export const terminal = (page: Page, id: string, p: 'a' | 'b') => centre(page, `[data-terminal="${id}:${p}"]`)
export const partId = async (page: Page, kind: string, n = 0) =>
  (await page.locator(`[data-part-id][data-kind="${kind}"]`).nth(n).getAttribute('data-part-id'))!

/** Screen point at half the length of a wire (its transparent hit path), for tapping it. */
export const wireMid = (page: Page, id: string) =>
  page.evaluate((wid) => {
    const p = document.querySelector(`[data-wire-id="${wid}"] path[stroke="transparent"]`) as SVGPathElement
    const pt = p.getPointAtLength(p.getTotalLength() / 2)
    const q = new DOMPoint(pt.x, pt.y).matrixTransform(p.getScreenCTM()!)
    return { x: q.x, y: q.y }
  }, id)
