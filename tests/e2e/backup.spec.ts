import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { ALL_PROJECTS } from '../../content/worlds'
import { DISCOVERY_IDS } from '../../content/discoveries'

test.use({ hasTouch: true, locale: 'es-MX' })

type Box = { x: number; y: number; width: number; height: number }
type Seed = { projects?: Record<string, 0 | 1 | 2 | 3>; badges?: string[] }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5
const inside = (inner: Box, outer: Box) => inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5

// The profile loads after the first paint: only once the greeting names the kid is the map settled.
const loaded = (page: Page, name: string) => expect(page.locator('header h2')).toContainText(name)
const stars = (page: Page, node: string) => page.locator(`[data-node="${node}"]`).getAttribute('data-stars')

/** From the welcome form (on screen after `page.goto('/')` or "new player") to the map, as a kid of `age`. */
async function createProfile(page: Page, name: string, age: number) {
  await page.locator('#name').fill(name)
  await page.getByTestId('next').tap()
  await page.locator(`[data-age="${age}"]`).tap()
  await page.getByTestId('next').tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await page.getByTestId('go').tap()
  await page.waitForURL(/\/mapa$/)
  await loaded(page, name)
}

/**
 * Progress for the profile called `name`, written straight into the app's own IndexedDB ("chispa", store "progress"):
 * finishing projects by hand would only be slow, the backup code does not care how the stars came. Then opens the map afresh, so the app reads it.
 */
async function seed(page: Page, name: string, s: Seed) {
  await page.evaluate(async ({ name, s }) => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('chispa'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
    const tx = db.transaction(['profiles', 'progress'], 'readwrite')
    const profiles = await new Promise<{ id: string; name: string }[]>((res) => { const r = tx.objectStore('profiles').getAll(); r.onsuccess = () => res(r.result) })
    const id = profiles.find((p) => p.name === name)!.id
    const projects: Record<string, unknown> = {}
    for (const [k, n] of Object.entries(s.projects ?? {})) projects[k] = { stars: n, hintsUsed: 0, completedAt: 1700000000000 }
    const badges: Record<string, number> = {}
    for (const b of s.badges ?? []) badges[b] = 1700000000000
    tx.objectStore('progress').put({ profileId: id, projects, ...(s.badges?.length ? { badges } : {}) })
    await new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error) })
    db.close()
  }, { name, s })
  await page.goto('/mapa')
  await loaded(page, name)
}

/** The code as it is printed on /respaldo (the text block, not the QR). */
async function readCode(page: Page): Promise<string> {
  await page.goto('/respaldo')
  await expect(page.locator('[data-backup-name]')).toBeVisible()
  const code = (await page.locator('[data-backup-code]').innerText()).trim()
  expect(code).toMatch(/^CHISPA1-/)
  return code
}

const fresh = async (browser: Browser, baseURL: string, opts: { viewport?: { width: number; height: number } } = {}): Promise<{ ctx: BrowserContext; page: Page }> => {
  const ctx = await browser.newContext({ baseURL, hasTouch: true, locale: 'es-MX', viewport: opts.viewport ?? { width: 1024, height: 600 } })
  return { ctx, page: await ctx.newPage() }
}

/** A kid called Sofi, 9, with two projects and one discovery, and her code. */
async function sofiWithCode(page: Page) {
  await page.goto('/')
  await createProfile(page, 'Sofi', 9)
  await seed(page, 'Sofi', { projects: { 'w1-p1': 3, 'w1-p2': 2 }, badges: ['parallel'] })
  return readCode(page)
}

const mapShows = async (page: Page) => {
  await loaded(page, 'Sofi')
  expect(await stars(page, 'w1-p1')).toBe('3')
  expect(await stars(page, 'w1-p2')).toBe('2')
  await expect(page.locator('[data-action="discoveries"]')).toContainText('1 / 14')
}

