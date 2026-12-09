import type { Overlay, ToolContext, ToolDef, ToolInstance, ToolPointer } from './types'
import type { Opening, OpeningKind, Vec2 } from '../model/types'
import { hitWallSegment } from '../geometry/walls'
import { add, scale } from '../geometry/vec'
import {
  clampOffset,
  openingFrame,
  openingSymbol,
  resolveOffset,
  sideOfWall,
  snapOffset,
} from '../model/openings'
import { newId } from '../model/ids'
import { formatLength } from '../model/units'

/**
 * Shared placement tool for doors and windows. Hover a wall to see a ghost centred on the cursor
 * projection (snaps to wall midpoint, else whole 10 mm). Door swings to the cursor's side of the
 * wall; hinge is on the wall-start side by default, Shift (or F) flips it. Type a width + Enter.
 */
export function createOpeningTool(ctx: ToolContext, kind: OpeningKind): ToolInstance {
  let width = kind === 'door' ? 900 : 1200
  let hinge: 'start' | 'end' = 'start'
  let cur: Vec2 | null = null
  let ghost: Opening | null = null

  const effHinge = () => (ctx.view.shiftHeld ? (hinge === 'start' ? 'end' : 'start') : hinge)

  function compute(): Opening | null {
    if (!cur) return null
    const g = ctx.doc.graph
    let maxT = 0
    for (const id in g.walls) maxT = Math.max(maxT, g.walls[id].thickness)
    const tol = Math.max(maxT / 2, ctx.view.px(12))
    const hit = hitWallSegment(g, cur, tol)
    if (!hit) return null
    const L = Math.hypot(
      g.nodes[g.walls[hit.wallId].b].x - g.nodes[g.walls[hit.wallId].a].x,
      g.nodes[g.walls[hit.wallId].b].y - g.nodes[g.walls[hit.wallId].a].y,
    )
    const raw = snapOffset(hit.along, L, ctx.view.px(10))
    const off = resolveOffset(ctx.doc.openings, hit.wallId, clampOffset(raw, width, L), width, L)
    if (off === null) return null
    return {
      id: '',
      kind,
      wallId: hit.wallId,
      offset: off,
      width,
      hinge: effHinge(),
      side: sideOfWall(g, hit.wallId, cur),
    }
  }

  function refresh() {
    ghost = compute()
    if (!ghost) {
      ctx.tools.clearOverlay()
      return
    }
    const g = ctx.doc.graph
    const sym = openingSymbol(g, ghost)!
    const f = openingFrame(g, ghost)!
    const o: Overlay = { polys: [{ points: sym.cut, kind: 'ghost', closed: true }], lines: [], arcs: sym.arcs, labels: [] }
    for (const l of sym.lines) o.lines!.push({ a: l.a, b: l.b, kind: 'preview' })
    const w = g.walls[ghost.wallId]
    const a = g.nodes[w.a]
    const units = ctx.doc.settings.units
    const left = ghost.offset - ghost.width / 2
    const right = f.wallLength - ghost.offset - ghost.width / 2
    const typed = ctx.tools.input
    o.labels!.push({ at: add(a, scale(f.dir, left / 2)), text: formatLength(left, units), dy: -16 })
    o.labels!.push({ at: add(a, scale(f.dir, ghost.offset + ghost.width / 2 + right / 2)), text: formatLength(right, units), dy: -16 })
    o.labels!.push({
      at: f.center,
      text: typed ? `${typed}▌` : formatLength(ghost.width, units),
      dy: 18,
      kind: typed ? 'input' : 'accent',
    })
    ctx.tools.setOverlay(o)
  }

  return {
    cursor: 'crosshair',
    activate() {
      ctx.sel.clear()
    },
    onPointerMove(e: ToolPointer) {
      cur = e.world
      refresh()
    },
    onPointerDown(e: ToolPointer) {
      if (e.button !== 0) return
      cur = e.world
      const g = compute()
      if (!g) return
      const id = newId('o')
      ctx.doc.transact(kind === 'door' ? 'Add door' : 'Add window', (tx) => {
        tx.set('openings', id, { ...g, id })
      })
      refresh()
    },
    onKeyDown(e: KeyboardEvent) {
      queueMicrotask(refresh)
      if (e.key === 'f' || e.key === 'F') {
        if (kind === 'door') hinge = hinge === 'start' ? 'end' : 'start'
        return kind === 'door'
      }
      return false
    },
    acceptsNumeric: () => !!ghost,
    onNumericInput(mm: number) {
      if (mm > 0) width = mm
      ctx.tools.input = ''
      refresh()
    },
    deactivate() {
      ghost = null
      ctx.tools.clearOverlay()
    },
  }
}

export const doorTool: ToolDef = {
  id: 'door',
  label: 'Door',
  shortcut: 'd',
  icon: 'M5 20V4h8v16M13 4a12 12 0 0 1 6 12',
  hint: 'Click a wall to place a door · side of wall = swing side · Shift or F flips hinge · type width + Enter',
  create: (ctx) => createOpeningTool(ctx, 'door'),
}
