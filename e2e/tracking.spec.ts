import { expect, test, type Page } from '@playwright/test'
import { clickAt, drawRectangle, ev, moveTo, openApp, wallList } from './helpers'

// Tracking guides: points line up horizontally / vertically with nearby wall endpoints.
// The cursor is placed 35 mm off a corner's x so a plain grid snap (50/100 mm) would land
// elsewhere — only tracking produces the exact corner coordinate.

test.beforeEach(async ({ page }) => {
  await openApp(page)
  await drawRectangle(page, 0, 0, 5400, 4000)
})

const snapKind = (page: Page) => ev(page, (s) => s.view.activeSnap as string)
async function corners(page: Page) {
  const xs = (await wallList(page)).flatMap((w) => [w.a.x, w.b.x])
  const ys = (await wallList(page)).flatMap((w) => [w.a.y, w.b.y])
  return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.max(...ys) }
}
const trackButton = (page: Page) => page.getByRole('button', { name: 'Track', exact: true })

test('a wall drawn under the room lines up exactly with both corners', async ({ page }) => {
  const c = await corners(page)
  await page.keyboard.press('w')
  await moveTo(page, { x: c.right + 35, y: c.bottom + 1530 })
  await expect.poll(() => snapKind(page)).toBe('tracking')
  await clickAt(page, { x: c.right + 35, y: c.bottom + 1530 }) // vertical guide from the right corners
  // second point: vertical guide from the left corners + horizontal guide from the start point
  await clickAt(page, { x: c.left + 35, y: c.bottom + 1520 })
  await page.keyboard.press('Escape')

  const w = (await wallList(page)).find((x) => x.a.y > c.bottom && x.b.y > c.bottom)!
  expect(w).toBeTruthy()
  expect(w.a.x).toBe(c.right)
  expect(w.b.x).toBe(c.left)
  expect(w.a.y).toBe(w.b.y) // perfectly horizontal thanks to the start-point guide
})

test('tracking can be switched off from the status bar', async ({ page }) => {
  const c = await corners(page)
  await trackButton(page).click()
  expect(await ev(page, (s) => s.view.snapOptions.tracking)).toBe(false)
  await page.keyboard.press('w')
  await moveTo(page, { x: c.right + 35, y: c.bottom + 1530 })
  expect(await snapKind(page)).not.toBe('tracking')
  // back on
  await page.keyboard.press('Escape')
  await trackButton(page).click()
  expect(await ev(page, (s) => s.view.snapOptions.tracking)).toBe(true)
})