test('the code from /respaldo, pasted on /restaurar in a fresh browser, brings back the name, age, stars and badge, and that kid is the one in play', async ({ page, browser, baseURL }) => {
  const code = await sofiWithCode(page)
  await expect(page.locator('[data-backup-copied]')).toHaveText('')
  const b = await fresh(browser, baseURL!)
  try {
    await b.page.goto('/')
    await expect(b.page.locator('#name')).toBeVisible() // nothing here yet
    await b.page.goto('/restaurar')
    await expect(b.page.locator('[data-restore="field"]')).toBeVisible()
    await expect(b.page.locator('[data-restore="go"]')).toBeDisabled()
    await b.page.locator('[data-restore="field"]').fill(code)
    await expect(b.page.locator('[data-restore="name"]')).toHaveText('Sofi')
    await expect(b.page.locator('[data-restore="summary"]')).toHaveText('9 años · 2 proyectos · 1 descubrimiento')
    await expect(b.page.locator('[data-restore="mode"]')).toContainText('jugador nuevo')
    await b.page.locator('[data-restore="go"]').tap()
    await expect(b.page.locator('[data-restore="done"]')).toContainText('Sofi')
    await b.page.waitForURL(/\/mapa$/)
    await mapShows(b.page)
    // Saved for real, and the album has the badge.
    await b.page.reload()
    await mapShows(b.page)
    await b.page.locator('[data-action="discoveries"]').tap()
    await expect(b.page.locator('[data-discovery="parallel"]')).toHaveAttribute('data-found', 'true')
    // The same code in the same browser again changes nothing.
    await b.page.goto('/restaurar')
    await b.page.locator('[data-restore="field"]').fill(code)
    await expect(b.page.locator('[data-restore="mode"]')).toContainText('ya está en este dispositivo')
  } finally { await b.ctx.close() }
})

test('opening the QR link (.../restaurar#CODE) on another device previews at once and imports', async ({ page, browser, baseURL }) => {
  const code = await sofiWithCode(page)
  const b = await fresh(browser, baseURL!)
  try {
    await b.page.goto(`/restaurar#${code}`)
    await expect(b.page.locator('[data-restore="field"]')).toHaveValue(code)
    await expect(b.page.locator('[data-restore="name"]')).toHaveText('Sofi')
    await expect(b.page.locator('[data-restore="summary"]')).toContainText('9 años')
    await b.page.locator('[data-restore="go"]').tap()
    await b.page.waitForURL(/\/mapa$/)
    await mapShows(b.page)
    expect(b.page.url()).not.toContain('CHISPA1')
  } finally { await b.ctx.close() }
})

test('a code with one character changed shows the checksum message and imports nothing', async ({ page, browser, baseURL }) => {
  const code = await sofiWithCode(page)
  // One symbol in the middle, swapped for a different one of the code's own alphabet.
  const i = Math.floor(code.length / 2)
  const swap = code[i] === 'A' ? 'B' : 'A'
  const bad = code.slice(0, i) + (code[i] === '-' ? 'A' : swap) + code.slice(i + 1)
  expect(bad).not.toBe(code)
  const b = await fresh(browser, baseURL!)
  try {
    await b.page.goto('/restaurar')
    await b.page.locator('[data-restore="field"]').fill(bad)
    await expect(b.page.locator('[data-restore="error"]')).toContainText('error de escritura')
    await expect(b.page.locator('[data-restore="preview"]')).toHaveCount(0)
    await expect(b.page.locator('[data-restore="go"]')).toBeDisabled()
    await b.page.locator('[data-restore="go"]').click({ force: true })
    await expect(b.page.locator('[data-restore="done"]')).toHaveCount(0)
    // Nothing was imported: still no profile.
    await b.page.goto('/')
    await expect(b.page.locator('#name')).toBeVisible()
    await b.page.goto('/restaurar#' + bad)
    await expect(b.page.locator('[data-restore="error"]')).toContainText('error de escritura')
  } finally { await b.ctx.close() }
})

