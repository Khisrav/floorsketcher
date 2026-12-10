import type { ToolContext, ToolDef, ToolInstance, ToolPointer, Overlay } from './types'
import type { Vec2 } from '../model/types'
import type { SnapResult } from '../geometry/snap'
import { add, dist, norm, scale, sub } from '../geometry/vec'
import { polygonArea } from '../geometry/polygon'
import { newId } from '../model/ids'
import { formatLength, formatArea } from '../model/units'
import { nextRoomName } from '../model/rooms'

const HINT = 'Click points · type a length + Enter · Shift = 45° lock · click first point / Enter / double-click to close · Backspace = undo point'

/**
 * Room (polygon) tool. Click points (Shift locks angle), type the next edge length along the cursor
 * direction, close by clicking the first point, Enter or double-click (>= 3 points). Backspace removes
 * the last point, Esc cancels. Creates a manual Room.
 */
export const roomPolyTool: ToolDef = {
  id: 'room-poly',
  label: 'Room (polygon)',
  shortcut: undefined,
  icon: 'M4 18l3-12 10 2 3 10z',
  hint: HINT,
  create(ctx: ToolContext): ToolInstance {
    let pts: Vec2[] = []
    let cursor: Vec2 | null = null
    let lastSnap: SnapResult | null = null
    let lastClick = 0
    let lastClickPos = { x: -1e9, y: -1e9 }

    const closeTol = () => 10 / Math.max(ctx.view.zoom, 1e-6)

    function snapAt(p: Vec2, shift: boolean) {
      const last = pts[pts.length - 1] ?? null
      lastSnap = ctx.snap(p, { from: last, angleLock: shift && !!last, trackPoints: pts })
      cursor = lastSnap.point
      if (pts.length >= 3 && dist(cursor, pts[0]!) < closeTol()) cursor = pts[0]!
      return cursor
    }

    function preview() {
      const o: Overlay = { lines: [], polys: [], labels: [], points: [...pts] }
      if (pts.length) {
        const live = cursor ? [...pts, cursor] : pts
        o.polys!.push({ points: live, kind: 'preview', closed: pts.length >= 2 })
        const last = pts[pts.length - 1]!
        if (cursor && dist(last, cursor) > 0.5) {
          const u = ctx.doc.settings.units
          o.labels!.push({
            at: { x: (last.x + cursor.x) / 2, y: (last.y + cursor.y) / 2 },
            text: ctx.tools.input ? `${ctx.tools.input}▌` : `${formatLength(dist(last, cursor), u)} ${u}`,
            dy: -16,
            kind: ctx.tools.input ? 'input' : 'accent',
          })
        }
        if (pts.length >= 2 && cursor) {
          const poly = [...pts, cursor]
          const c = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, y: s.y + p.y / poly.length }), { x: 0, y: 0 })
          o.labels!.push({ at: c, text: formatArea(polygonArea(poly)), kind: 'default' })
        }
      }
      if (lastSnap?.guide) o.lines!.push({ ...lastSnap.guide, kind: 'guide' })
      ctx.tools.setOverlay(o)
    }

    function reset() {
      pts = []
      ctx.tools.input = ''
      ctx.tools.hint = HINT
      preview()
    }

    function close() {
      // drop consecutive duplicates
      const clean = pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]!) > 0.5)
      if (clean.length > 1 && dist(clean[0]!, clean[clean.length - 1]!) < 0.5) clean.pop()
      if (clean.length < 3 || polygonArea(clean) < 1) return false
      const doc = ctx.doc
      const id = newId('r')
      const name = nextRoomName([
        ...Object.values(doc.rooms).map((r) => r.name),
        ...Object.values(doc.roomMeta).map((m) => m.name),
      ])
      doc.transact('Draw room', (tx) => tx.set('rooms', id, { id, name, points: clean }))
      ctx.sel.set([{ kind: 'rooms', id }])
      reset()
      return true
    }

    return {
      cursor: 'crosshair',
      activate() {
        ctx.sel.clear()
        ctx.tools.hint = HINT
      },
      onPointerDown(e: ToolPointer) {
        if (e.button === 2) return reset()
        if (e.button !== 0) return
        const now = performance.now()
        const dbl = now - lastClick < 300 && Math.hypot(e.screen.x - lastClickPos.x, e.screen.y - lastClickPos.y) < 5
        lastClick = now
        lastClickPos = e.screen
        if (dbl && pts.length >= 3) {
          close()
          return
        }
        const p = snapAt(e.world, e.shift)
        if (pts.length >= 3 && dist(p, pts[0]!) < closeTol()) {
          close()
          return
        }
        if (ctx.tools.input) return
        if (pts.length && dist(p, pts[pts.length - 1]!) < 1) return
        pts = [...pts, p]
        preview()
      },
      onPointerMove(e: ToolPointer) {
        snapAt(e.world, e.shift)
        preview()
      },
      acceptsNumeric: () => pts.length > 0,
      onNumericInput(mm: number) {
        if (!pts.length || mm <= 0) return
        const last = pts[pts.length - 1]!
        const t = cursor ?? { x: last.x + 1, y: last.y }
        const d = dist(t, last) < 1e-6 ? { x: 1, y: 0 } : norm(sub(t, last))
        pts = [...pts, add(last, scale(d, mm))]
        preview()
      },
      onConfirm() {
        if (pts.length >= 3) close()
      },
      onCancel() {
        const busy = pts.length > 0
        reset()
        return busy
      },
      deactivate() {
        reset()
        ctx.tools.clearOverlay()
      },
      onKeyDown(e: KeyboardEvent) {
        if (e.key === 'Backspace' && !ctx.tools.input && pts.length) {
          pts = pts.slice(0, -1)
          preview()
          return true
        }
        queueMicrotask(preview)
        return false
      },
    }
  },
}
