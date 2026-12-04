import { test, expect, type Page } from '@playwright/test'

test.use({ hasTouch: true, locale: 'es-MX' })

async function onboard(page: Page) {
  await page.goto('/')
  await page.locator('#name').fill('Sofi')
  await page.getByTestId('next').tap()
  await page.locator('[data-age="10"]').tap()
  await page.getByTestId('next').tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await page.getByTestId('go').tap()
  await expect(page.locator('[data-node]')).toHaveCount(11)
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
  test(`${width}×${height}: both worlds fit on one screen without anything colliding`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await onboard(page)
    expect(await overflow(page)).toEqual({ x: 0, y: 0 })
    expect(await collisions(page)).toEqual([])
    for (const node of await page.locator('[data-node]').all()) await expect(node).toBeInViewport({ ratio: 1 })
    expect((await page.locator('[data-action="sandbox"]').boundingBox())!.height).toBeGreaterThanOrEqual(44)
  })
}

test('390×844: the tall map scrolls under a Taller libre button that stays put, and comes back to the project just left', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await onboard(page)
  expect((await overflow(page)).x).toBe(0)
  expect(await collisions(page)).toEqual([])

  const taller = page.locator('[data-action="sandbox"]')
  const before = (await taller.boundingBox())!
  expect(before.height).toBeGreaterThanOrEqual(44)
  await page.locator('[data-node="w2-p6"]').scrollIntoViewIfNeeded()
  await expect(page.locator('[data-node="w2-p6"]')).toBeInViewport()
  await expect(taller).toBeInViewport({ ratio: 1 })
  expect(await taller.boundingBox()).toEqual(before)

  // Far down the map: open a World 2 project and come back to it, not to the top.
  await page.locator('[data-node="w2-p5"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w2-p5$/)
  await page.locator('[data-action="back"]').tap()
  await expect(page).toHaveURL(/\/mapa$/)
  await expect(page.locator('[data-node="w2-p5"]')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('[data-node="w1-p1"]')).not.toBeInViewport()
})