test('restoring into a browser that already has that kid with MORE stars keeps them; a second profile there stays untouched', async ({ page }) => {
  const old = await sofiWithCode(page) // w1-p1 3, w1-p2 2, badge parallel
  // Sofi moves on: her own copy now has more (the old code is the "behind" one).
  await seed(page, 'Sofi', { projects: { 'w1-p1': 3, 'w1-p2': 3, 'w1-p3': 2 }, badges: ['parallel', 'series'] })
  // A second kid on the same tablet.
  await page.goto('/')
  await page.getByTestId('new-player').tap()
  await createProfile(page, 'Leo', 8)
  await seed(page, 'Leo', { projects: { 'w1-p1': 1 } })

  await page.goto('/restaurar')
  await page.locator('[data-restore="field"]').fill(old)
  await expect(page.locator('[data-restore="mode"]')).toContainText('ya está en este dispositivo')
  await page.locator('[data-restore="go"]').tap()
  await page.waitForURL(/\/mapa$/)
  // The restored kid is the one in play, and nothing she had was lowered.
  await loaded(page, 'Sofi')
  expect(await stars(page, 'w1-p1')).toBe('3')
  expect(await stars(page, 'w1-p2')).toBe('3')
  expect(await stars(page, 'w1-p3')).toBe('2')
  await expect(page.locator('[data-action="discoveries"]')).toContainText('2 / 14')
  await page.reload()
  await loaded(page, 'Sofi')
  expect(await stars(page, 'w1-p2')).toBe('3')

  // Leo is exactly as he was.
  await page.goto('/')
  await page.getByRole('button', { name: /Leo/ }).first().tap()
  await page.waitForURL(/\/mapa$/)
  await loaded(page, 'Leo')
  expect(await stars(page, 'w1-p1')).toBe('1')
  expect(await stars(page, 'w1-p2')).toBe('0')
  await expect(page.locator('[data-action="discoveries"]')).toContainText('0 / 14')
})

test('the picker and the welcome screen both lead to the restore screen', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('have-code').tap()
  await expect(page).toHaveURL(/\/restaurar$/)
  await page.goto('/')
  await createProfile(page, 'Sofi', 9)
  await page.goto('/')
  await page.getByTestId('have-code').tap()
  await expect(page).toHaveURL(/\/restaurar$/)
})

// ---- layout, measured with real bounding boxes ----

const FULL: Seed = { projects: Object.fromEntries(ALL_PROJECTS.map((p) => [p.id, 3 as const])), badges: [...DISCOVERY_IDS] }

