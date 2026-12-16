import { expect, test } from '@playwright/test'
import { counts, drawRectangle, ev, openApp, roomAreas, waitReady } from './helpers'

test.beforeEach(async ({ page }) => {
  await openApp(page)
})

test('persistence: autosave and undo history survive a reload', async ({ page }) => {
  await drawRectangle(page, 0, 0, 5400, 4000)
  const before = await counts(page)
  const areas = await roomAreas(page)
  expect(before).toMatchObject({ walls: 4, rooms: 1 })
  // autosave runs 1 s after the last change and reports it in the status bar
  await expect(page.getByTestId('save-state')).toHaveText('Saved', { timeout: 5000 })
  await page.reload()
  await page.waitForSelector('main svg')
  await waitReady(page)
  await expect.poll(() => counts(page)).toEqual(before)
  expect(await roomAreas(page)).toEqual(areas)
  await expect(page.locator('main svg .rooms text', { hasText: 'm²' })).toBeVisible()
  // the drawing steps can still be undone after the reload
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await counts(page)).walls).toBe(3)
  await expect.poll(async () => (await counts(page)).rooms).toBe(0)
})

test('command palette: Ctrl+K, "toggle grid" + Enter toggles the grid; Esc closes', async ({ page }) => {
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  const grid = () => ev(page, (s) => s.view.showGrid as boolean)
  const g0 = await grid()
  await page.keyboard.press('Control+k')
  await expect(palette).toBeVisible()
  await page.keyboard.type('toggle grid')
  await expect(palette.getByText('Toggle grid')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(palette).toBeHidden()
  expect(await grid()).toBe(!g0)

  await page.keyboard.press('Control+k')
  await expect(palette).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(palette).toBeHidden()
  expect(await grid()).toBe(!g0)
})

test('export dialog: PNG preview appears and Export triggers a .png download', async ({ page }, testInfo) => {
  await drawRectangle(page, 0, 0, 5400, 4000)
  await page.locator('header').getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('button', { name: 'Export PNG…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('img', { name: 'Preview' })).toBeVisible()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Export', exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.png$/i)
  await download.saveAs(testInfo.outputPath(download.suggestedFilename()))
  await expect(dialog).toBeHidden()
})
