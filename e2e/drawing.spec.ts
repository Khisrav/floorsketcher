import { expect, test } from '@playwright/test'
import {
  activeTool, clickAt, counts, defaultThickness, drawRectangle, ev, moveTo, openApp, overlayIsEmpty, roomAreas,
  typeLength, wallList, frames,
} from './helpers'

test.beforeEach(async ({ page }) => {
  await openApp(page)
})

const hint = (page: import('@playwright/test').Page) => ev(page, (s) => s.tool.hint as string)

test('wall tool: typed lengths close a 5400x4000 rectangle into one room with a visible area label', async ({ page }) => {
  await page.keyboard.press('w')
  expect(await activeTool(page)).toBe('wall')
  const startHint = await hint(page)
  expect(startHint).toContain('Click to start a wall')

  const x0 = -2700
  const y0 = -2000
  await clickAt(page, { x: x0, y: y0 })
  await expect.poll(() => hint(page)).not.toBe(startHint) // chain in progress
  await moveTo(page, { x: 0, y: y0 })
  await typeLength(page, '5400')
  await moveTo(page, { x: 2700, y: 0 })
  await typeLength(page, '4000')
  await moveTo(page, { x: 0, y: 2000 })
  await typeLength(page, '5400')
  await clickAt(page, { x: x0, y: y0 }) // close the loop on the first point

  const c = await counts(page)
  expect(c).toMatchObject({ walls: 4, nodes: 4, rooms: 1 })

  const t = await defaultThickness(page)
  const expected = (5400 - t) * (4000 - t)
  const areas = await roomAreas(page)
  expect(areas).toHaveLength(1)
  expect(areas[0]).toBeCloseTo(expected, -3) // within ~500 mm²

  const label = page.locator('main svg .rooms text', { hasText: 'm²' })
  await expect(label).toBeVisible()
  await expect(label).toContainText(`${(expected / 1e6).toFixed(2)} m²`)

  // closing the loop finishes the chain: hint is back to the start hint
  await expect.poll(() => hint(page)).toBe(startHint)
  expect(await activeTool(page)).toBe('wall')
})

test('wall tool: fast clicks at different points do not end the chain; a real double-click does', async ({ page }) => {
  await page.keyboard.press('w')
  const startHint = await hint(page)
  // three clicks in quick succession at different points (< 300 ms apart)
  await clickAt(page, { x: -2000, y: -1000 })
  await clickAt(page, { x: 0, y: -1000 })
  await clickAt(page, { x: 2000, y: 0 })
  expect((await counts(page)).walls).toBe(2)
  expect(await hint(page)).not.toBe(startHint) // still drawing
  // a fourth fast click keeps extending
  await clickAt(page, { x: 2000, y: 2000 })
  expect((await counts(page)).walls).toBe(3)

  // a genuine double-click at the same spot ends the chain
  await clickAt(page, { x: -2000, y: 2000 })
  await clickAt(page, { x: -2000, y: 2000 })
  expect((await counts(page)).walls).toBe(4)
  await expect.poll(() => hint(page)).toBe(startHint)
  // next click starts a fresh chain: no wall from the old chain end
  await clickAt(page, { x: -3000, y: 2000 })
  expect((await counts(page)).walls).toBe(4)
  await page.keyboard.press('Escape')
})

test('wall tool: Shift locks the segment angle to 45 degrees', async ({ page }) => {
  await page.keyboard.press('w')
  await clickAt(page, { x: -1000, y: 0 })
  await page.keyboard.down('Shift')
  // ~40 degrees above horizontal (world y is down, so "up" is negative y)
  const dx = 2000
  const dy = -Math.tan((40 * Math.PI) / 180) * dx
  await clickAt(page, { x: -1000 + dx, y: dy })
  await page.keyboard.up('Shift')
  await page.keyboard.press('Escape')

  const walls = await wallList(page)
  expect(walls).toHaveLength(1)
  const w = walls[0]
  const ang = (Math.atan2(-(w.b.y - w.a.y), w.b.x - w.a.x) * 180) / Math.PI
  expect(ang).toBeCloseTo(45, 0)
})

test('wall tool: T-junction from mid-top to mid-bottom splits the room in two', async ({ page }) => {
  await drawRectangle(page, 0, 0, 5400, 4000)
  await page.keyboard.press('w')
  await clickAt(page, { x: 0, y: -2000 }) // midpoint of the top wall
  await clickAt(page, { x: 0, y: 2000 }) // midpoint of the bottom wall
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect.poll(() => activeTool(page)).toBe('select')

  const c = await counts(page)
  expect(c.rooms).toBe(2)
  expect(c.walls).toBe(7) // top and bottom split in two each, left, right and the partition

  const t = await defaultThickness(page)
  const areas = await roomAreas(page)
  const sum = areas.reduce((a, b) => a + b, 0)
  const clear = (5400 - t) * (4000 - t)
  const partition = t * (4000 - t)
  expect(sum).toBeCloseTo(clear - partition, -4)
  // symmetric halves
  expect(Math.abs(areas[0] - areas[1])).toBeLessThan(1e4)
})

test('door and window: typed width applies and Esc leaves no ghost overlay', async ({ page }) => {
  await drawRectangle(page, 0, 0, 5400, 4000)

  // door
  await page.keyboard.press('d')
  expect(await activeTool(page)).toBe('door')
  await moveTo(page, { x: -1000, y: -2000 })
  await expect.poll(() => ev(page, (s) => (s.tool.overlay.polys?.length ?? 0) > 0)).toBe(true) // ghost shown
  await typeLength(page, '800')
  await clickAt(page, { x: -1000, y: -2000 })
  let ops = await ev(page, (s) => Object.values(s.document.openings) as { kind: string; wallId: string; width: number }[])
  expect(ops).toHaveLength(1)
  expect(ops[0].kind).toBe('door')
  expect(ops[0].width).toBe(800)
  const topWall = (await wallList(page)).find((w) => w.a.y === -2000 && w.b.y === -2000)!
  expect(ops[0].wallId).toBe(topWall.id)

  // window on the bottom wall
  await page.keyboard.press('n')
  expect(await activeTool(page)).toBe('window')
  await clickAt(page, { x: 1000, y: 2000 })
  ops = await ev(page, (s) => Object.values(s.document.openings) as { kind: string; wallId: string; width: number }[])
  expect(ops.map((o) => o.kind).sort()).toEqual(['door', 'window'])

  // hover again so the ghost is up, then Esc
  await moveTo(page, { x: -1500, y: -2000 })
  await page.keyboard.press('Escape')
  await expect.poll(() => activeTool(page)).toBe('select')
  await frames(page, 2)
  expect(await overlayIsEmpty(page)).toBe(true)
  expect(await ev(page, (s) => s.tool.snap)).toBeNull()
  // the screen-space overlay layer (last child group of the canvas) renders nothing
  await expect(page.locator('main svg > g').last().locator('path, line, rect, text, circle')).toHaveCount(0)
})