async function layout(page: Page, route: string, tag: string) {
  const main = page.locator('main').first()
  await expect(main).toBeVisible()
  const vp = page.viewportSize()!
  const m = await page.evaluate(() => {
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
    const rect = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }
    const label = (e: Element) => (e.getAttribute('data-backup') ?? e.getAttribute('data-restore') ?? e.getAttribute('data-action') ?? e.getAttribute('aria-label') ?? e.textContent ?? e.tagName).trim().slice(0, 30)
    return {
      sideScroll: document.documentElement.scrollWidth > window.innerWidth || [...document.querySelectorAll('main')].some((x) => x.scrollWidth > x.clientWidth),
      taps: [...document.querySelectorAll('button, a[href]')].filter(vis).map((e) => ({ label: label(e), ...rect(e) })),
      blocks: [...document.querySelectorAll('[data-backup-code], [data-qr], [data-restore="field"], [data-restore="preview"]')].filter(vis).map((e) => ({
        label: label(e) || e.tagName, ...rect(e),
        // The restore field alone may scroll downwards, and only once it has grown to its cap of 40% of the screen.
        clipped: e.scrollWidth > e.clientWidth + 1 || (e.scrollHeight > e.clientHeight + 1 && !(e.getAttribute('data-restore') === 'field' && e.getBoundingClientRect().height >= window.innerHeight * 0.4 - 1)),
        viewBox: e.getAttribute('viewBox'),
      })),
      main: rect(document.querySelector('main')!),
    }
  })
  expect(m.sideScroll, `${tag} horizontal scroll`).toBe(false)
  for (const t of m.taps) expect(t.height, `${tag} ${t.label} is ${t.height}px high`).toBeGreaterThanOrEqual(44)
  for (const t of m.taps) expect(t.x >= -0.5 && t.x + t.width <= vp.width + 0.5, `${tag} ${t.label} within the width ${JSON.stringify(t)}`).toBe(true)
  const all = [...m.taps.map((t) => ({ ...t, kind: 'tap' })), ...m.blocks.map((b) => ({ ...b, kind: 'block' }))]
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) expect(overlap(all[i]!, all[j]!), `${tag} ${all[i]!.label} overlaps ${all[j]!.label}: ${JSON.stringify([all[i], all[j]])}`).toBe(false)
  }
  for (const b of m.blocks) {
    expect(b.clipped, `${tag} ${b.label} is clipped by its own box`).toBe(false)
    expect(b.x >= m.main.x - 0.5 && b.x + b.width <= m.main.x + m.main.width + 0.5, `${tag} ${b.label} sits across the sides of main ${JSON.stringify([b, m.main])}`).toBe(true)
  }
  // Fully on screen once scrolled to: the whole block inside the visible part of main, and inside the window.
  for (const sel of route === '/respaldo' ? ['[data-backup-code]', '[data-qr]', '[data-backup="copy"]'] : ['[data-restore="field"]', '[data-restore="preview"]', '[data-restore="go"]']) {
    const el = page.locator(sel).first()
    // The nearest edge, as a kid scrolling to it would: a block that only just pokes out of the window comes fully in.
    await el.evaluate((e) => e.scrollIntoView({ block: 'nearest' }))
    const b = (await el.boundingBox())!
    const mb = (await main.boundingBox())!
    expect(inside(b, mb), `${tag} ${sel} ${JSON.stringify(b)} fully inside main ${JSON.stringify(mb)} once scrolled to`).toBe(true)
    expect(inside(b, { x: 0, y: 0, width: vp.width, height: vp.height }), `${tag} ${sel} inside the window`).toBe(true)
  }
  if (route === '/respaldo') {
    const qr = m.blocks.find((b) => b.label === 'data-qr' || b.viewBox)!
    expect(qr, `${tag} has a QR`).toBeTruthy()
    expect(Math.abs(qr.width - qr.height), `${tag} QR is square`).toBeLessThan(1)
    const modules = Number(qr.viewBox!.split(' ')[2])
    expect(qr.width / modules, `${tag} QR ${qr.width}px for ${modules} modules`).toBeGreaterThanOrEqual(3)
    test.info().annotations.push({ type: `qr ${tag}`, description: `${qr.width.toFixed(0)}px / ${modules} modules = ${(qr.width / modules).toFixed(2)} px per module` })
    const code = m.blocks.find((b) => b.label === 'data-backup-code' || b.label === 'Código de progreso' || b.label === 'Progress code')!
    expect(code.height, `${tag} the long code wraps over several lines`).toBeGreaterThan(60)
  }
}

for (const lang of ['es', 'en'] as const) {
  test(`phone and tablet layout of /respaldo and /restaurar with a full profile, in ${lang}`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('chispa-locale', l), lang)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await createProfile(page, 'Maximiliano', 9)
    await seed(page, 'Maximiliano', FULL)
    const code = await readCode(page)
    expect(code.length).toBeGreaterThan(200)
    for (const [width, height] of [[390, 844], [1024, 600], [360, 740]] as const) {
      await page.setViewportSize({ width, height })
      await page.goto('/respaldo')
      await expect(page.locator('[data-backup-name]')).toBeVisible()
      await layout(page, '/respaldo', `${lang} ${width}x${height} /respaldo`)
      await page.goto('/restaurar')
      await page.locator('[data-restore="field"]').fill(code)
      await expect(page.locator('[data-restore="preview"]')).toBeVisible()
      await layout(page, '/restaurar', `${lang} ${width}x${height} /restaurar`)
      // And the empty state, the first thing a kid sees.
      await page.locator('[data-restore="field"]').fill('')
      await expect(page.locator('[data-restore="preview"]')).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    }
  })
}

