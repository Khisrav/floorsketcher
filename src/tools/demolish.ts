import type { ToolContext, ToolDef, ToolInstance, ToolPointer, Overlay } from './types'
import type { SelRef, Vec2 } from '../model/types'
import { hitWallSegment } from '../geometry/walls'
import { pointInPolygon } from '../geometry/polygon'
import { openingFrame } from '../model/openings'
import { blockCorners } from '../model/blocks'
import { UTILITY_KINDS } from '../model/sheets'
import { formatLength } from '../model/units'
import { dist } from '../geometry/vec'
import { alongWall, canDemolishWall, demolishSection, restoreAll, toggleBlockDemolish, toggleOpeningDemolish, toggleWallDemolish } from '../model/demolish'

const HINT = 'Click a wall, door, window, radiator or riser to demolish it (click again to keep it) · drag along a wall, or type start + Enter and length + Enter, for part of it'

/**
 * Demolish tool (spec 7.3, X). Works on existing objects only: walls (whole or a section), doors and
 * windows (their hole stays) and risers, radiators and panels. Marks are flags; clicking a marked object
 * restores it.
 */
export const demolishTool: ToolDef = {
  id: 'demolish',
  label: 'Demolish',
  shortcut: 'X',
  sheets: ['partitions'],
  icon: 'M5 5l14 14M19 5L5 19M4 12h3M17 12h3',
  hint: HINT,
  create(ctx: ToolContext): ToolInstance {
    let hover: SelRef | null = null
    let cursor: Vec2 | null = null
    /** Section drag along a wall: wall, start (mm from node a), screen start. */
    let drag: { wallId: string; s0: number; s1: number; screen: Vec2 } | null = null
    /** Typed section: start (mm from the wall end nearest the cursor) and which end that is. */
    let typedStart: number | null = null
    let fromEnd = false

    const doc = ctx.doc

    function pick(p: Vec2): SelRef | null {
      const tol = ctx.view.px(8)
      for (const b of Object.values(doc.blocks)) {
        if (!UTILITY_KINDS.has(b.kind)) continue
        if (pointInPolygon(p, blockCorners({ ...b, width: b.width + 2 * tol, depth: b.depth + 2 * tol }))) return { kind: 'blocks', id: b.id }
      }
      for (const o of Object.values(doc.openings)) {
        if (o.status === 'new' || o.kind === 'niche' || doc.walls[o.wallId]?.status === 'new') continue
        const f = openingFrame(doc.graph, o)
        if (f && pointInPolygon(p, f.rect)) return { kind: 'openings', id: o.id }
      }
      let maxT = 0
      for (const id in doc.walls) maxT = Math.max(maxT, doc.walls[id].thickness)
      const hit = hitWallSegment(doc.graph, p, Math.max(maxT / 2, tol))
      if (hit && canDemolishWall(doc, hit.wallId)) return { kind: 'walls', id: hit.wallId }
      return null
    }

    function sectionLabel(wallId: string, lo: number, hi: number, o: Overlay) {
      const w = doc.walls[wallId]
      const a = doc.nodes[w.a]
      const b = doc.nodes[w.b]
      const L = dist(a, b) || 1
      const at = (s: number) => ({ x: a.x + ((b.x - a.x) * s) / L, y: a.y + ((b.y - a.y) * s) / L })
      const u = doc.settings.units
      o.lines!.push({ a: at(lo), b: at(hi), kind: 'accent' })
      o.labels!.push({ at: at((lo + hi) / 2), text: `${formatLength(hi - lo, u)}`, dy: -18, kind: 'accent' })
      if (lo > 1) o.labels!.push({ at: at(lo / 2), text: formatLength(lo, u), dy: 18 })
      if (L - hi > 1) o.labels!.push({ at: at((hi + L) / 2), text: formatLength(L - hi, u), dy: 18 })
    }

    function refresh() {
      const o: Overlay = { lines: [], polys: [], labels: [], points: [] }
      if (drag) sectionLabel(drag.wallId, Math.min(drag.s0, drag.s1), Math.max(drag.s0, drag.s1), o)
      else if (hover) {
        if (hover.kind === 'walls') {
          const ol = doc.outlinesAll.get(hover.id)
          if (ol) o.polys!.push({ points: ol.polygon, kind: 'selection', closed: true })
          const w = doc.walls[hover.id]
          if (cursor && w && !w.sagitta) {
            // the end typed distances are measured from: the one nearer the cursor
            const s = alongWall(doc, hover.id, cursor)
            const L = dist(doc.nodes[w.a], doc.nodes[w.b])
            fromEnd = s > L / 2
            o.points!.push(fromEnd ? doc.nodes[w.b] : doc.nodes[w.a])
            const inp = ctx.tools.input
            if (typedStart !== null || inp) {
              const start = typedStart ?? 0
              o.labels!.push({ at: fromEnd ? doc.nodes[w.b] : doc.nodes[w.a], text: typedStart === null ? `start ${inp}▌` : `start ${formatLength(start, doc.settings.units)} · length ${inp}▌`, dy: -20, kind: 'input' })
            }
          }
        } else if (hover.kind === 'openings') {
          const f = openingFrame(doc.graph, doc.openings[hover.id])
          if (f) o.polys!.push({ points: f.rect, kind: 'selection', closed: true })
        } else if (hover.kind === 'blocks') {
          o.polys!.push({ points: blockCorners(doc.blocks[hover.id]), kind: 'selection', closed: true })
        }
      }
      ctx.tools.setOverlay(o)
    }

    function warnLoadBearing() {
      ctx.tools.notice = 'This wall is load-bearing: demolishing it usually needs approval.'
    }

    function reset() {
      drag = null
      typedStart = null
      ctx.tools.input = ''
      ctx.tools.hint = HINT
    }

    return {
      cursor: 'crosshair',
      activate() {
        ctx.sel.clear()
        reset()
      },
      onPointerMove(e: ToolPointer) {
        cursor = e.world
        if (drag) drag.s1 = alongWall(doc, drag.wallId, e.world)
        else {
          const h = pick(e.world)
          if (h?.kind !== hover?.kind || h?.id !== hover?.id) typedStart = null
          hover = h
        }
        refresh()
      },
      onPointerDown(e: ToolPointer) {
        if (e.button !== 0) return
        const h = pick(e.world)
        hover = h
        if (h?.kind === 'walls' && !doc.walls[h.id].sagitta) {
          const s = alongWall(doc, h.id, e.world)
          drag = { wallId: h.id, s0: s, s1: s, screen: e.screen }
        }
        refresh()
      },
      onPointerUp(e: ToolPointer) {
        const h = hover
        const d = drag
        drag = null
        if (d && Math.hypot(e.screen.x - d.screen.x, e.screen.y - d.screen.y) > 6) {
          const id = demolishSection(doc, d.wallId, d.s0, d.s1)
          if (id && doc.walls[id]?.loadBearing) warnLoadBearing()
        } else if (h?.kind === 'walls') {
          if (toggleWallDemolish(doc, h.id)) warnLoadBearing()
        } else if (h?.kind === 'openings') toggleOpeningDemolish(doc, h.id)
        else if (h?.kind === 'blocks') toggleBlockDemolish(doc, h.id)
        hover = cursor ? pick(cursor) : null
        refresh()
      },
      acceptsNumeric: () => hover?.kind === 'walls' && !doc.walls[hover.id]?.sagitta,
      onNumericInput(mm: number) {
        if (hover?.kind !== 'walls') return
        if (typedStart === null) {
          typedStart = mm
          ctx.tools.hint = 'Type the length of the part to demolish + Enter'
          refresh()
          return
        }
        const w = doc.walls[hover.id]
        const L = dist(doc.nodes[w.a], doc.nodes[w.b])
        const s0 = fromEnd ? L - typedStart - mm : typedStart
        const id = demolishSection(doc, hover.id, s0, s0 + mm)
        if (id && doc.walls[id]?.loadBearing) warnLoadBearing()
        reset()
        hover = cursor ? pick(cursor) : null
        refresh()
      },
      onCancel() {
        const busy = !!drag || typedStart !== null
        reset()
        refresh()
        return busy
      },
      deactivate() {
        reset()
        hover = null
        ctx.tools.clearOverlay()
      },
    }
  },
}

export { restoreAll }
