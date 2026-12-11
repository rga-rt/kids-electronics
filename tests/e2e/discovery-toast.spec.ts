import { test, expect, type Page } from '@playwright/test'
import { dropFromTray, terminal, partId, onboard, centre, touchDrag, wireMid } from './helpers'

test.use({ hasTouch: true, locale: 'es-MX' })

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox()) as Box | null

// Where the battery and the two lamps go (fractions of the bench), clear of the open meter panel in the top-left corner.
const LAYOUT: Record<number, [number, number][]> = { 390: [[0.75, 0.45], [0.3, 0.62], [0.6, 0.78]], 1024: [[0.45, 0.6], [0.8, 0.4], [0.8, 0.75]] }

for (const [width, height] of [[390, 844], [1024, 600]] as const) {
  test(`${width}x${height}: the discovery toast sits clear of the meter, its probes, the tray and the selection buttons`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const cdp = await page.context().newCDPSession(page)
    await onboard(page)
    await page.locator('[data-action="sandbox"]').tap()
    await expect(page).toHaveURL(/\/taller\?c=/)
    await page.locator('[data-action="meter"]').tap()
    await expect(page.locator('[data-meter-panel]')).toBeVisible()

    // Two lamps side by side on one battery.
    await dropFromTray(page, cdp, 'battery', ...LAYOUT[width]![0]!)
    await dropFromTray(page, cdp, 'lamp', ...LAYOUT[width]![1]!)
    await dropFromTray(page, cdp, 'lamp', ...LAYOUT[width]![2]!)
    const bat = await partId(page, 'battery')
    const l1 = await partId(page, 'lamp', 0)
    const l2 = await partId(page, 'lamp', 1)
    for (const [a, b] of [[[bat, 'a'], [l1, 'a']], [[l1, 'b'], [bat, 'b']], [[bat, 'a'], [l2, 'a']], [[l2, 'b'], [bat, 'b']]] as const) {
      await touchDrag(cdp, await terminal(page, a[0], a[1]), await terminal(page, b[0], b[1]))
    }
    await expect(page.locator('[data-wire-id]')).toHaveCount(4)
    const toast = page.locator('[data-discovery-toast="parallel"]')
    await expect(toast).toBeVisible()
    await page.waitForTimeout(600) // the drop has landed

    // Everything measured in one go: the toast only stays 4 s.
    const snap = () => page.evaluate(() => {
      const r = (sel: string, all = false) => {
        const els = [...document.querySelectorAll(sel)]
        const boxes = els.map((e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height } })
        return all ? boxes : boxes[0] ?? null
      }
      return {
        card: r('[data-discovery-toast]') as Box | null,
        others: {
          meterButton: r('[data-action="meter"]'), meterPanel: r('[data-meter-panel]'),
          redProbe: r('[data-probe="red"]'), blackProbe: r('[data-probe="black"]'),
          tray: r('[data-tray-box]'), deleteWire: r('[data-action="delete-wire"]'),
        } as Record<string, Box | null>,
        selection: r('[data-sel-action] [data-face]', true) as Box[],
      }
    })
    const check = (state: Awaited<ReturnType<typeof snap>>, label: string) => {
      const { card, others, selection } = state
      console.log(`BOXES ${width} ${label}`, JSON.stringify(state))
      expect(card, `the toast is still up (${label})`).not.toBeNull()
      expect(card!.x).toBeGreaterThanOrEqual(0)
      expect(card!.x + card!.width).toBeLessThanOrEqual(width)
      for (const [name, b] of Object.entries(others)) {
        if (b) expect(overlap(card!, b), `the toast overlaps ${name} (${label})`).toBe(false)
      }
      selection.forEach((b, i) => expect(overlap(card!, b), `the toast overlaps selection button ${i} (${label})`).toBe(false))
    }

    // A wire selected: its delete button shares the dock.
    // One whose middle is not under the meter panel or a part.
    let onWire: { x: number; y: number } | null = null
    for (const id of await page.locator('[data-wire-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-wire-id')!))) {
      const at = await wireMid(page, id)
      if (await page.evaluate(([x, y, wid]) => document.elementFromPoint(x as number, y as number)?.closest('[data-wire-id]')?.getAttribute('data-wire-id') === wid, [at.x, at.y, id])) { onWire = at; break }
    }
    expect(onWire, 'a wire with a free middle').not.toBeNull()
    await page.touchscreen.tap(onWire!.x, onWire!.y)
    await expect(page.locator('[data-action="delete-wire"]')).toBeVisible()
    const withWire = await snap()
    expect(withWire.others.deleteWire).not.toBeNull()
    check(withWire, 'wire selected')

    // A part selected: its action buttons float beside it.
    const at = await centre(page, `[data-part-id="${l1}"]`)
    await page.touchscreen.tap(at.x, at.y)
    await expect(page.locator('[data-sel-action]').first()).toBeAttached()
    const withPart = await snap()
    expect(withPart.selection.length).toBeGreaterThan(0)
    check(withPart, 'part selected')

    // Only the card takes taps: the dock around it lets them through to the bench.
    expect(await page.locator('[data-dock]').evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none')
    expect(await page.locator('[data-discovery-toast="parallel"]').evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('auto')
  })
}
