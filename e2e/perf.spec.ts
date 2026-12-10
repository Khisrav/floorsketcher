import { expect, test, type Page } from '@playwright/test'
import { clickAt, counts, ev, frames, moveTo, openApp, toPage } from './helpers'

const COLS = 20
const ROWS = 15
const CELL = 3000

async function buildGrid(page: Page) {
  await ev(
    page,
    (s, a) => {
      s.document.transact('Perf grid', (tx: { set(c: string, id: string, v: unknown): void }) => {
        for (let j = 0; j <= a.rows; j++)
          for (let i = 0; i <= a.cols; i++) tx.set('nodes', `n${i}_${j}`, { id: `n${i}_${j}`, x: i * a.cell, y: j * a.cell })
        const wall = (id: string, A: string, B: string) => tx.set('walls', id, { id, a: A, b: B, thickness: 150, type: 'interior' })
        for (let j = 0; j <= a.rows; j++) for (let i = 0; i < a.cols; i++) wall(`h${i}_${j}`, `n${i}_${j}`, `n${i + 1}_${j}`)
        for (let j = 0; j < a.rows; j++) for (let i = 0; i <= a.cols; i++) wall(`v${i}_${j}`, `n${i}_${j}`, `n${i}_${j + 1}`)
      })
      s.view.fitBounds({ minX: 0, minY: 0, maxX: a.cols * a.cell, maxY: a.rows * a.cell })
    },
    { cols: COLS, rows: ROWS, cell: CELL },
  )
  await frames(page, 3)
}

/** Records requestAnimationFrame intervals while `run` executes. */
async function measureFrames(page: Page, run: () => Promise<void>) {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __rafOn: boolean }
    w.__frames = []
    w.__rafOn = true
    let last = performance.now()
    const tick = (t: number) => {
      if (!w.__rafOn) return
      w.__frames.push(t - last)
      last = t
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await run()
  const f = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __rafOn: boolean }
    w.__rafOn = false
    return w.__frames
  })
  const sorted = [...f].sort((a, b) => a - b)
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
  return { n: f.length, median: q(0.5), p95: q(0.95), max: sorted.at(-1) ?? 0 }
}

test('performance: 20x15 room grid stays interactive while dragging a wall and zooming', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await openApp(page)
  await buildGrid(page)

  const c = await counts(page)
  console.log(`grid: ${c.walls} walls, ${c.nodes} nodes, ${c.rooms} rooms`)
  expect(c.walls).toBeGreaterThanOrEqual(600)
  expect(c.rooms).toBeGreaterThanOrEqual(290)

  // select an interior horizontal wall by clicking it
  const mid = { x: 10.5 * CELL, y: 7 * CELL }
  await clickAt(page, mid)
  const selected = await ev(page, (s) => s.selection.items as { kind: string; id: string }[])
  expect(selected).toHaveLength(1)
  expect(selected[0]).toMatchObject({ kind: 'walls', id: 'h10_7' })

  // drag it down by 1.5 cells in ~20 real mouse steps
  await moveTo(page, mid, { steps: 2 })
  await page.mouse.down()
  const start = await toPage(page, mid)
  const end = await toPage(page, { x: mid.x, y: mid.y + CELL * 1.5 })
  const drag = await measureFrames(page, async () => {
    for (let i = 1; i <= 20; i++) {
      await page.mouse.move(start.x + ((end.x - start.x) * i) / 20, start.y + ((end.y - start.y) * i) / 20)
      await frames(page, 1)
    }
  })
  await page.mouse.up()
  const moved = await ev(page, (s) => {
    const w = s.document.walls['h10_7']
    return s.document.nodes[w.a].y as number
  })
  expect(moved).toBeGreaterThan(7 * CELL + 1000) // the wall really moved
  console.log(`drag: frames=${drag.n} median=${drag.median.toFixed(1)}ms p95=${drag.p95.toFixed(1)}ms max=${drag.max.toFixed(1)}ms`)
  testInfo.annotations.push({ type: 'drag-frame-ms', description: `median ${drag.median.toFixed(1)}, p95 ${drag.p95.toFixed(1)}, max ${drag.max.toFixed(1)}` })
  expect(drag.median).toBeLessThan(50)

  // wheel zoom around the canvas centre
  const centre = await toPage(page, { x: (COLS * CELL) / 2, y: (ROWS * CELL) / 2 })
  await page.mouse.move(centre.x, centre.y)
  const zoom = await measureFrames(page, async () => {
    for (let i = 0; i < 20; i++) {
      await page.mouse.wheel(0, i < 10 ? -120 : 120)
      await frames(page, 1)
    }
  })
  console.log(`zoom: frames=${zoom.n} median=${zoom.median.toFixed(1)}ms p95=${zoom.p95.toFixed(1)}ms max=${zoom.max.toFixed(1)}ms`)
  testInfo.annotations.push({ type: 'zoom-frame-ms', description: `median ${zoom.median.toFixed(1)}, p95 ${zoom.p95.toFixed(1)}, max ${zoom.max.toFixed(1)}` })
  expect(zoom.median).toBeLessThan(50)
})
