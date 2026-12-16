import { expect, test } from '@playwright/test'
import { clickAt, dragBetween, drawRectangle, ev, moveTo, openApp, roomAreas } from './helpers'

test.beforeEach(async ({ page }) => {
  await openApp(page)
  // 8000 × 4000 with a wall across the middle: two rooms
  await drawRectangle(page, 0, 0, 8000, 4000)
  await page.keyboard.press('w')
  await clickAt(page, { x: 0, y: -2000 })
  await clickAt(page, { x: 0, y: 2000 })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await roomAreas(page)).length).toBe(2)
})

test('demolish part of a wall, add a partition, compare before and after (spec e2e 2)', async ({ page }) => {
  // the demolish tool opens the Перегородки sheet
  await page.keyboard.press('x')
  await expect.poll(() => ev(page, (s) => s.document.sheet)).toBe('partitions')
  // drag along the middle wall: that section is marked, the wall splits there
  await dragBetween(page, { x: 0, y: -500 }, { x: 0, y: 500 })
  await expect.poll(() => ev(page, (s) => Object.values(s.document.walls).filter((w) => (w as { status?: string }).status === 'demolish').length)).toBe(1)
  // the rooms merge on this sheet
  await expect.poll(async () => (await roomAreas(page)).length).toBe(1)

  // a gypsum block partition across the right room
  await page.keyboard.press('p')
  await clickAt(page, { x: 2000, y: -2000 })
  await clickAt(page, { x: 2000, y: 2000 })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  const fresh = await ev(page, (s) => Object.values(s.document.walls).filter((w) => (w as { status?: string }).status === 'new') as { material?: string; thickness: number }[])
  expect(fresh).toHaveLength(1)
  expect(fresh[0]).toMatchObject({ material: 'gypsumBlock', thickness: 80 })
  await expect(page.getByTestId('sheet-legend')).toContainText('Gypsum block')

  // After: two rooms again (one big on the left, the right one split); Before: the original two
  await page.getByTestId('plan-view').getByRole('button', { name: 'After' }).click()
  await expect.poll(async () => (await roomAreas(page)).length).toBe(2)
  await page.getByTestId('plan-view').getByRole('button', { name: 'Before' }).click()
  const before = await roomAreas(page)
  expect(before).toHaveLength(2)
  // the base plan is exactly the plan before the works
  await page.getByTestId('sheet-tabs').getByRole('button', { name: 'Base plan' }).click()
  expect(await roomAreas(page)).toEqual(before)
  await moveTo(page, { x: 0, y: 0 })
})

test('restore all undoes every demolition mark', async ({ page }) => {
  await page.keyboard.press('x')
  await clickAt(page, { x: 0, y: 1000 })
  await expect.poll(async () => (await roomAreas(page)).length).toBe(1)
  await page.getByTestId('restore-all').click()
  await expect.poll(async () => (await roomAreas(page)).length).toBe(2)
})
