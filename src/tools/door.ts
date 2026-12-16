import { stateOf, wallCategory } from '../model/sheets'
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
import { openingHeight, openingSill } from '../model/defaults'
import { pointInPolygon } from '../geometry/polygon'
import { pathOfWall, pathPoint } from '../geometry/arc'
import { wallLength } from '../model/ops'

/**
 * Shared placement tool for doors, windows and niches. Hover a wall to see a ghost centred on the cursor
 * projection (snaps to wall midpoint, else whole 10 mm). Door swings to the cursor's side of the
 * wall; hinge is on the wall-start side by default, Shift (or F) flips it. A window's room side is
 * the side facing a room (else the cursor's side); a niche is cut into the cursor's side. Size and
 * type come from the tool options bar (tools.openingPresets); typing a width + Enter sets the width.
 */
export function createOpeningTool(ctx: ToolContext, kind: OpeningKind): ToolInstance {
  const preset = () => ctx.tools.openingPresets[kind]
  let hinge: 'start' | 'end' = 'start'
  /** Swing side flipped against the cursor's side (Space cycles hinge and side). */
  let flipSide = false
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
    // only walls drawn on this sheet, and not zone lines
    const host = g.walls[hit.wallId]
    if (host.type === 'zone' || stateOf(ctx.doc.view, wallCategory(host)) === 'hide') return null
    const L = wallLength(g, g.walls[hit.wallId])
    const p = preset()
    const width = p.width
    const raw = snapOffset(hit.along, L, ctx.view.px(10))
    const off = resolveOffset(ctx.doc.openings, hit.wallId, clampOffset(raw, width, L), width, L)
    if (off === null) return null
    const o: Opening = {
      id: '',
      kind,
      wallId: hit.wallId,
      offset: off,
      width,
      hinge: effHinge(),
      side: (sideOfWall(g, hit.wallId, cur) * (flipSide ? -1 : 1)) as 1 | -1,
    }
    // store only what differs from the defaults
    if (p.height !== openingHeight({ kind })) o.height = p.height
    if (kind !== 'door' && p.sill !== openingSill({ kind })) o.sill = p.sill
    if (kind === 'door' && p.style !== 'single') o.style = p.style
    if (kind === 'window' && p.windowStyle !== 'standard') o.windowStyle = p.windowStyle
    if (kind === 'niche' && p.depth > 0) o.depth = p.depth
    // cut into an existing wall as part of the works (spec DM-7)
    if (ctx.doc.sheet === 'partitions' && host.status !== 'new') o.status = 'new'
    if (kind === 'window') o.side = roomSide(o) ?? o.side
    return o
  }

  /** The side of the wall that faces a room, when exactly one does. */
  function roomSide(o: Opening): 1 | -1 | null {
    const f = openingFrame(ctx.doc.graph, o)
    if (!f) return null
    const probe = (s: number) => add(f.center, scale(f.normal, s * (f.thickness / 2 + 200)))
    const rooms = ctx.doc.detectedRooms
    const inL = rooms.some((r) => pointInPolygon(probe(1), r.innerPolygon))
    const inR = rooms.some((r) => pointInPolygon(probe(-1), r.innerPolygon))
    return inL === inR ? null : inL ? 1 : -1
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
    const path = pathOfWall(g, g.walls[ghost.wallId])!
    const units = ctx.doc.settings.units
    const left = ghost.offset - ghost.width / 2
    const right = f.wallLength - ghost.offset - ghost.width / 2
    const typed = ctx.tools.input
    const along = (d: number) => pathPoint(path, d / f.wallLength)
    o.labels!.push({ at: along(left / 2), text: formatLength(left, units), dy: -16 })
    o.labels!.push({ at: along(ghost.offset + ghost.width / 2 + right / 2), text: formatLength(right, units), dy: -16 })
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
      ctx.doc.transact(kind === 'door' ? 'Add door' : kind === 'window' ? 'Add window' : 'Add niche', (tx) => {
        tx.set('openings', id, { ...g, id })
      })
      refresh()
    },
    onSpaceTap() {
      if (kind !== 'door') return false
      // four swing options in turn: flip the hinge, then the side, then the hinge back, then the side
      if (hinge === 'start' && !flipSide) hinge = 'end'
      else if (hinge === 'end' && !flipSide) flipSide = true
      else if (hinge === 'end' && flipSide) hinge = 'start'
      else flipSide = false
      refresh()
      return true
    },
    onKeyDown(e: KeyboardEvent) {
      queueMicrotask(refresh)
      if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (kind === 'door') hinge = hinge === 'start' ? 'end' : 'start'
        return kind === 'door'
      }
      return false
    },
    acceptsNumeric: () => !!ghost,
    onNumericInput(mm: number) {
      if (mm > 0) preset().width = mm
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
  shortcut: 'D',
  sheets: ['base', 'partitions'],
  icon: 'M5 20V4h8v16M13 4a12 12 0 0 1 6 12',
  hint: 'Click a wall to place a door · side of wall = swing side · Shift or F flips hinge · type width + Enter',
  create: (ctx) => createOpeningTool(ctx, 'door'),
}

export const nicheTool: ToolDef = {
  id: 'niche',
  label: 'Niche',
  shortcut: 'Shift+N',
  sheets: ['base'],
  icon: 'M3 7h18v10H3zM9 17v-5h6v5',
  hint: 'Click a wall face to cut a niche into it · set width, height and depth above · type width + Enter',
  create: (ctx) => createOpeningTool(ctx, 'niche'),
}
