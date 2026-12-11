import { test, expect, type Page } from '@playwright/test'

test.use({ hasTouch: true, locale: 'es-MX' })

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5
const inside = (inner: Box, outer: Box) => inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5
const box = async (page: Page, sel: string) => {
  const b = await page.locator(sel).first().boundingBox()
  if (!b) throw new Error(`no box for ${sel}`)
  return b as Box
}
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('main')].every((m) => m.scrollWidth <= m.clientWidth))
// The map renders before the profile has loaded: only once the greeting names the kid are the offer and the choice settled.
const loaded = (page: Page, name: string) => expect(page.locator('header h2')).toContainText(name)
const recommended = (page: Page) => page.locator('[data-recommended="true"]')

/** From the welcome form (on screen after `page.goto('/')` or "new player") to the map, as a kid of `age`. */
async function createProfile(page: Page, name: string, age: number) {
  await page.locator('#name').fill(name)
  await page.getByTestId('next').tap()
  await page.locator(`[data-age="${age}"]`).tap()
  await page.getByTestId('next').tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await page.getByTestId('go').tap()
  await page.waitForURL(/\/mapa$/)
}

test('an 11-year-old is offered the skip: yes moves the recommended node to World 2 and survives a reload, back returns to World 1', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 })
  await page.goto('/')
  await createProfile(page, 'Mar', 11)
  const offer = page.locator('[data-skip-offer]')
  await expect(offer).toBeVisible()
  await expect(page.locator('[data-action="back-to-world-1"]')).toHaveCount(0)
  await expect(recommended(page)).toHaveAttribute('data-node', 'w1-p1')

  await page.locator('[data-skip="yes"]').tap()
  await expect(offer).toHaveCount(0)
  await expect(recommended(page)).toHaveAttribute('data-node', 'w2-p1')
  await expect(page.locator('[data-action="back-to-world-1"]')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-node'))).toBe('w2-p1')

  await page.reload()
  await loaded(page, 'Mar')
  await expect(offer).toHaveCount(0)
  await expect(recommended(page)).toHaveAttribute('data-node', 'w2-p1')
  await expect(page.locator('[data-action="back-to-world-1"]')).toBeVisible()

  await page.locator('[data-action="back-to-world-1"]').tap()
  await expect(recommended(page)).toHaveAttribute('data-node', 'w1-p1')
  await expect(page.locator('[data-action="back-to-world-1"]')).toHaveCount(0)
  await expect(offer).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-node'))).toBe('w1-p1')

  // Loaded, an 11-year-old with no saved choice would be offered the skip again: its absence proves "start" was saved.
  await page.reload()
  await loaded(page, 'Mar')
  await expect(offer).toHaveCount(0)
  await expect(recommended(page)).toHaveAttribute('data-node', 'w1-p1')
  await expect(page.locator('[data-action="back-to-world-1"]')).toHaveCount(0)
})

test('"no" keeps the start in World 1 and the offer does not come back; a 9-year-old on the same tablet never sees it', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 })
  await page.goto('/')
  await createProfile(page, 'Mar', 11)
  await expect(page.locator('[data-skip-offer]')).toBeVisible()
  await page.locator('[data-skip="no"]').tap()
  await expect(page.locator('[data-skip-offer]')).toHaveCount(0)
  await expect(recommended(page)).toHaveAttribute('data-node', 'w1-p1')
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-node'))).toBe('w1-p1')
  await page.reload()
  await loaded(page, 'Mar')
  await expect(page.locator('[data-skip-offer]')).toHaveCount(0)

  await page.goto('/')
  await page.getByTestId('new-player').tap()
  await createProfile(page, 'Leo', 9)
  await loaded(page, 'Leo')
  await expect(page.locator('[data-skip-offer]')).toHaveCount(0)
  await expect(page.locator('[data-action="back-to-world-1"]')).toHaveCount(0)
  await expect(recommended(page)).toHaveAttribute('data-node', 'w1-p1')
})