test('a very long paste on a phone: the field stops at 40% of the screen and scrolls inside', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/restaurar')
  const field = page.locator('[data-restore="field"]')
  await field.fill('CHISPA1-' + 'ABCD-'.repeat(120).slice(0, 592))
  await expect.poll(() => field.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true)
  const { height } = (await field.boundingBox())!
  expect(height, 'it did grow').toBeGreaterThan(200)
  expect(height).toBeLessThanOrEqual(0.4 * 740 + 0.5)
})

// ---- the iPhone/iPad reminder ----

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'

test.describe('iPhone browser', () => {
  test.use({ userAgent: IPHONE, viewport: { width: 390, height: 844 } })

  test('after a finished project the banner sits below the skip offer; "Ahora no" hides it for the session; the link opens /respaldo and the banner is gone for good', async ({ page }) => {
    await page.goto('/')
    await createProfile(page, 'Mar', 11)
    await expect(page.locator('[data-backup-reminder]')).toHaveCount(0) // nothing finished yet
    // A finished World 2 project: the skip offer (no World 1 stars) and the reminder both qualify.
    await seed(page, 'Mar', { projects: { 'w2-p1': 3 } })
    const offer = page.locator('[data-skip-offer]')
    const banner = page.locator('[data-backup-reminder]')
    await expect(offer).toBeVisible()
    await expect(banner).toBeVisible()
    const o = (await offer.boundingBox())!
    const b = (await banner.boundingBox())!
    expect(b.y, `banner ${JSON.stringify(b)} below the offer ${JSON.stringify(o)}`).toBeGreaterThanOrEqual(o.y + o.height - 0.5)
    expect(overlap(o, b)).toBe(false)
    for (const sel of ['[data-reminder="save"]', '[data-reminder="later"]']) expect((await page.locator(sel).boundingBox())!.height).toBeGreaterThanOrEqual(44)

    await page.locator('[data-reminder="later"]').tap()
    await expect(banner).toHaveCount(0)
    await expect(offer).toBeVisible() // only the banner went

    // The dismissal lives in memory: a new visit asks again.
    await page.reload()
    await loaded(page, 'Mar')
    await expect(banner).toBeVisible()
    await page.locator('[data-reminder="save"]').tap()
    await expect(page).toHaveURL(/\/respaldo$/)
    await expect(page.locator('[data-backup-code]')).toContainText('CHISPA1-')
    await page.locator('[data-action="back"]').tap()
    await expect(page).toHaveURL(/\/mapa$/)
    await loaded(page, 'Mar')
    await expect(banner).toHaveCount(0)
    await page.reload()
    await loaded(page, 'Mar')
    await expect(banner).toHaveCount(0) // saved: it does not come back
  })
})

test('a desktop browser never shows the reminder, even with a finished project and no saved code', async ({ page }) => {
  await page.goto('/')
  await createProfile(page, 'Mar', 9)
  await seed(page, 'Mar', { projects: { 'w1-p1': 3 } })
  await expect(page.locator('[data-action="backup"]')).toBeVisible()
  await expect(page.locator('[data-backup-reminder]')).toHaveCount(0)
})

test('the "Guardar mi progreso" button on the map opens /respaldo', async ({ page }) => {
  await page.goto('/')
  await createProfile(page, 'Mar', 9)
  await page.locator('[data-action="backup"]').tap()
  await expect(page).toHaveURL(/\/respaldo$/)
})
