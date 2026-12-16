import { expect, test, type Page } from '@playwright/test'
import { activeTool, clickAt, ev, frames, moveTo, openApp, drawRectangle, toPage, typeLength } from './helpers'


test.beforeEach(async ({ page }) => {
  await openApp(page)
  await drawRectangle(page, 0, 0, 5400, 4000)
})

async function rightClickAt(page: Page, w: { x: number; y: number }) {
  await moveTo(page, w)
  const q = await toPage(page, w)
  await page.mouse.click(q.x, q.y, { button: 'right' })
}
const topWall = (page: Page) =>
  ev(page, (s) => {
    const w = Object.values(s.document.walls as Record<string, { id: string; a: string; b: string; thickness: number; note?: string }>).find(
      (w) => s.document.nodes[w.a].y === -2000 && s.document.nodes[w.b].y === -2000,
    )!
    return { id: w.id, thickness: w.thickness, note: w.note }
  })

test('context menu: right-click a wall edits its thickness; empty canvas offers paste / select all', async ({ page }) => {
  await rightClickAt(page, { x: 0, y: -2000 })
  const menu = page.getByRole('menu', { name: 'Context menu' })
  await expect(menu).toBeVisible()
  await expect(menu.getByText('Wall', { exact: true })).toBeVisible()
  expect(await ev(page, (s) => s.selection.items.map((r: { kind: string }) => r.kind))).toEqual(['walls'])

  const thk = menu.locator('label', { hasText: 'Thickness' }).locator('input')
  await thk.fill('250')
  await thk.press('Enter')
  await expect.poll(() => topWall(page).then((w) => w.thickness)).toBe(250)
  await expect(menu).toBeVisible() // fields keep the menu open

  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()

  // empty canvas: near the bottom-left corner of the view, away from the plan and its dimensions
  const box = (await page.locator('main svg').boundingBox())!
  await page.mouse.click(box.x + 40, box.y + box.height - 40, { button: 'right' })
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: /Paste here/ })).toBeDisabled()
  await menu.getByRole('menuitem', { name: /Select all/ }).click()
  await expect(menu).toBeHidden()
  expect(await ev(page, (s) => s.selection.items.length)).toBeGreaterThanOrEqual(4)

  // delete from the menu, undo brings it back
  await rightClickAt(page, { x: 0, y: -2000 })
  await expect(menu).toBeVisible()
  await menu.getByRole('menuitem', { name: /^Delete/ }).click()
  await expect.poll(() => ev(page, (s) => Object.keys(s.document.walls).length)).toBe(0)
  await page.keyboard.press('Control+z')
  await expect.poll(() => ev(page, (s) => Object.keys(s.document.walls).length)).toBe(4)
})

test('notes: "Add note…" from the context menu, marker on the plan, project notes list', async ({ page }) => {
  await rightClickAt(page, { x: 0, y: -2000 })
  await page.getByRole('menu', { name: 'Context menu' }).getByRole('menuitem', { name: 'Add note…' }).click()
  const field = page.getByRole('textbox', { name: 'Item note' })
  await expect(field).toBeFocused()
  await page.keyboard.type('Load-bearing: ask the engineer')
  await field.press('Escape') // blur saves
  await expect.poll(() => topWall(page).then((w) => w.note)).toBe('Load-bearing: ask the engineer')
  await expect(page.locator('.note-markers > g')).toHaveCount(1)

  await page.keyboard.press('Escape') // clear selection: Document panel
  await expect.poll(() => ev(page, (s) => s.selection.items.length)).toBe(0)
  const notes = page.getByRole('textbox', { name: 'Project notes' })
  await notes.fill('Budget: 1.2M, start in March')
  await notes.press('Escape')
  await expect.poll(() => ev(page, (s) => s.document.notes)).toBe('Budget: 1.2M, start in March')
  const list = page.getByRole('list', { name: 'Item notes' })
  await expect(list.getByRole('button')).toHaveCount(1)
  await list.getByRole('button').click()
  expect(await ev(page, (s) => s.selection.items[0]?.kind)).toBe('walls')
})

test('underlay: import an image, calibrate from two points and a typed length, hide it', async ({ page }) => {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 200
    c.height = 100
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, 200, 100)
    g.strokeRect(20, 20, 160, 60)
    return c.toDataURL('image/png').split(',')[1]!
  })
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('complementary', { name: 'Properties' }).getByRole('button', { name: 'Import image or PDF…' }).click()
  await (await chooser).setFiles({ name: 'scan.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') })
  await expect.poll(() => activeTool(page)).toBe('underlay-calibrate')
  await expect(page.locator('image.underlay')).toHaveCount(1)
  const before = await ev(page, (s) => ({ ...s.document.underlay, src: undefined }))
  expect(before).toMatchObject({ pxWidth: 200, pxHeight: 100, visible: true })

  await clickAt(page, { x: -2000, y: 1000 })
  await clickAt(page, { x: 2000, y: 1000 })
  await typeLength(page, '8000')
  await expect.poll(() => ev(page, (s) => s.document.underlay.scale)).toBeCloseTo(before.scale * 2, 6)
  // the first picked point stays put: x' = a + (x - a)·2
  const after = await ev(page, (s) => s.document.underlay)
  expect(after.x).toBeCloseTo(-2000 + (before.x + 2000) * 2, 3)

  await page.keyboard.press('Escape')
  await expect.poll(() => activeTool(page)).toBe('select')
  await page.getByRole('complementary', { name: 'Properties' }).locator('label', { hasText: 'Show' }).locator('input').uncheck()
  await frames(page, 2)
  await expect(page.locator('image.underlay')).toHaveCount(0)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+z')
  await expect(page.locator('image.underlay')).toHaveCount(1)
})
