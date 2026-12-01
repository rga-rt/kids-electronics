import { test, expect } from '@playwright/test'
import { dropFromTray, partId, terminal, touchDrag } from './helpers'

test.use({ viewport: { width: 1024, height: 600 }, hasTouch: true, locale: 'es-MX' })

test('after one online load the PWA works fully offline: onboarding, build, lamp lights, no failed requests, no third parties', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const hosts = new Set<string>()
  const failed: string[] = []
  page.on('request', r => { if (/^https?:/.test(r.url())) hosts.add(new URL(r.url()).origin) })

  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  // Controlled by the SW only after a navigation following activation.
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  // Let the SW finish precaching before cutting the network.
  await page.waitForTimeout(1500)

  await context.setOffline(true)
  page.on('requestfailed', r => failed.push(`FAILED ${r.url()} ${r.failure()?.errorText}`))
  page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`) })

  await page.reload()
  await expect(page).toHaveURL(/\/bienvenida$/)
  await page.locator('#name').fill('Sofi')
  await page.getByTestId('next').tap()
  await page.locator('[data-age="10"]').tap()
  await page.getByTestId('next').tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await page.getByTestId('go').tap()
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

  expect(failed).toEqual([])
  expect([...hosts]).toEqual([origin])
})

test('every World 1 route loads offline', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload()
  await page.waitForTimeout(1500)
  await context.setOffline(true)
  for (const path of ['/', '/bienvenida', '/mapa', '/proyecto/w1-p1', '/proyecto/w1-p2', '/proyecto/w1-p3', '/proyecto/w1-p4', '/proyecto/w1-p5']) {
    const res = await page.goto(path)
    expect(res?.status(), path).toBeLessThan(400)
    await expect(page.locator('#__nuxt')).not.toBeEmpty()
  }
})
