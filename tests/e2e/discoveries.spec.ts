import { test, expect, type Page } from '@playwright/test'
import { DISCOVERY_COUNT } from '../../content/discoveries'
import { dropFromTray, terminal, partId, onboard, completeOnboarding, touchDrag, wireMid } from './helpers'

test.use({ hasTouch: true, locale: 'es-MX' })

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5
const foundIds = (page: Page) => page.locator('[data-discovery][data-found="true"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-discovery')))

test('1024x600: two lamps in parallel in the Taller give the toast, the album shows it found, a reload keeps it, a second profile sees none', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 })
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await expect(page.locator('[data-action="discoveries"]')).toContainText('0 / 13')
  await page.locator('[data-action="sandbox"]').tap()
  await expect(page).toHaveURL(/\/taller\?c=/)

  await dropFromTray(page, cdp, 'battery', 0.2, 0.5)
  await dropFromTray(page, cdp, 'lamp', 0.6, 0.3)
  await dropFromTray(page, cdp, 'lamp', 0.6, 0.7)
  const bat = await partId(page, 'battery')
  const l1 = await partId(page, 'lamp', 0)
  const l2 = await partId(page, 'lamp', 1)
  for (const [a, b] of [[[bat, 'a'], [l1, 'a']], [[l1, 'b'], [bat, 'b']], [[bat, 'a'], [l2, 'a']], [[l2, 'b'], [bat, 'b']]] as const) {
    await touchDrag(cdp, await terminal(page, a[0], a[1]), await terminal(page, b[0], b[1]))
  }
  await expect(page.locator('[data-wire-id]')).toHaveCount(4)
  const toast = page.locator('[data-discovery-toast="parallel"]')
  await expect(toast).toBeVisible()
  await expect(toast).toContainText('Cada uno su camino')
  await expect(page.locator('[data-discovery-toast]')).toHaveCount(1) // only this find
  await toast.tap() // a tap puts it away
  await expect(page.locator('[data-discovery-toast]')).toHaveCount(0)

  await page.locator('[data-taller] [data-action="back"]').tap()
  await expect(page).toHaveURL(/\/mapa$/)
  await expect(page.locator('[data-action="discoveries"]')).toContainText('1 / 13')
  await page.locator('[data-action="discoveries"]').tap()
  await expect(page).toHaveURL(/\/descubrimientos/)
  await expect(page.locator('[data-discovery="parallel"]')).toHaveAttribute('data-found', 'true')
  await expect(page.locator('[data-discovery="parallel"]')).toContainText('Cada uno su camino')
  expect(await foundIds(page)).toEqual(['parallel'])

  // Saved for real: a reload brings it back.
  await page.reload()
  await expect(page.locator('[data-discovery="parallel"]')).toHaveAttribute('data-found', 'true')
  expect(await foundIds(page)).toEqual(['parallel'])

  // Another kid on the same tablet starts with nothing.
  await page.goto('/')
  await page.getByTestId('new-player').tap()
  await page.locator('#name').fill('Leo')
  await page.getByTestId('next').tap()
  await page.locator('[data-age="8"]').tap()
  await page.getByTestId('next').tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await page.getByTestId('go').tap()
  await page.waitForURL(/\/mapa$/)
  await expect(page.locator('[data-action="discoveries"]')).toContainText('0 / 13')
  await page.locator('[data-action="discoveries"]').tap()
  await expect(page.locator('[data-discovery]')).toHaveCount(DISCOVERY_COUNT)
  expect(await foundIds(page)).toEqual([])
})

// Where World 1 project 1 goes on the bench (fractions): battery, lamp, second lamp, then the LED of the free play and its battery end.
const W1: Record<number, { bat: [number, number]; lamp: [number, number]; lamp2: [number, number]; led: [number, number] }> = {
  1024: { bat: [0.25, 0.45], lamp: [0.7, 0.45], lamp2: [0.45, 0.85], led: [0.45, 0.15] },
  390: { bat: [0.3, 0.35], lamp: [0.7, 0.35], lamp2: [0.5, 0.6], led: [0.5, 0.15] },
}

