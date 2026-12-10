import { expect, test } from '@playwright/test'
import { clickAt, counts, dragBetween, drawRectangle, ev, moveTo, openApp, typeLength } from './helpers'

// Moving walls must keep the wall graph connected: walls that end on or cross other walls are
// split and joined, so rooms are detected again (regression for "moved walls don't join").

test.beforeEach(async ({ page }) => {
  await openApp(page)
  await drawRectangle(page, 0, 0, 5400, 4000) // x -2700..2700, y -2000..2000
})

/** Draw a free-standing 4000 mm vertical wall below the room, at x = 500, y 3000..7000. */
async function drawLooseWall(page: import('@playwright/test').Page) {
  await page.keyboard.press('w')
  await clickAt(page, { x: 500, y: 3000 })
  await moveTo(page, { x: 500, y: 5000 })
  await typeLength(page, '4000')
  await page.keyboard.press('Enter') // finish the chain
  await page.keyboard.press('Escape') // back to Select
  await expect.poll(() => counts(page).then((c) => c.walls)).toBe(5)
}

// Grab the wall at y = 4000, not at its midpoint (y = 5000): the midpoint is the parallel-offset handle.

const roomNames = (page: import('@playwright/test').Page) =>
  ev(page, (s) => (s.document.detectedRooms as { key: string }[]).map((r) => s.document.roomMeta[r.key]?.name ?? null))

test('dragging a wall into a room joins it at both ends and splits the room', async ({ page }) => {
  await drawLooseWall(page)
  expect((await counts(page)).rooms).toBe(1)

  await clickAt(page, { x: 500, y: 4000 }) // select the loose wall (away from its midpoint handle)
  await dragBetween(page, { x: 500, y: 4000 }, { x: 500, y: -1000 }, 20) // move up 5000 → y -2000..2000

  await expect.poll(() => counts(page).then((c) => c.rooms)).toBe(2)
  const c = await counts(page)
  expect(c.walls).toBe(7) // top and bottom walls split, moved wall joined at both ends
  expect(c.nodes).toBe(6)

  // one undo step brings the loose wall (and unsplit room) back
  await page.keyboard.press('Control+z')
  await expect.poll(() => counts(page)).toMatchObject({ walls: 5, rooms: 1 })
})

test('dragging a wall across the room splits both walls at the crossings', async ({ page }) => {
  await drawLooseWall(page)
  await clickAt(page, { x: 500, y: 4000 })
  // move up 4000 → y -1000..3000: crosses the bottom wall, top end dangles inside the room
  await dragBetween(page, { x: 500, y: 4000 }, { x: 500, y: 0 }, 20)
  await expect.poll(() => counts(page).then((c) => c.walls)).toBe(7) // bottom wall split + moved wall split
  expect((await counts(page)).rooms).toBe(1)
})

test('a renamed room keeps its name when a moved wall splits it', async ({ page }) => {
  await drawLooseWall(page)
  // rename the room through the properties panel
  await clickAt(page, { x: -1500, y: 0 })
  const panel = page.getByRole('complementary', { name: 'Properties' })
  const name = panel.locator('input[type=text]').first()
  await name.fill('Living')
  await name.press('Enter')
  await name.press('Escape')
  await expect.poll(() => roomNames(page)).toEqual(['Living'])

  await clickAt(page, { x: 500, y: 4000 })
  await dragBetween(page, { x: 500, y: 4000 }, { x: 500, y: -1000 }, 20)
  await expect.poll(() => counts(page).then((c) => c.rooms)).toBe(2)
  // the bigger left part holds the old label point (room centre is at x = 0 < 500)
  const names = await roomNames(page)
  expect(names.filter((n) => n === 'Living')).toHaveLength(1)
})
