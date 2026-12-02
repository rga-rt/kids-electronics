import { test, expect } from '@playwright/test'

test.use({ viewport: { width: 1024, height: 600 }, hasTouch: true, locale: 'es-MX' })

test('first launch: onboard as Sofi (10, Lumi) and land on the map greeted by name', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/bienvenida$/)
  const next = page.getByTestId('next')
  await expect(next).toBeDisabled()
  await page.locator('#name').fill('Sofi')
  await expect(next).toBeEnabled()
  await next.tap()
  await page.locator('[data-age="10"]').tap()
  await next.tap()
  await page.locator('[data-avatar="lumi"]').tap()
  await expect(page.getByTestId('go')).toHaveText('¡Vamos al taller, Sofi!')
  await page.getByTestId('go').tap()
  await expect(page).toHaveURL(/\/mapa$/)
  await expect(page.getByText('¡Hola, Sofi!')).toBeVisible()
  await expect(page.locator('[data-topbar-avatar]')).toBeVisible()

  // Reload: profile persists in IndexedDB and the picker shows it.
  await page.goto('/')
  await expect(page.getByText('¿Quién va a jugar?')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Jugar como Sofi' })).toBeVisible()
  await page.getByRole('button', { name: 'Jugar como Sofi' }).tap()
  await expect(page).toHaveURL(/\/mapa$/)
})
