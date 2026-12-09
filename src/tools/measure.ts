import type { Overlay, ToolContext, ToolDef, ToolInstance, ToolPointer } from './types'
import type { Vec2 } from '../model/types'
import { deg, dist } from '../geometry/vec'
import { pointInPolygon } from '../geometry/polygon'
import { formatArea, formatLength } from '../model/units'

const HINT = 'Click points to measure (chain = total) · drag also works · Enter/double-click to finish · Esc to reset'

/** Measure tool: creates no entities; shows length, Δx, Δy and angle in the overlay. */
export const measureTool: ToolDef = {
  id: 'measure',
  label: 'Measure',
  shortcut: 'm',
  icon: 'M3 17l14-14 4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2',
  hint: HINT,
  create(ctx: ToolContext): ToolInstance {
    let pts: Vec2[] = []
    let frozen = false
    let downScreen: Vec2 | null = null
    let startedByDown = false

    const fmt = (v: number) => formatLength(v, ctx.doc.settings.units)
    const unit = () => ctx.doc.settings.units

    function angleOf(a: Vec2, b: Vec2) {
      let d = -deg(Math.atan2(b.y - a.y, b.x - a.x))
      if (d < 0) d += 360
      return d
    }

    function draw(cursor: Vec2 | null) {
      const o: Overlay = { lines: [], labels: [], points: [...pts] }
      const all = cursor && !frozen ? [...pts, cursor] : pts
      let total = 0
      for (let i = 0; i + 1 < all.length; i++) {
        const a = all[i], b = all[i + 1]
        const L = dist(a, b)
        total += L
        o.lines!.push({ a, b, kind: 'measure' })
        const live = i === all.length - 2 && !!cursor && !frozen
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        if (L < 0.5) continue
        const ang = angleOf(a, b).toFixed(1).replace(/\.0$/, '')
        o.labels!.push({
          at: mid,
          text: live
            ? `${fmt(L)} ${unit()}  Δx ${fmt(b.x - a.x)}  Δy ${fmt(-(b.y - a.y))}  ${ang}°`
            : fmt(L),
          dy: -18,
          kind: 'accent',
        })
      }
      if (all.length > 2) {
        const last = all[all.length - 1]
        o.labels!.push({ at: last, text: `Total ${fmt(total)} ${unit()}`, dx: 0, dy: 22, kind: 'default' })
      }
      if (!pts.length && cursor && !frozen) {
        const room = ctx.doc.detectedRooms.find((r) => pointInPolygon(cursor, r.innerPolygon))
        if (room) o.labels!.push({ at: cursor, text: formatArea(room.area), dy: 26, kind: 'default' })
      }
      ctx.tools.setOverlay(o)
    }

    function reset() {
      pts = []
      frozen = false
      ctx.tools.setOverlay({})
    }

    function add(p: Vec2) {
      if (frozen) {
        pts = []
        frozen = false
      }
      if (pts.length && dist(pts[pts.length - 1], p) < 1) return
      pts = [...pts, p]
    }

    return {
      cursor: 'crosshair',
      activate() {
        ctx.sel.clear()
      },
      onPointerDown(e: ToolPointer) {
        if (e.button === 2) {
          reset()
          return
        }
        if (e.button !== 0) return
        if (e.detail >= 2 && pts.length > 1) {
          frozen = true
          draw(null)
          return
        }
        const r = ctx.snap(e.world, { from: frozen ? null : (pts[pts.length - 1] ?? null) })
        startedByDown = pts.length === 0 || frozen
        downScreen = e.screen
        add(r.point)
        ctx.tools.hint = 'Click next point · Enter to finish · Esc to reset'
        draw(r.point)
      },
      onPointerMove(e: ToolPointer) {
        const r = ctx.snap(e.world, { from: frozen ? null : (pts[pts.length - 1] ?? null) })
        draw(r.point)
      },
      onPointerUp(e: ToolPointer) {
        // drag: release far from the press point acts as the second click
        if (downScreen && startedByDown && pts.length === 1 && Math.hypot(e.screen.x - downScreen.x, e.screen.y - downScreen.y) > 4) {
          const r = ctx.snap(e.world, { from: pts[0] })
          add(r.point)
          draw(r.point)
        }
        downScreen = null
      },
      onConfirm() {
        if (pts.length) {
          frozen = true
          draw(null)
        }
      },
      onCancel() {
        const busy = pts.length > 0
        reset()
        ctx.tools.hint = HINT
        return busy
      },
      deactivate() {
        reset()
        ctx.tools.clearOverlay()
      },
    }
  },
}
