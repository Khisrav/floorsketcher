import type { ToolContext, ToolDef, ToolInstance, ToolPointer, Overlay } from './types'
import type { Vec2, WallType } from '../model/types'
import type { SnapResult } from '../geometry/snap'
import { add, angle, deg, dist, fromAngle, norm, perp, rad, scale, sub } from '../geometry/vec'
import { addWall, newWallProps, type NewWallProps, type PointRef } from '../model/ops'
import { formatLength } from '../model/units'
import { wallStartClearance } from '../model/autodims'

/**
 * Wall tool: click to start, click to add each segment (polyline). Typing a number while
 * drawing sets the exact length along the current direction (e.g. 5400 Enter); "5400<90"
 * sets length and absolute angle. Shift locks to 15° steps. Double-click, Enter or Esc
 * ends the chain; clicking the chain's first node closes it.
 */
export const wallTool: ToolDef = {
  id: 'wall',
  label: 'Wall',
  shortcut: 'W',
  sheets: ['base', 'partitions'],
  icon: 'M3 7h18v4H3zM3 15h10v4H3z',
  hint: 'Click to start a wall · type a length + Enter (Tab for the angle) · Shift = 15° steps · Esc to finish',
  create: (ctx) => createWallTool(ctx),
}

/** Balcony parapet (spec 6.1): a low wall that closes a balcony room and can take openings. */
export const parapetTool: ToolDef = {
  id: 'parapet',
  label: 'Balcony parapet',
  shortcut: 'Shift+W',
  sheets: ['base'],
  icon: 'M3 14h18v4H3zM6 14V9M10 14V9M14 14V9M18 14V9M4 9h16',
  hint: 'Click to start a balcony parapet (1000 mm high) · type a length + Enter · Esc to finish',
  create: (ctx) => createWallTool(ctx, 'parapet'),
}

/** Partition (spec 7.1): a new wall of the chosen partition material, thickness and height. */
export const partitionTool: ToolDef = {
  id: 'partition',
  label: 'Partition',
  shortcut: 'P',
  sheets: ['partitions'],
  icon: 'M4 6h16v3H4zM4 15h16v3H4zM8 9v6M16 9v6',
  hint: 'Click to start a partition · material and thickness above · type a length + Enter (Tab for the angle) · Esc to finish',
  create: (ctx) =>
    createWallTool(ctx, 'partition', () => {
      const p = ctx.tools.partitionPresets
      return { thickness: p.thickness, type: 'partition', status: 'new', material: p.material, ...(p.height > 0 ? { height: p.height } : {}) }
    }),
}

/**
 * Zone (Зонировать помещение, spec 7.4): a line from wall to wall dividing a room into named areas
 * without building a wall. Each part is a room of its own; the line is not a wall in quantities.
 */
export const zoneTool: ToolDef = {
  id: 'zone',
  label: 'Zone',
  shortcut: 'Z',
  sheets: ['partitions'],
  icon: 'M4 4h16v16H4zM12 4v16',
  hint: 'Click a wall, then the opposite wall, to divide the room into zones · Esc to finish',
  create: (ctx) => createWallTool(ctx, 'zone', () => ({ thickness: 1, type: 'zone', status: 'new' })),
}

