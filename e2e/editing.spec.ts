import { expect, test } from '@playwright/test'
import { activeTool, clickAt, counts, dragBetween, drawRectangle, ev, frames, moveTo, openApp, wallList } from './helpers'

test.beforeEach(async ({ page }) => {
  await openApp(page)
  await drawRectangle(page, 0, 0, 5400, 4000)
})

const selWallId = (page: import('@playwright/test').Page) =>
  ev(page, (s) => (s.selection.items.length === 1 && s.selection.items[0].kind === 'walls' ? (s.selection.items[0].id as string) : null))
const lenOf = async (page: import('@playwright/test').Page, id: string) => (await wallList(page)).find((w) => w.id === id)!.len

test('select + edit: panel length, endpoint handle drag, undo and redo', async ({ page }) => {
  await clickAt(page, { x: -1000, y: -2000 }) // top wall
  const id = (await selWallId(page))!
  expect(id).toBeTruthy()
  const panel = page.getByRole('complementary', { name: 'Properties' })
  await expect(panel.getByText('Wall', { exact: true }).first()).toBeVisible()
  expect(await lenOf(page, id)).toBeCloseTo(5400, 3)

  // exact length via the panel
  const length = panel.locator('.field', { hasText: 'Length' }).locator('input')
  await length.fill('3000')
  await length.press('Enter')
  await expect.poll(() => lenOf(page, id)).toBeCloseTo(3000, 3)
  await length.press('Escape') // blur so global shortcuts work again

  await page.keyboard.press('Control+z')
  await expect.poll(() => lenOf(page, id)).toBeCloseTo(5400, 3)
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(() => lenOf(page, id)).toBeCloseTo(3000, 3)
  await page.keyboard.press('Control+z')
  await expect.poll(() => lenOf(page, id)).toBeCloseTo(5400, 3)

  // drag the right end handle of the (still selected) top wall down; the right wall follows
  const before = await wallList(page)
  const right = before.find((w) => w.a.x === 2700 && w.b.x === 2700)!
  expect(right.len).toBeCloseTo(4000, 3)
  await dragBetween(page, { x: 2700, y: -2000 }, { x: 2700, y: -1000 })
  await expect.poll(() => lenOf(page, right.id)).toBeLessThan(3500)
  const moved = (await wallList(page)).find((w) => w.id === right.id)!
  expect(moved.a.y).toBeGreaterThan(-1500) // start node moved down with the handle
  const draggedLen = await lenOf(page, right.id)

  await page.keyboard.press('Control+z')
  await expect.poll(() => lenOf(page, right.id)).toBeCloseTo(4000, 3)
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(() => lenOf(page, right.id)).toBeCloseTo(draggedLen, 3)
})

test('box select: window (left to right) vs crossing (right to left); Delete and undo', async ({ page }) => {
  const walls = await wallList(page)
  const topId = walls.find((w) => w.a.y === -2000 && w.b.y === -2000)!.id
  const selected = () => ev(page, (s) => (s.selection.items as { kind: string; id: string }[]).filter((r) => r.kind === 'walls').map((r) => r.id))

  // window: only the top wall is fully enclosed
  await dragBetween(page, { x: -3500, y: -3000 }, { x: 3500, y: -1000 })
  expect(await selected()).toEqual([topId])

  // crossing: touches top, left and right walls
  await page.keyboard.press('Escape')
  await dragBetween(page, { x: 3500, y: -1000 }, { x: -3500, y: -3000 })
  const crossed = await selected()
  expect(crossed).toHaveLength(3)
  expect(crossed).toContain(topId)

  await page.keyboard.press('Delete')
  await expect.poll(() => counts(page).then((c) => c.walls)).toBe(1)
  await page.keyboard.press('Control+z')
  await expect.poll(() => counts(page).then((c) => c.walls)).toBe(4)
  expect((await counts(page)).rooms).toBe(1)
})

test('furniture: choose Queen bed from the library, click in the room; Esc leaves the block tool', async ({ page }) => {
  await page.getByRole('button', { name: 'Furniture library' }).click()
  const dlg = page.getByRole('dialog', { name: 'Furniture library' })
  await dlg.getByRole('navigation', { name: 'Categories' }).getByRole('button', { name: 'Bedroom' }).click()
  await dlg.getByRole('button', { name: 'Queen bed' }).click()
  expect(await activeTool(page)).toBe('block')
  await clickAt(page, { x: 0, y: 0 })
  expect((await counts(page)).blocks).toBe(1)
  const b = await ev(page, (s) => Object.values(s.document.blocks)[0] as { kind: string; name: string; width: number })
  expect(b).toMatchObject({ kind: 'bed', name: 'Queen bed', width: 1600 })

  await moveTo(page, { x: 500, y: 500 })
  await page.keyboard.press('Escape')
  await expect.poll(() => activeTool(page)).toBe('select')
  await frames(page, 2)
  expect((await counts(page)).blocks).toBe(1)
  expect(await ev(page, (s) => Object.keys(s.tool.overlay).length === 0 || !s.tool.overlay.polys?.length)).toBe(true)
})

test('furniture library: F opens it, search across categories, Enter picks the first hit', async ({ page }) => {
  await page.keyboard.press('f')
  const dlg = page.getByRole('dialog', { name: 'Furniture library' })
  await expect(dlg).toBeVisible()
  await expect(dlg.getByRole('searchbox', { name: 'Search furniture' })).toBeFocused()
  await page.keyboard.type('холодильник')
  await expect(dlg.getByRole('button', { name: 'American fridge' })).toBeVisible()
  await expect(dlg.getByRole('button', { name: /^Sofa/ })).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(dlg).toBeHidden()
  expect(await activeTool(page)).toBe('block')
  await clickAt(page, { x: 0, y: 0 })
  expect(await ev(page, (s) => (Object.values(s.document.blocks)[0] as { kind: string }).kind)).toBe('fridge')
})

test('dimension tool: two points + offset make a dimension; further clicks chain', async ({ page }) => {
  await page.keyboard.press('i')
  expect(await activeTool(page)).toBe('dimension')
  const dims = () => ev(page, (s) => Object.values(s.document.dimensions) as { points: unknown[] }[])
  await clickAt(page, { x: -2000, y: 0 })
  await clickAt(page, { x: 1000, y: 0 })
  expect(await dims()).toHaveLength(0) // still placing the line
  await clickAt(page, { x: 0, y: -800 })
  let d = await dims()
  expect(d).toHaveLength(1)
  expect(d[0].points).toHaveLength(2)

  await clickAt(page, { x: 2000, y: 0 })
  d = await dims()
  expect(d).toHaveLength(1)
  expect(d[0].points).toHaveLength(3)

  await page.keyboard.press('Escape') // ends the chain
  await page.keyboard.press('Escape') // leaves the tool
  await expect.poll(() => activeTool(page)).toBe('select')
})
