import { test, expect } from '@playwright/test'

// 4x CPU throttle on a fast dev machine approximates the reference device (Galaxy Tab A7 Lite class): 16 ms x 4 = 64 ms.
// Shared CI runners are already several times slower than a dev machine, so 4x on top would overshoot the reference
// device; there the test runs unthrottled against the same 64 ms budget as a regression gate. The engine's own CI proxy
// (< 4 ms per solve) lives in tests/engine/solve-linear.test.ts.
const THROTTLE = process.env.CI ? 1 : 4

test(`toggling a switch in a 50-part circuit relights the lamp in under 64 ms at ${THROTTLE}x CPU throttle (median)`, async ({ page }) => {
  const cdp = await page.context().newCDPSession(page)
  await page.goto('/dev/workbench?fixture=perf50')
  await expect(page.locator('[data-part-id]')).toHaveCount(50)
  await expect.poll(async () => Number(await page.locator('[data-part-id="lamp"]').getAttribute('data-lit'))).toBeGreaterThan(0.5)
  // The fixture must be able to sit still: a part that overloads would pop on a slow start (after 600 ms) and
  // leave the toggles with nothing to relight.
  await page.waitForTimeout(1000)
  await expect(page.locator('[data-part-id][data-state="ok"]')).toHaveCount(50)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })

  const times = await page.evaluate(async () => {
    const lamp = document.querySelector('[data-part-id="lamp"]')!
    const sw = document.querySelector('[data-part-id="sw"]')!
    const out: number[] = []
    for (let i = 0; i < 20; i++) {
      const before = lamp.getAttribute('data-lit')
      const changed = new Promise<number>((resolve) => {
        const mo = new MutationObserver(() => {
          if (lamp.getAttribute('data-lit') !== before) { mo.disconnect(); resolve(performance.now()) }
        })
        mo.observe(lamp, { attributes: true, attributeFilter: ['data-lit'] })
      })
      const t0 = performance.now()
      const opts = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX: 0, clientY: 0 }
      const r = sw.getBoundingClientRect()
      const at = { ...opts, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }
      sw.dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 1 }))
      sw.dispatchEvent(new PointerEvent('pointerup', at))
      out.push((await changed) - t0)
      await new Promise(r2 => setTimeout(r2, 100))
    }
    return out
  })
  const sorted = [...times].sort((a, b) => a - b)
  const median = (sorted[9]! + sorted[10]!) / 2
  console.log(`PERF toggle->lit median ${median.toFixed(1)} ms (min ${sorted[0]!.toFixed(1)}, max ${sorted[19]!.toFixed(1)}) at ${THROTTLE}x CPU`)
  expect(median).toBeLessThan(64)
})