function createWallTool(ctx: ToolContext, type?: WallType, custom?: () => NewWallProps): ToolInstance {
  {
    let start: PointRef | null = null
    let chainFirstNode: string | null = null
    let lastCursor: Vec2 | null = null
    let lastSnap: SnapResult | null = null
    let lastClickTime = 0
    let lastClickPos = { x: -1e9, y: -1e9 }

    const props = () => custom?.() ?? newWallProps(ctx.doc, type)

    function refFromSnap(r: SnapResult): PointRef {
      return { point: r.point, nodeId: r.nodeId, wallId: r.kind === 'endpoint' ? undefined : r.wallId }
    }

    function preview(end: Vec2 | null) {
      const o: Overlay = { lines: [], polys: [], labels: [], points: [] }
      if (start && end && dist(start.point, end) > 0.5) {
        const t = props().thickness
        const d = norm(sub(end, start.point))
        const n = scale(perp(d), t / 2)
        o.polys!.push({
          points: [add(start.point, n), add(end, n), sub(end, n), sub(start.point, n)],
          kind: 'wall',
          closed: true,
        })
        o.lines!.push({ a: start.point, b: end, kind: 'preview' })
        const L = dist(start.point, end)
        let a = -deg(angle(sub(end, start.point))) // show math-style angle (y up)
        if (a < 0) a += 360
        const units = ctx.doc.settings.units
        const text = ctx.tools.input
          ? `${ctx.tools.input}▌`
          : `${formatLength(L, units)} ${units}  ${a.toFixed(1).replace(/\.0$/, '')}°`
        o.labels!.push({
          at: { x: (start.point.x + end.x) / 2, y: (start.point.y + end.y) / 2 },
          text,
          dy: -18,
          kind: ctx.tools.input ? 'input' : 'accent',
        })
      }
      if (start) o.points!.push(start.point)
      else if (end) {
        // before the first click: distances to the nearest walls, to place the start exactly
        const units = ctx.doc.settings.units
        for (const c of wallStartClearance(end, lastCursor ?? end, ctx.doc.graph, ctx.doc.outlines)) {
          const L = dist(c.from, c.to)
          if (L < 1) continue
          o.lines!.push({ a: c.from, b: c.to, kind: 'measure' })
          o.labels!.push({ at: scale(add(c.from, c.to), 0.5), text: formatLength(L, units) })
        }
      }
      if (lastSnap?.guide) o.lines!.push({ ...lastSnap.guide, kind: 'guide' })
      ctx.tools.setOverlay(o)
    }

    function commitSegment(end: PointRef) {
      if (!start) {
        start = end
        return
      }
      if (dist(start.point, end.point) < 1) return
      const doc = ctx.doc
      const tx = doc.begin('Draw wall')
      const endNode = addWall(tx, doc.graph, start, end, props(), doc.openings)
      const startNode = start.nodeId ?? findStartNode(start.point)
      tx.commit()
      if (!chainFirstNode) chainFirstNode = startNode
      if (!endNode) return
      // closing the loop finishes the chain
      if (endNode === chainFirstNode) {
        finish()
        return
      }
      const n = doc.nodes[endNode]
      start = { point: { x: n.x, y: n.y }, nodeId: endNode }
    }

    function findStartNode(p: Vec2): string | null {
      for (const n of Object.values(ctx.doc.nodes)) if (dist(n, p) < 0.5) return n.id
      return null
    }

    function finish() {
      start = null
      chainFirstNode = null
      ctx.tools.input = ''
      ctx.tools.hint = wallTool.hint!
      preview(null)
    }

    function snapAt(p: Vec2, shift: boolean) {
      lastSnap = ctx.snap(p, { from: start?.point ?? null, angleLock: shift && !!start })
      return lastSnap
    }

    return {
      cursor: 'crosshair',
      activate() {
        ctx.sel.clear()
      },
      onPointerDown(e: ToolPointer) {
        if (e.button === 2) {
          finish()
          return
        }
        if (e.button !== 0) return
        const now = performance.now()
        // double-click = second click within 300 ms at (nearly) the same screen spot
        const dbl = now - lastClickTime < 300 && Math.hypot(e.screen.x - lastClickPos.x, e.screen.y - lastClickPos.y) < 5
        lastClickTime = now
        lastClickPos = e.screen
        if (dbl && start) {
          finish()
          return
        }
        const r = snapAt(e.world, e.shift)
        // if the user has typed a length, a click uses it along the cursor direction
        if (start && ctx.tools.input) return
        commitSegment(refFromSnap(r))
        if (start) ctx.tools.hint = 'Click next point · type length + Enter · Enter/Esc/double-click to finish'
        preview(r.point)
      },
      onPointerMove(e: ToolPointer) {
        lastCursor = e.world
        const r = snapAt(e.world, e.shift)
        preview(r.point)
      },
      acceptsNumeric: () => !!start,
      onNumericInput(mm: number, raw: string) {
        if (!start || mm <= 0) return
        let dir: Vec2
        const angPart = raw.split('<')[1]
        if (angPart !== undefined && angPart.trim() !== '' && !isNaN(parseFloat(angPart))) {
          dir = fromAngle(-rad(parseFloat(angPart))) // math-style angle (y up)
        } else {
          const target = lastSnap?.point ?? lastCursor
          if (!target || dist(target, start.point) < 1e-6) dir = { x: 1, y: 0 }
          else dir = norm(sub(target, start.point))
        }
        const end = add(start.point, scale(dir, mm))
        lastClickTime = 0 // a typed segment breaks any pending double-click
        commitSegment({ point: end })
        preview(end)
      },
      onConfirm() {
        if (start) finish()
      },
      onCancel() {
        const busy = !!start
        finish()
        return busy
      },
      deactivate() {
        finish()
        ctx.tools.clearOverlay()
      },
      onKeyDown() {
        // keep preview label in sync with typed input
        queueMicrotask(() => preview(lastSnap?.point ?? lastCursor))
        return false
      },
    }
  }
}
