import { expect, type CDPSession, type Page } from '@playwright/test'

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

// World 3 helpers (shared by play-world-3 and the viewport checks).
export const term = (page: Page, id: string, pin: string) => centre(page, `[data-terminal="${id}:${pin}"]`)
export const reading = (page: Page) => page.locator('[data-meter-reading]')

/** A finger drag from one terminal to another, to draw a wire. */
export async function wire(page: Page, cdp: CDPSession, a: [string, string], b: [string, string]) {
  const before = await page.locator('[data-wire-id]').count()
  await touchDrag(cdp, await term(page, ...a), await term(page, ...b))
  await expect(page.locator('[data-wire-id]')).toHaveCount(before + 1)
}

/** Drop a tray item by its aria-label (parts of one kind with different values) at a fraction of the bench. */
export async function dropLabelled(page: Page, cdp: CDPSession, kind: string, label: string, fx: number, fy: number) {
  const svg = (await page.locator('[data-workbench]').boundingBox())!
  await touchDrag(cdp, await centre(page, `[data-tray-item="${kind}"][aria-label$="${label}"]`), { x: svg.x + svg.width * fx, y: svg.y + svg.height * fy })
}

/** A tap on an empty corner of the bench (one that nothing covers): nothing stays selected, so no card or buttons cover the parts. */
export async function deselect(page: Page) {
  const bench = (await page.locator('[data-workbench]').boundingBox())!
  const corners = [[12, bench.height - 12], [bench.width - 12, 12], [bench.width - 12, bench.height - 12], [12, 12]]
  for (const [dx, dy] of corners) {
    const x = bench.x + dx!
    const y = bench.y + dy!
    const bare = await page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.closest('[data-workbench]') !== null, [x, y])
    if (bare) { await page.touchscreen.tap(x, y); break }
  }
  await expect(page.locator('[data-component-card]')).toHaveCount(0)
}

/** Tap a wire (its hit path), as the multimeter wants for a current. */
export async function tapWire(page: Page, n: number) {
  await deselect(page)
  const id = (await page.locator('[data-wire-id]').nth(n).getAttribute('data-wire-id'))!
  const at = await wireMid(page, id)
  await page.touchscreen.tap(at.x, at.y)
}

/** Hold a finger on `selector` while `during` runs (a button only conducts while it is pressed), then let go. */
export async function holdWhile(page: Page, cdp: CDPSession, selector: string, during: () => Promise<void>) {
  const at = await centre(page, selector)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
  try { await during() } finally { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
}


/**
 * World 3, project 1 by touch from the map to the end of the challenge: the battery, both probes dragged onto it for
 * volts, a lamp loop and a tapped wire for mA, then the lamp deleted and a 1.5 V battery in a row for 4.5 V.
 * `near` is where the 3 V battery goes (fractions of the bench), `far` where the lamp and then the 1.5 V one go.
 * `midway` runs once the lamp loop is built and read, before the challenge. Leaves the banner up, the meter on
 * and both probes on the two free ends.
 */
export async function playP1(page: Page, cdp: CDPSession, at: { near: [number, number]; far: [number, number]; delete: 'button' | 'key'; midway?: (lamp: string) => Promise<void> }) {
  await onboard(page)
  await page.locator('[data-node="w3-p1"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w3-p1$/)
  const player = page.locator('[data-phase]')
  await page.locator('[data-action="start"]').tap()
  await expect(player).toHaveAttribute('data-phase', 'guided')

  await dropFromTray(page, cdp, 'battery', ...at.near)
  await expect(player).toHaveAttribute('data-step', '1')
  const bat = await partId(page, 'battery')

  // The meter button turns the probes on; both rest at the edge, and each is dragged onto a terminal.
  await page.locator('[data-action="meter"]').tap()
  await expect(page.locator('[data-meter-panel]')).toBeVisible()
  await touchDrag(cdp, await centre(page, '[data-probe="red"]'), await term(page, bat, 'a'))
  await touchDrag(cdp, await centre(page, '[data-probe="black"]'), await term(page, bat, 'b'))
  await expect(reading(page)).toContainText(/3[.,]\d* ?V/)
  await expect(player).toHaveAttribute('data-step', '2')

  // A lamp in a loop; tapping a wire reads the current in mA.
  await dropFromTray(page, cdp, 'lamp', ...at.far)
  const lamp = await partId(page, 'lamp')
  await wire(page, cdp, [bat, 'a'], [lamp, 'a'])
  await wire(page, cdp, [lamp, 'b'], [bat, 'b'])
  await expect(player).toHaveAttribute('data-step', '3')
  await tapWire(page, 0)
  await expect(reading(page)).toContainText(/mA/)
  await expect(player).toHaveAttribute('data-phase', 'challenge')

  await at.midway?.(lamp) // a look at the screen with the meter on and the lamp loop built

  // Challenge: the lamp goes, a 1.5 V battery joins the 3 V one in a row, and the probes read the two free ends.
  const where = await centre(page, `[data-part-id="${lamp}"]`)
  await page.touchscreen.tap(where.x, where.y)
  if (at.delete === 'button') {
    const del = await centre(page, '[data-action="delete"] circle')
    await page.touchscreen.tap(del.x, del.y)
  } else {
    // The card covers the selection buttons on a phone: the keyboard's Delete on the focused part does the same.
    await page.locator(`[data-part-id="${lamp}"]`).focus()
    await page.keyboard.press('Delete')
  }
  await expect(page.locator('[data-part-id][data-kind="lamp"]')).toHaveCount(0)
  await deselect(page)
  await dropLabelled(page, cdp, 'battery', '1.5 V', ...at.far)
  const bat2 = (await page.locator('[data-part-id][data-kind="battery"]').nth(1).getAttribute('data-part-id'))!
  await wire(page, cdp, [bat, 'b'], [bat2, 'a'])
  await touchDrag(cdp, await centre(page, '[data-probe="red"]'), await term(page, bat, 'a'))
  await touchDrag(cdp, await centre(page, '[data-probe="black"]'), await term(page, bat2, 'b'))
  await expect(reading(page)).toContainText(/4[.,]5 ?V/)
  await expect(player).toHaveAttribute('data-phase', 'done')
  return { bat, bat2 }
}