for (const [width, height] of [[1024, 600], [390, 844]] as const) {
  test(`${width}x${height}: a finished project's circuit awards nothing; the first thing the kid then makes does, and the toast clears the banner and Chispa's bubble`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const cdp = await page.context().newCDPSession(page)
    const at = W1[width]!
    // Every toast node that ever shows up, whatever its life: the 4 s a toast stays must not hide a wrong award.
    await page.addInitScript(() => {
      const seen: string[] = []
      ;(window as unknown as { __toasts: string[] }).__toasts = seen
      const note = (n: Node) => {
        if (!(n instanceof Element)) return
        for (const e of [n, ...n.querySelectorAll('[data-discovery-toast]')]) {
          const id = e.getAttribute('data-discovery-toast')
          if (id) seen.push(id)
        }
      }
      new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(note))).observe(document, { childList: true, subtree: true })
    })
    const toasts = () => page.evaluate(() => (window as unknown as { __toasts: string[] }).__toasts)
    await onboard(page)
    await page.locator('[data-node="w1-p1"]').tap()
    await expect(page).toHaveURL(/\/proyecto\/w1-p1$/)
    const player = page.locator('[data-phase]')
    await page.locator('[data-action="start"]').tap()

    // Guided, then the challenge by two lamps in a row (the "series" find is in this very circuit).
    await dropFromTray(page, cdp, 'battery', ...at.bat)
    await dropFromTray(page, cdp, 'lamp', ...at.lamp)
    const bat = await partId(page, 'battery')
    const lamp = await partId(page, 'lamp')
    await touchDrag(cdp, await terminal(page, bat, 'a'), await terminal(page, lamp, 'a'))
    await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, bat, 'b'))
    await expect(player).toHaveAttribute('data-phase', 'challenge')
    await dropFromTray(page, cdp, 'lamp', ...at.lamp2)
    const lamp2 = await partId(page, 'lamp', 1)
    const back = await wireMid(page, (await page.locator('[data-wire-id]').nth(1).getAttribute('data-wire-id'))!)
    await page.touchscreen.tap(back.x, back.y)
    await page.locator('[data-action="delete-wire"]').tap()
    await expect(page.locator('[data-wire-id]')).toHaveCount(1)
    await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, lamp2, 'a'))
    await touchDrag(cdp, await terminal(page, lamp2, 'b'), await terminal(page, bat, 'b'))
    await expect(player).toHaveAttribute('data-phase', 'done')
    await expect(page.locator('[data-done]')).toBeVisible()

    // Nothing the finished circuit already holds is awarded: no toast node was ever added, from the first step to a settled bench.
    await page.waitForTimeout(1500)
    expect(await toasts(), 'toasts seen before the kid experiments').toEqual([])

    // A first experiment of the kid's own: an LED straight on the battery pops.
    await dropFromTray(page, cdp, 'led', ...at.led)
    const led = await partId(page, 'led')
    await touchDrag(cdp, await terminal(page, bat, 'a'), await terminal(page, led, 'a'))
    await touchDrag(cdp, await terminal(page, led, 'b'), await terminal(page, bat, 'b'))
    const toast = page.locator('[data-discovery-toast="pop"]')
    await expect(toast).toBeVisible({ timeout: 4000 })
    await expect(page.locator('[data-peek="oops"]')).toBeVisible()
    // The toast has landed: its box stops moving.
    let last = ''
    await expect.poll(async () => { const b = JSON.stringify(await toast.boundingBox()); const still = b === last; last = b; return still }).toBe(true)

    const boxes = await page.evaluate(() => {
      const r = (sel: string) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height } }
      return { toast: r('[data-discovery-toast]'), banner: r('[data-done]'), peek: r('[data-peek]'), bubble: r('[data-peek] > div'), tray: r('[data-tray-box]'), meter: r('[data-action="meter"]') }
    })
    expect(boxes.toast).not.toBeNull()
    expect(boxes.toast!.x).toBeGreaterThanOrEqual(0)
    expect(boxes.toast!.x + boxes.toast!.width).toBeLessThanOrEqual(width)
    for (const name of ['banner', 'tray', 'meter'] as const) {
      if (boxes[name]) expect(overlap(boxes.toast!, boxes[name]!), `the toast overlaps the ${name}`).toBe(false)
    }
    // Chispa's "¡Uy!" bubble comes with every pop. The toast is in front of it: with the bubble made hit-testable, the toast
    // answers at its centre and near its corners (the bubble does not take taps in the app: this reads the paint order).
    const bubbleOver = boxes.peek ? overlap(boxes.toast!, boxes.peek) : false
    const topmost = await page.evaluate(() => {
      const style = document.createElement('style')
      style.textContent = '[data-peek], [data-peek] * { pointer-events: auto !important }'
      document.head.append(style)
      const t = document.querySelector('[data-discovery-toast]')!.getBoundingClientRect()
      const pts = [[0.5, 0.5], [0.1, 0.2], [0.9, 0.2], [0.1, 0.8], [0.9, 0.8]]
      const hits = pts.map(([fx, fy]) => document.elementFromPoint(t.x + t.width * fx!, t.y + t.height * fy!)?.closest('[data-discovery-toast]') !== null)
      style.remove()
      return hits
    })
    expect(topmost.every(Boolean), `the toast is under the peek (bubble overlap ${bubbleOver})`).toBe(true)
    // Only a toast of this find, and series (held all along) never comes.
    await expect(page.locator('[data-discovery-toast]')).toHaveCount(1)
    await expect(toast).toHaveCount(0, { timeout: 6000 })
    await page.waitForTimeout(1000)
    expect(await toasts(), 'every toast seen in the whole run').toEqual(['pop'])

    await page.goto('/descubrimientos')
    // The album shows once the profile has loaded: wait for the find, then read every found card.
    await expect(page.locator('[data-discovery="pop"]')).toHaveAttribute('data-found', 'true')
    expect(await foundIds(page)).toEqual(['pop'])
  })
}
