import { test, expect, type Page } from '@playwright/test'
import { onboard } from './helpers'

test.use({ hasTouch: true, locale: 'es-MX' })

async function openMap(page: Page) {
  await onboard(page)
  await expect(page.locator('[data-node]')).toHaveCount(17)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
}

/** Pairs of things that cover each other: world headers and each node's pill, disc, stars and title. */
const collisions = (page: Page) =>
  page.evaluate(() => {
    const things = [
      ...[...document.querySelectorAll('[data-node]')].flatMap((n) => [...n.children].map((c) => ({ id: n.getAttribute('data-node')!, r: c.getBoundingClientRect() }))),
      ...[...document.querySelectorAll('[data-world-header]')].map((h) => ({ id: h.textContent!.trim(), r: h.getBoundingClientRect() })),
    ]
    return things.flatMap((a, i) =>
      things.slice(i + 1)
        .filter((b) => a.id !== b.id && a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1)
        .map((b) => `${a.id} / ${b.id}`))
  })
const overflow = (page: Page) => page.locator('main').evaluate((m) => ({ x: m.scrollWidth - m.clientWidth, y: m.scrollHeight - m.clientHeight }))

for (const [width, height] of [[1024, 600], [900, 600]] as const) {
  // Three worlds are taller than a landscape tablet: the map scrolls (sideways never), and every node scrolls fully into view.
  test(`${width}×${height}: three worlds scroll vertically without anything colliding, and every node and the Taller libre button are reachable`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openMap(page)
    const over = await overflow(page)
    expect(over.x).toBe(0)
    expect(over.y).toBeGreaterThan(0)
    expect(await collisions(page)).toEqual([])
    const taller = page.locator('[data-action="sandbox"]')
    const before = (await taller.boundingBox())!
    expect(before.height).toBeGreaterThanOrEqual(44)
    for (const node of await page.locator('[data-node]').all()) {
      await node.scrollIntoViewIfNeeded()
      await expect(node).toBeInViewport({ ratio: 1 })
      // The Taller libre button stays put and uncovered while the map scrolls under it.
      expect(await taller.boundingBox()).toEqual(before)
      const b = (await node.boundingBox())!
      expect(b.y + b.height <= before.y || b.y >= before.y + before.height || b.x + b.width <= before.x || b.x >= before.x + before.width).toBe(true)
    }
    const w3 = page.locator('[data-node="w3-p6"]')
    await w3.scrollIntoViewIfNeeded()
    await w3.tap()
    await expect(page).toHaveURL(/\/proyecto\/w3-p6$/)
  })
}

test('390×844: the tall map scrolls under a Taller libre button that stays put, reaches World 3, and comes back to the project just left', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openMap(page)
  expect((await overflow(page)).x).toBe(0)
  expect(await collisions(page)).toEqual([])

  const taller = page.locator('[data-action="sandbox"]')
  const before = (await taller.boundingBox())!
  expect(before.height).toBeGreaterThanOrEqual(44)
  await page.locator('[data-node="w2-p6"]').scrollIntoViewIfNeeded()
  await expect(page.locator('[data-node="w2-p6"]')).toBeInViewport()
  await expect(taller).toBeInViewport({ ratio: 1 })
  expect(await taller.boundingBox()).toEqual(before)

  await page.locator('[data-node="w3-p6"]').scrollIntoViewIfNeeded()
  await expect(page.locator('[data-node="w3-p6"]')).toBeInViewport({ ratio: 1 })
  expect(await taller.boundingBox()).toEqual(before)
  await page.locator('[data-node="w2-p5"]').scrollIntoViewIfNeeded()

  // Far down the map: open a World 2 project and come back to it, not to the top.
  await page.locator('[data-node="w2-p5"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w2-p5$/)
  await page.locator('[data-action="back"]').tap()
  await expect(page).toHaveURL(/\/mapa$/)
  await expect(page.locator('[data-node="w2-p5"]')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('[data-node="w1-p1"]')).not.toBeInViewport()
})
