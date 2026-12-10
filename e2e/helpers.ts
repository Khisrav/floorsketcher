import { expect, type Page } from '@playwright/test'

export interface P {
  x: number
  y: number
}

/** Pinia stores as seen from inside the page (untyped on purpose: tests only use them for setup/assertions). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Stores = Record<'document' | 'view' | 'selection' | 'tool' | 'history', any>

const GET_STORES = `(() => {
  const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia
  const g = (n) => pinia._s.get(n)
  return { document: g('document'), view: g('view'), selection: g('selection'), tool: g('tool'), history: g('history') }
})()`

/**
 * Run `fn(stores, arg)` inside the page. `fn` is serialised, so it must be self-contained
 * (no closures over test variables: pass them through `arg`).
 */
export async function ev<R, A = undefined>(page: Page, fn: (s: Stores, arg: A) => R, arg?: A): Promise<Awaited<R>> {
  return page.evaluate(
    ([src, a, getStores]) => {
      const stores = (0, eval)(getStores as string)
      return (0, eval)(`(${src})`)(stores, a)
    },
    [fn.toString(), arg, GET_STORES] as [string, A | undefined, string],
  ) as Promise<Awaited<R>>
}

/** Open the app with an empty, fully restored document at the default view (zoom 0.08, origin centred). */
export async function openApp(page: Page) {
  await page.goto('/')
  await page.waitForSelector('main svg')
  await waitReady(page)
}

export async function waitReady(page: Page) {
  // restore() replaces projectId and then fits the view in a rAF
  await page.waitForFunction(
    (getStores) => {
      try {
        const s = (0, eval)(getStores)
        return s.document.projectId !== 'default' && s.view.size.width > 100
      } catch {
        return false
      }
    },
    GET_STORES,
  )
  await frames(page, 3)
}

/** Replace the document with an empty one (setup shortcut). */
export async function clearDocument(page: Page) {
  await ev(page, (s) => {
    const snap = s.document.snapshot()
    for (const c of ['nodes', 'walls', 'rooms', 'roomMeta', 'openings', 'dimensions', 'texts', 'blocks']) snap[c] = {}
    s.document.load(snap, s.document.projectId)
    s.selection.clear()
  })
}

/** Wait for `n` animation frames. */
export async function frames(page: Page, n = 2) {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let i = 0
        const step = () => (++i >= count ? resolve() : requestAnimationFrame(step))
        requestAnimationFrame(step)
      }),
    n,
  )
}

/** World (mm) -> page pixels. */
export async function toPage(page: Page, p: P): Promise<P> {
  return page.evaluate(
    ([pt, getStores]) => {
      const s = (0, eval)(getStores as string)
      const r = document.querySelector('main svg')!.getBoundingClientRect()
      const q = s.view.toScreen(pt)
      return { x: r.left + q.x, y: r.top + q.y }
    },
    [p, GET_STORES] as [P, string],
  )
}

/** Page pixels -> world (mm). */
export async function toWorld(page: Page, p: P): Promise<P> {
  return page.evaluate(
    ([pt, getStores]) => {
      const s = (0, eval)(getStores as string)
      const r = document.querySelector('main svg')!.getBoundingClientRect()
      return s.view.toWorld({ x: (pt as P).x - r.left, y: (pt as P).y - r.top })
    },
    [p, GET_STORES] as [P, string],
  )
}

export async function moveTo(page: Page, w: P, opts: { steps?: number } = {}) {
  const q = await toPage(page, w)
  await page.mouse.move(q.x, q.y, { steps: opts.steps ?? 3 })
}

export async function clickAt(page: Page, w: P, opts: { delay?: number; clickCount?: number } = {}) {
  await moveTo(page, w, { steps: 2 })
  await page.mouse.down({ clickCount: opts.clickCount ?? 1 })
  if (opts.delay) await page.waitForTimeout(opts.delay)
  await page.mouse.up({ clickCount: opts.clickCount ?? 1 })
}

export async function dragBetween(page: Page, from: P, to: P, steps = 12) {
  await moveTo(page, from, { steps: 2 })
  await page.mouse.down()
  const b = await toPage(page, to)
  await page.mouse.move(b.x, b.y, { steps })
  await page.mouse.up()
}

/** Type a length (e.g. "5400", "3.2m") into the dynamic-input buffer and confirm with Enter. */
export async function typeLength(page: Page, text: string) {
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
}

export async function pressTool(page: Page, key: string) {
  await page.keyboard.press(key)
}

// ---- assertions / reads ----

export const counts = (page: Page) =>
  ev(page, (s) => ({
    walls: Object.keys(s.document.walls).length,
    nodes: Object.keys(s.document.nodes).length,
    rooms: s.document.detectedRooms.length,
    openings: Object.keys(s.document.openings).length,
    blocks: Object.keys(s.document.blocks).length,
    dimensions: Object.keys(s.document.dimensions).length,
  }))

export const activeTool = (page: Page) => ev(page, (s) => s.tool.active as string)

export const roomAreas = (page: Page) =>
  ev(page, (s) => (s.document.detectedRooms as { area: number }[]).map((r) => r.area).sort((a, b) => a - b))

export const defaultThickness = (page: Page) => ev(page, (s) => s.document.settings.defaultWallThickness as number)

/** Walls as {id, a:{x,y}, b:{x,y}, len}. */
export const wallList = (page: Page) =>
  ev(page, (s) =>
    Object.values(s.document.walls as Record<string, { id: string; a: string; b: string }>).map((w) => {
      const a = s.document.nodes[w.a]
      const b = s.document.nodes[w.b]
      return { id: w.id, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, len: Math.hypot(b.x - a.x, b.y - a.y) }
    }),
  )

/** Overlay is empty: no polygons, labels, lines, arcs, points or box. */
export const overlayIsEmpty = (page: Page) =>
  ev(page, (s) => {
    const o = s.tool.overlay
    return !(o.polys?.length || o.labels?.length || o.lines?.length || o.arcs?.length || o.points?.length || o.box)
  })

export function mm2ToM2(a: number) {
  return a / 1e6
}

/** Draw a closed rectangle with the wall tool using typed lengths (W, click, 4 segments). Ends in Select. */
export async function drawRectangle(page: Page, cx: number, cy: number, w: number, h: number) {
  const x0 = cx - w / 2
  const y0 = cy - h / 2
  await page.keyboard.press('w')
  await clickAt(page, { x: x0, y: y0 })
  await moveTo(page, { x: x0 + w / 2, y: y0 })
  await typeLength(page, String(w))
  await moveTo(page, { x: x0 + w, y: y0 + h / 2 })
  await typeLength(page, String(h))
  await moveTo(page, { x: x0 + w / 2, y: y0 + h })
  await typeLength(page, String(w))
  await clickAt(page, { x: x0, y: y0 })
  await expect.poll(() => counts(page).then((c) => c.walls)).toBe(4)
  await page.keyboard.press('Escape')
  await expect.poll(() => activeTool(page)).toBe('select')
}
