import { test, expect, type CDPSession, type Page } from '@playwright/test'
import { centre, deselect, dropFromTray, onboard, partId, wire, type Pt } from './helpers'

test.use({ hasTouch: true, locale: 'es-MX', viewport: { width: 1024, height: 600 } })

/** Real fingers, each down, moved and lifted on its own. */
function fingers(cdp: CDPSession) {
  const down = new Map<number, Pt>()
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', which: Map<number, Pt>) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...which].map(([id, p]) => ({ ...p, id })) })
  return {
    down: (id: number, p: Pt) => send('touchStart', down.set(id, p)),
    move: (id: number, p: Pt) => send('touchMove', down.set(id, p)),
    /** A touchEnd that names a finger lifts that one (a touchMove that leaves it out lifts nothing). */
    lift: async (id: number) => {
      await send('touchEnd', new Map([[id, down.get(id)!]]))
      down.delete(id)
    },
    cancel: () => { down.clear(); return send('touchCancel', down) },
  }
}

/** Two buttons, and between them a series loop: the LED lights only while both are held. Plus a lamp off to the side. */
async function board(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await onboard(page)
  await page.goto('/taller')
  await expect(page.locator('[data-workbench]')).toBeVisible()
  const drop = async (kind: string, fx: number, fy: number, label?: string) => {
    const n = await page.locator(`[data-part-id][data-kind="${kind}"]`).count()
    await dropFromTray(page, cdp, kind, fx, fy, label)
    await expect(page.locator(`[data-part-id][data-kind="${kind}"]`)).toHaveCount(n + 1)
    return partId(page, kind, n)
  }
  const bat = await drop('battery', 0.1, 0.5, '9 V')
  const start = await drop('button', 0.3, 0.8)
  const grab = await drop('button', 0.55, 0.8)
  const res = await drop('resistor', 0.55, 0.3, '330 Ω')
  const led = await drop('led', 0.8, 0.5)
  const lamp = await drop('lamp', 0.3, 0.3)
  await wire(page, cdp, [bat, 'b'], [start, 'a'])
  await wire(page, cdp, [start, 'b'], [grab, 'a'])
  await wire(page, cdp, [grab, 'b'], [led, 'b'])
  await wire(page, cdp, [led, 'a'], [res, 'b'])
  await wire(page, cdp, [res, 'a'], [bat, 'a'])
  await deselect(page)
  const lit = () => page.locator(`[data-part-id="${led}"]`).getAttribute('data-lit').then(Number)
  /** Which of the two buttons are drawn pressed. */
  const held = () => page.evaluate((ids) => ids.map((id) => document.querySelector(`[data-part-id="${id}"] circle`)!.getAttribute('r') === '11'), [start, grab])
  const view = () => page.locator('[data-canvas-layer]').getAttribute('transform')
  const at = async (id: string) => centre(page, `[data-part-id="${id}"]`)
  return { f: fingers(cdp), lit, held, view, S: await at(start), G: await at(grab), L: await at(lamp) }
}
const by = (p: Pt, dx: number, dy = 0) => ({ x: p.x + dx, y: p.y + dy })

test('two thumbs hold two buttons, in either order, and lifting either one lets go of its own only', async ({ page }) => {
  test.setTimeout(90_000)
  const { f, lit, held, view, S, G } = await board(page)
  const v0 = await view()
  for (const order of ['start first', 'catch first']) {
    for (const lifted of ['the first', 'the second']) {
      const label = `${order}, ${lifted} lifted first`
      const flip = order === 'catch first'
      const [one, two] = flip ? [G, S] : [S, G]
      await f.down(1, one)
      await expect.poll(held, label).toEqual(flip ? [false, true] : [true, false])
      expect(await lit(), label).toBeLessThan(0.05)
      await f.down(2, two)
      await expect.poll(held, label).toEqual([true, true])
      await expect.poll(lit, label).toBeGreaterThan(0.3)
      // Thumbs are never still.
      await f.move(1, by(one, 9, 4))
      await f.move(2, by(two, -9, 5))
      await page.waitForTimeout(100)
      expect(await held(), label).toEqual([true, true])
      const firstGoes = lifted === 'the first'
      await f.lift(firstGoes ? 1 : 2)
      await expect.poll(held, label).toEqual(firstGoes === flip ? [true, false] : [false, true])
      await expect.poll(lit, label).toBeLessThan(0.05)
      await f.lift(firstGoes ? 2 : 1)
      await expect.poll(held, label).toEqual([false, false])
      expect(await view(), label).toBe(v0)
    }
  }
})

test('any other second finger still pinches, and lets go of the button', async ({ page }) => {
  test.setTimeout(90_000)
  const { f, held, view, S, G, L } = await board(page)
  const empty = { x: (S.x + G.x) / 2, y: S.y - 75 }
  const zoom = async () => Number(/scale\(([\d.]+)\)/.exec((await view())!)![1])
  const cases: [string, Pt, Pt][] = [
    ['the board and the board', empty, by(empty, 80)],
    ['a held button and the board', S, empty],
    ['a held button and a lamp', S, L],
    ['a held button and itself', by(S, -8), by(S, 8)],
    ['the board and a button', empty, G],
  ]
  for (const [label, a, b] of cases) {
    const before = await zoom()
    await f.down(1, a)
    await f.down(2, b)
    // Apart along the line between them, both fingers moving.
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    const u = { x: (b.x - a.x) / d, y: (b.y - a.y) / d }
    for (const k of [10, 20]) { await f.move(1, by(a, -u.x * k, -u.y * k)); await f.move(2, by(b, u.x * k, u.y * k)) }
    await expect.poll(zoom, label).toBeGreaterThan(before * 1.05)
    expect(await held(), label).toEqual([false, false])
    // Back together: the view is as it was for the next pair.
    for (const k of [10, 0]) { await f.move(1, by(a, -u.x * k, -u.y * k)); await f.move(2, by(b, u.x * k, u.y * k)) }
    await expect.poll(zoom, label).toBeCloseTo(before, 3)
    await f.lift(2)
    await f.lift(1)
    expect(await held(), label).toEqual([false, false])
  }
})

test('no button stays stuck after a cancelled touch or a third finger', async ({ page }) => {
  test.setTimeout(90_000)
  const { f, held, S, G } = await board(page)
  await f.down(1, S)
  await f.down(2, G)
  await expect.poll(held).toEqual([true, true])
  await f.cancel()
  await expect.poll(held).toEqual([false, false])

  await f.down(1, S)
  await f.down(2, G)
  await expect.poll(held).toEqual([true, true])
  await f.down(3, { x: (S.x + G.x) / 2, y: S.y - 75 })
  await expect.poll(held).toEqual([false, false])
  for (const id of [1, 2, 3]) await f.lift(id)
  expect(await held()).toEqual([false, false])

  // And the board still answers one finger, then two.
  await f.down(1, S)
  await expect.poll(held).toEqual([true, false])
  await f.down(2, G)
  await expect.poll(held).toEqual([true, true])
  await f.lift(1)
  await f.lift(2)
  await expect.poll(held).toEqual([false, false])
})
