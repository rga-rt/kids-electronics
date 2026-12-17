import { test, expect, type Page } from '@playwright/test'
import { DISCOVERY_COUNT } from '../../content/discoveries'
import { completeOnboarding, dropFromTray, partId, terminal, touchDrag } from './helpers'

test.use({ viewport: { width: 1024, height: 600 }, hasTouch: true, locale: 'es-MX' })

const PROJECT_ROUTES = [...[1, 2, 3, 4, 5].map((n) => `/proyecto/w1-p${n}`), ...[1, 2, 3, 4, 5, 6].map((n) => `/proyecto/w2-p${n}`), ...[1, 2, 3, 4, 5, 6].map((n) => `/proyecto/w3-p${n}`)]

// Real signal: the SW controls the page and its precache holds every entry listed in sw.js.
async function waitForPrecache(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready)
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await expect.poll(() => page.evaluate(async () => {
    const manifest = [...(await (await fetch('/sw.js', { cache: 'no-store' })).text()).matchAll(/url:[`"']([^`"']+)[`"']/g)].length
    const names = (await caches.keys()).filter(n => n.includes('precache'))
    let cached = 0
    for (const n of names) cached += (await (await caches.open(n)).keys()).length
    return manifest > 0 && cached >= manifest
  }), { timeout: 30_000 }).toBe(true)
}

test('after one online load the PWA works fully offline: onboarding, build, lamp lights, no failed requests, no third parties', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const hosts = new Set<string>()
  const failed: string[] = []
  page.on('request', r => { if (/^https?:/.test(r.url())) hosts.add(new URL(r.url()).origin) })

  await page.goto('/')
  await waitForPrecache(page)

  await context.setOffline(true)
  page.on('requestfailed', r => failed.push(`FAILED ${r.url()} ${r.failure()?.errorText}`))
  page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`) })

  const reloaded = await page.reload()
  expect(reloaded?.fromServiceWorker()).toBe(true)
  await expect(page).toHaveURL(/\/bienvenida$/)
  await completeOnboarding(page)
  await expect(page).toHaveURL(/\/mapa$/)
  await page.locator('[data-node="w1-p1"]').tap()
  await expect(page).toHaveURL(/\/proyecto\/w1-p1$/)
  await page.locator('[data-action="start"]').tap()

  const cdp = await page.context().newCDPSession(page)
  await dropFromTray(page, cdp, 'battery', 0.25, 0.45)
  await dropFromTray(page, cdp, 'lamp', 0.7, 0.45)
  const bat = await partId(page, 'battery')
  const lamp = await partId(page, 'lamp')
  await touchDrag(cdp, await terminal(page, bat, 'a'), await terminal(page, lamp, 'a'))
  await touchDrag(cdp, await terminal(page, lamp, 'b'), await terminal(page, bat, 'b'))
  await expect.poll(async () => Number(await page.locator(`[data-part-id="${lamp}"]`).getAttribute('data-lit'))).toBeGreaterThan(0.5)

  // With a profile, the Taller libre and a World 2 project render their own content, not just the shell.
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.goto('/taller')
  await expect(page.locator('[data-taller]')).toContainText('Mi circuito 1')
  await expect(page.locator('[data-tray-group]')).toHaveCount(4) // 22 items: grouped tabs
  await dropFromTray(page, cdp, 'battery', 0.3, 0.5)
  await expect(page.locator('[data-part-id]')).toHaveCount(1)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.goto('/proyecto/w2-p1')
  await expect(page.locator('[data-phase="intro"]')).toContainText('La perilla mágica')
  // The album: a deep link, served from the precache, with the thirteen cards and the kid's name in the top bar.
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const album = await page.goto('/descubrimientos')
  expect(album?.fromServiceWorker()).toBe(true)
  await expect(page.locator('main h2').first()).toHaveText('Mis descubrimientos')
  await expect(page.locator('[data-discovery]')).toHaveCount(DISCOVERY_COUNT)
  await expect(page.locator('[data-discovery][data-found="true"]')).toHaveCount(0)

  expect(failed).toEqual([])
  expect([...hosts]).toEqual([origin])
})

test('every route, all three worlds and the Taller libre included, loads offline from the service worker, with its own content and no failed requests', async ({ page, context }) => {
  await page.goto('/')
  await waitForPrecache(page)
  await context.setOffline(true)
  const failed: string[] = []
  page.on('requestfailed', r => failed.push(`FAILED ${r.url()}`))
  page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`) })
  // No profile yet, so /mapa, /taller and /proyecto/* redirect to onboarding; the welcome form proves the shell + routing ran offline.
  for (const path of ['/', '/bienvenida', '/mapa', '/taller', '/descubrimientos', ...PROJECT_ROUTES]) {
    const res = await page.goto(path)
    expect(res?.status(), path).toBeLessThan(400)
    expect(res?.fromServiceWorker(), path).toBe(true)
    await expect(page.locator('#name'), path).toBeVisible()
    // Let the page finish loading its fonts before navigating away, or the browser aborts them mid-flight.
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
  }
  expect(failed).toEqual([])
})

