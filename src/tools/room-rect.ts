import type { ToolContext, ToolDef, ToolInstance, ToolPointer, Overlay } from './types'
import type { Vec2 } from '../model/types'
import type { SnapResult } from '../geometry/snap'
import { addWall } from '../model/ops'
import { newId } from '../model/ids'
import { formatLength, formatArea } from '../model/units'
import { WALL_THICKNESS } from '../model/defaults'
import { nextRoomName } from '../model/rooms'

const HINT = 'Drag or click two corners · type width Enter, height Enter · hold Alt to finish as 4 walls'
const HINT_2 = 'Click opposite corner · type width + Enter, then height + Enter · Alt = create 4 walls'

/**
 * Room (rectangle) tool. Click-drag or click-click two corners. After the first corner, the first
 * typed number (+ Enter) fixes the width (along the cursor's x side), the second the height.
 * Creates a manual Room polygon; with Alt held when finishing, 4 wall centre-lines are created instead.
 */
export const roomRectTool: ToolDef = {
  id: 'room-rect',
  label: 'Room (rectangle)',
  shortcut: 'r',
  icon: 'M4 5h16v14H4z',
  hint: HINT,
  create(ctx: ToolContext): ToolInstance {
    let first: Vec2 | null = null
    let downScreen: Vec2 | null = null
    let dragging = false
    let typedW: number | null = null
    let typedH: number | null = null
    let cursor: Vec2 | null = null
    let lastSnap: SnapResult | null = null
    let alt = false

    function corner(): Vec2 | null {
      if (!first || !cursor) return null
      const sx = cursor.x >= first.x ? 1 : -1
      const sy = cursor.y >= first.y ? 1 : -1
      return {
        x: first.x + sx * (typedW ?? Math.abs(cursor.x - first.x)),
        y: first.y + sy * (typedH ?? Math.abs(cursor.y - first.y)),
      }
    }

    function rectPoints(c: Vec2): Vec2[] {
      const a = first!
      return [a, { x: c.x, y: a.y }, c, { x: a.x, y: c.y }]
    }

    function preview() {
      const o: Overlay = { lines: [], polys: [], labels: [], points: [] }
      const c = corner()
      if (first && c) {
        const w = Math.abs(c.x - first.x)
        const h = Math.abs(c.y - first.y)
        const u = ctx.doc.settings.units
        o.polys!.push({ points: rectPoints(c), kind: 'preview', closed: true })
        const pending = typedW === null ? 'width' : 'height'
        const inp = ctx.tools.input
        const mid = { x: (first.x + c.x) / 2, y: (first.y + c.y) / 2 }
        o.labels!.push({
          at: { x: mid.x, y: first.y },
          text: inp && pending === 'width' ? `${inp}▌` : formatLength(w, u),
          dy: first.y <= c.y ? -16 : 16,
          kind: inp && pending === 'width' ? 'input' : 'accent',
        })
        o.labels!.push({
          at: { x: c.x, y: mid.y },
          text: inp && pending === 'height' ? `${inp}▌` : formatLength(h, u),
          dx: c.x >= first.x ? 28 : -28,
          kind: inp && pending === 'height' ? 'input' : 'accent',
        })
        o.labels!.push({ at: mid, text: formatArea(w * h), kind: 'default' })
      }
      if (first) o.points!.push(first)
      if (lastSnap?.guide) o.lines!.push({ ...lastSnap.guide, kind: 'guide' })
      ctx.tools.setOverlay(o)
    }

    function reset() {
      first = null
      downScreen = null
      dragging = false
      typedW = null
      typedH = null
      ctx.tools.input = ''
      ctx.tools.hint = HINT
      preview()
    }

    function commit(useWalls: boolean) {
      const c = corner()
      if (!first || !c) return reset()
      const w = Math.abs(c.x - first.x)
      const h = Math.abs(c.y - first.y)
      if (w < 1 || h < 1) return reset()
      const pts = rectPoints(c)
      const doc = ctx.doc
      if (useWalls) {
        const s = doc.settings
        const props = { thickness: s.defaultWallThickness || WALL_THICKNESS[s.defaultWallType], type: s.defaultWallType, status: s.defaultWallStatus }
        doc.transact('Draw room walls', (tx) => {
          for (let i = 0; i < 4; i++) addWall(tx, doc.graph, { point: pts[i]! }, { point: pts[(i + 1) % 4]! }, props, doc.openings)
        })
      } else {
        const id = newId('r')
        const name = nextRoomName(
          [...Object.values(doc.rooms).map((r) => r.name), ...Object.values(doc.roomMeta).map((m) => m.name)],
        )
        doc.transact('Draw room', (tx) => tx.set('rooms', id, { id, name, points: pts }))
        ctx.sel.set([{ kind: 'rooms', id }])
      }
      reset()
    }

    function snapAt(p: Vec2) {
      lastSnap = ctx.snap(p, {})
      cursor = lastSnap.point
      return lastSnap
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
        alt = e.alt
        const r = snapAt(e.world)
        if (!first) {
          first = r.point
          downScreen = e.screen
          dragging = true
          ctx.tools.hint = HINT_2
          preview()
          return
        }
        commit(e.alt)
      },
      onPointerMove(e: ToolPointer) {
        alt = e.alt
        snapAt(e.world)
        preview()
      },
      onPointerUp(e: ToolPointer) {
        if (!dragging || !first) return
        dragging = false
        alt = e.alt
        // a real drag finishes on release; a plain click waits for the second corner
        if (downScreen && Math.hypot(e.screen.x - downScreen.x, e.screen.y - downScreen.y) > 6) {
          snapAt(e.world)
          commit(e.alt)
        }
      },
      acceptsNumeric: () => !!first,
      onNumericInput(mm: number) {
        if (!first || mm <= 0) return
        if (typedW === null) {
          typedW = mm
          preview()
          return
        }
        typedH = mm
        commit(alt)
      },
      onConfirm() {
        if (first && corner()) commit(alt)
      },
      onCancel() {
        const busy = !!first
        reset()
        return busy
      },
      deactivate() {
        reset()
        ctx.tools.clearOverlay()
      },
      onKeyDown(e: KeyboardEvent) {
        alt = e.altKey
        queueMicrotask(() => first && preview())
        return false
      },
    }
  },
}