for (const [width, height] of [[360, 740], [390, 844], [768, 1024], [900, 700], [1024, 600]] as const) {
  test(`${width}x${height}: the offer is whole, big enough and clear of the top bar; the back link clears World 1's header (Spanish and English)`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await createProfile(page, 'Mar', 11)
    await expect(page.locator('[data-skip-offer]')).toBeVisible()

    const main = await box(page, 'main')
    const measureBar = () => page.locator('header button, header a').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }))

    for (const lang of ['es', 'en'] as const) {
      if (lang === 'en') {
        await page.locator('[data-action="language"]').tap()
        await expect(page.locator('[data-skip-offer] h3')).toHaveText('Do you know this already?')
      } else {
        await expect(page.locator('[data-skip-offer] h3')).toHaveText('¿Ya sabes esto?')
      }
      // The first paint: scrolled to the top, the whole offer is in the visible box of the scrolling main.
      await expect.poll(() => page.evaluate(() => document.querySelector('main')!.scrollTop)).toBe(0)
      for (const sel of ['[data-skip-offer]', '[data-skip-offer] h3', '[data-skip-offer] p', '[data-skip="yes"]', '[data-skip="no"]']) {
        const b = await box(page, sel)
        expect(inside(b, main), `${lang} ${sel} ${JSON.stringify(b)} in main ${JSON.stringify(main)}`).toBe(true)
      }
      for (const sel of ['[data-skip="yes"]', '[data-skip="no"]']) expect((await box(page, sel)).height).toBeGreaterThanOrEqual(44)
      const offer = await box(page, '[data-skip-offer]')
      const bar = await measureBar() // measured again: the language changes the top bar's labels
      expect(bar.length).toBeGreaterThanOrEqual(3)
      test.info().annotations.push({ type: `offer ${lang}`, description: JSON.stringify({ offer, yes: await box(page, '[data-skip="yes"]'), no: await box(page, '[data-skip="no"]'), bar }) })
      const first = await box(page, '[data-node="w1-p1"]')
      expect(overlap(offer, first), `${lang} offer ${JSON.stringify(offer)} vs first node ${JSON.stringify(first)}`).toBe(false)
      for (const b of bar) expect(overlap(offer, b), `${lang} offer ${JSON.stringify(offer)} vs top bar ${JSON.stringify(b)}`).toBe(false)
      expect(await noSideScroll(page)).toBe(true)
    }

    // After "yes", in English (the last language set above) and then in Spanish.
    await page.locator('[data-skip="yes"]').tap()
    await expect(page.locator('[data-action="back-to-world-1"]')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-node'))).toBe('w2-p1')
    for (const lang of ['en', 'es'] as const) {
      if (lang === 'es') await page.locator('[data-action="language"]').tap()
      await expect(page.locator('[data-action="back-to-world-1"]')).toHaveText(lang === 'en' ? 'Back to World 1' : 'Volver al Mundo 1')
      // The map scrolls on its own: bring World 1's header to the top of the visible box, so the link and the header are on screen.
      await page.locator('main').evaluate((m) => { m.scrollTop = 0 })
      const back = await box(page, '[data-action="back-to-world-1"]')
      const header = await box(page, '[data-world-header]')
      const node = await box(page, '[data-node="w1-p1"]')
      const m = await box(page, 'main')
      expect(overlap(back, header), `${lang} back ${JSON.stringify(back)} vs header ${JSON.stringify(header)}`).toBe(false)
      expect(overlap(back, node), `${lang} back ${JSON.stringify(back)} vs first node ${JSON.stringify(node)}`).toBe(false)
      expect(inside(back, m), `${lang} back ${JSON.stringify(back)} on screen in main ${JSON.stringify(m)}`).toBe(true)
      test.info().annotations.push({ type: `back ${lang}`, description: JSON.stringify({ back, header, node }) })
      if (back.y + back.height <= node.y + 0.5) expect(node.y - (back.y + back.height), `${lang} gap between the back link and the first node`).toBeGreaterThanOrEqual(8) // stacked: clear of the node, not just touching
      expect(back.x + back.width).toBeLessThanOrEqual(width)
      expect(back.height).toBeGreaterThanOrEqual(48)
      expect(await noSideScroll(page)).toBe(true)
    }
  })
}