test('the backup screens load offline from the service worker with their own content, and a restore link keeps its #code and previews', async ({ page, context }) => {
  await page.goto('/')
  await waitForPrecache(page)
  await context.setOffline(true)
  const failed: string[] = []
  page.on('requestfailed', r => failed.push(`FAILED ${r.url()}`))
  page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`) })

  // No profile yet: the restore screen is the one a lost device lands on.
  let res = await page.goto('/restaurar')
  expect(res?.fromServiceWorker()).toBe(true)
  await expect(page.locator('main h2')).toHaveText('Recuperar mi progreso')
  await expect(page.locator('[data-restore="field"]')).toBeVisible()
  await expect(page.locator('[data-restore="go"]')).toBeDisabled()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))

  await page.goto('/')
  await completeOnboarding(page)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  res = await page.goto('/respaldo')
  expect(res?.fromServiceWorker()).toBe(true)
  await expect(page.locator('main h2')).toHaveText('Guardar mi progreso')
  await expect(page.locator('[data-backup-name]')).toHaveText('Sofi')
  const code = (await page.locator('[data-backup-code]').innerText()).trim()
  expect(code).toMatch(/^CHISPA1-/)
  await expect(page.locator('[data-qr]')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))

  res = await page.goto('/restaurar')
  expect(res?.fromServiceWorker()).toBe(true)
  await expect(page.locator('main h2')).toHaveText('Recuperar mi progreso')
  await page.evaluate(() => document.fonts.ready.then(() => undefined))

  // The QR link: the service worker's navigation fallback must not lose the fragment. A real navigation (from another page), not a hash change on this one.
  await page.goto('/respaldo')
  await expect(page.locator('[data-backup-code]')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  res = await page.goto(`/restaurar#${code}`)
  expect(res?.fromServiceWorker()).toBe(true)
  expect(new URL(page.url()).hash).toBe(`#${code}`)
  await expect(page.locator('[data-restore="field"]')).toHaveValue(code)
  await expect(page.locator('[data-restore="name"]')).toHaveText('Sofi')
  await expect(page.locator('[data-restore="preview"]')).toBeVisible()
  expect(failed).toEqual([])
})

// First visit, online, no service worker yet: a static host must serve every deep link itself.
test.describe('first online visit without a service worker', () => {
  test.use({ serviceWorkers: 'block' })
  for (const path of ['/mapa', '/taller', '/descubrimientos', '/proyecto/w1-p1', '/proyecto/w1-p5', '/proyecto/w2-p1', '/proyecto/w2-p6', '/proyecto/w3-p1', '/proyecto/w3-p6']) {
    test(`direct load of ${path} is 200 and renders the app`, async ({ page }) => {
      const res = await page.goto(path)
      expect(res?.status()).toBe(200)
      await expect(page.locator('#name')).toBeVisible()
    })
  }
})

// Installable: every page links the web app manifest, and the manifest is served.
test('the manifest is linked on / and on a prerendered project route, and it is served as Chispa', async ({ page, request }) => {
  const hrefs: string[] = []
  for (const path of ['/', '/proyecto/w1-p3']) {
    await page.goto(path)
    const link = page.locator('link[rel="manifest"]')
    await expect(link, path).toHaveCount(1)
    hrefs.push((await link.getAttribute('href'))!)
  }
  expect(new Set(hrefs).size).toBe(1)
  const res = await request.get(hrefs[0]!)
  expect(res.status()).toBe(200)
  expect((await res.json()).name).toBe('Chispa')
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-419')
  await expect(page).toHaveTitle('Chispa')
})
