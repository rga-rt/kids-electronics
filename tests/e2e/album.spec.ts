import { test, expect, type Page } from '@playwright/test'
import { onboard } from './helpers'

test.use({ hasTouch: true, locale: 'es-MX' })

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox()) as Box
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('main')].every((m) => m.scrollWidth <= m.clientWidth))

for (const [width, height] of [[390, 844], [1024, 600]] as const) {
  test(`${width}x${height}: the map actions and the album title fit without overlap`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await onboard(page)
    await expect(page).toHaveURL(/\/mapa/)
    const sandbox = await box(page, '[data-action="sandbox"]')
    const album = await box(page, '[data-action="discoveries"]')
    const hello = await box(page, 'header h2')
    console.log(width, 'map', JSON.stringify({ hello, sandbox, album }))
    expect(overlap(sandbox, album)).toBe(false)
    expect(overlap(hello, sandbox)).toBe(false)
    expect(overlap(hello, album)).toBe(false)
    for (const b of [sandbox, album]) { expect(b.height).toBeGreaterThanOrEqual(44); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width) }
    if (width === 390) expect(Math.abs(sandbox.y - album.y)).toBeLessThan(2) // one row of two
    expect(await noSideScroll(page)).toBe(true)

    await page.locator('[data-action="discoveries"]').tap()
    await expect(page).toHaveURL(/\/descubrimientos/)
    const title = page.locator('main h2').first()
    await expect(title).toHaveText('Mis descubrimientos')
    const t = await box(page, 'main h2')
    const parts = { back: await box(page, '[data-action="back"]'), mute: await box(page, '[data-action="mute"]'), avatar: await box(page, '[data-topbar-avatar]') }
    console.log(width, 'album', JSON.stringify({ title: t, ...parts }))
    // Fully visible: not clipped, and the words are not cut off.
    expect(await title.evaluate((e) => e.scrollWidth <= e.clientWidth && getComputedStyle(e).textOverflow !== 'ellipsis')).toBe(true)
    expect(t.x + t.width).toBeLessThanOrEqual(width)
    for (const b of Object.values(parts)) expect(overlap(t, b)).toBe(false)
    expect(t.y).toBeGreaterThanOrEqual((await box(page, 'header')).y + (await box(page, 'header')).height - 0.5) // below the top bar
    expect(await noSideScroll(page)).toBe(true)
    const cards = await page.locator('[data-discovery]').count()
    expect(cards).toBe(12)
    const c0 = await box(page, '[data-discovery="pop"]'), c1 = await box(page, '[data-discovery="reversed"]')
    if (width === 390) expect(c1.y).toBeGreaterThan(c0.y) // one column
    else expect(Math.abs(c1.y - c0.y)).toBeLessThan(2) // a grid
  })
}
