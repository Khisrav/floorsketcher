import type { Overlay, ToolContext, ToolDef, ToolInstance, ToolPointer } from './types'
import type { Dimension, DimensionKind, Vec2 } from '../model/types'
import type { SnapResult } from '../geometry/snap'
import { add, dist, dot, norm, scale, sub } from '../geometry/vec'
import { dimensionGeometry, dimensionKindFor, dimensionOffsetFor } from '../model/dimensions'
import { formatLength } from '../model/units'
import { newId } from '../model/ids'

type Mode = 'auto' | DimensionKind
const MODES: Mode[] = ['auto', 'aligned', 'horizontal', 'vertical']
const HINT =
  'Click first point · second point · move to place the line · Tab = auto/aligned/horizontal/vertical · type a length + Enter'

/**
 * Dimension tool. Click two points, then click to place the dimension line (kind chosen from the cursor
 * position relative to the points' bbox in "auto" mode; Tab cycles auto/aligned/horizontal/vertical).
 * Afterwards further clicks extend the same chain; Enter/Esc/double-click/right-click ends it.
 */
export const dimensionTool: ToolDef = {
  id: 'dimension',
  label: 'Dimension',
  shortcut: 'I',
  icon: 'M4 8v8M20 8v8M4 12h16M7 10l-3 2 3 2M17 10l3 2-3 2',
  hint: HINT,
  create(ctx: ToolContext): ToolInstance {
    let phase: 'idle' | 'second' | 'place' | 'chain' = 'idle'
    let p0: Vec2 | null = null
    let p1: Vec2 | null = null
    let mode: Mode = 'auto'
    let chainId: string | null = null
    let lastSnap: SnapResult | null = null
    let lastCursor: Vec2 | null = null
    let lastOffset = 0

    const units = () => ctx.doc.settings.units
    const fmt = (v: number) => formatLength(v, units())

    function reset() {
      phase = 'idle'
      p0 = p1 = null
      chainId = null
      ctx.tools.input = ''
      ctx.tools.hint = HINT
      ctx.tools.setOverlay({})
    }

    function kindFor(a: Vec2, b: Vec2, c: Vec2): DimensionKind {
      return mode === 'auto' ? dimensionKindFor(a, b, c) : mode
    }

    function draw(d: Dimension | null, extra: Overlay = {}) {
      const o: Overlay = { lines: [], labels: [], points: [], ...extra }
      if (d) {
        const g = dimensionGeometry(d)
        for (const s of g.segments) o.lines!.push({ a: s.a, b: s.b, kind: s.kind === 'dim' ? 'accent' : 'preview' })
        for (const l of g.labels) o.labels!.push({ at: l.at, text: fmt(l.value), dy: -16, kind: 'accent' })
        o.points!.push(...d.points)
      }
      if (lastSnap?.guide) o.lines!.push({ ...lastSnap.guide, kind: 'guide' })
      ctx.tools.setOverlay(o)
    }

    function chainDim(): Dimension | null {
      return chainId ? (ctx.doc.dimensions[chainId] ?? null) : null
    }

    function refresh(cursor: Vec2) {
      lastCursor = cursor
      if (phase === 'second' && p0) {
        const r = ctx.snap(cursor, { from: p0 })
        lastSnap = r
        const extra: Overlay = { lines: [{ a: p0, b: r.point, kind: 'preview' }], points: [p0] }
        if (dist(p0, r.point) > 0.5) {
          extra.labels = [
            {
              at: { x: (p0.x + r.point.x) / 2, y: (p0.y + r.point.y) / 2 },
              text: ctx.tools.input ? `${ctx.tools.input}▌` : fmt(dist(p0, r.point)),
              dy: -16,
              kind: ctx.tools.input ? 'input' : 'accent',
            },
          ]
        }
        draw(null, extra)
      } else if (phase === 'place' && p0 && p1) {
        lastSnap = null
        ctx.tools.snap = null
        const c = ctx.snap(cursor, { gridOnly: true }).point
        const k = kindFor(p0, p1, c)
        lastOffset = dimensionOffsetFor(k, [p0, p1], c)
        draw({ id: 'preview', kind: k, points: [p0, p1], offset: lastOffset })
      } else if (phase === 'chain') {
        const d = chainDim()
        if (!d) return reset()
        const last = d.points[d.points.length - 1]
        const r = ctx.snap(cursor, { from: last })
        lastSnap = r
        draw({ ...d, points: [...d.points, chainPoint(d, r.point)] })
      } else {
        lastSnap = ctx.snap(cursor)
        draw(null)
      }
    }

    /** Keep aligned chains on the line of the first segment. */
    function chainPoint(d: Dimension, p: Vec2): Vec2 {
      if (d.kind !== 'aligned') return p
      const dir = norm(sub(d.points[1], d.points[0]))
      const o = d.points[0]
      return add(o, scale(dir, dot(sub(p, o), dir)))
    }

    /** Wall corner a snapped point sits on: the dimension stays attached to it (spec MS-3). */
    const anchorOf = (r: SnapResult | null): string | null => (r && r.kind === 'endpoint' && r.nodeId ? r.nodeId : null)
    let a0: string | null = null
    let a1: string | null = null

    function createDim() {
      if (!p0 || !p1) return
      const c = lastCursor ? ctx.snap(lastCursor, { gridOnly: true }).point : p1
      const kind = kindFor(p0, p1, c)
      const d: Dimension = { id: newId('dim'), kind, points: [p0, p1], offset: dimensionOffsetFor(kind, [p0, p1], c), sheet: ctx.doc.sheet }
      if (a0 || a1) d.anchors = [a0, a1]
      ctx.doc.transact('Add dimension', (tx) => tx.set('dimensions', d.id, d))
      chainId = d.id
      phase = 'chain'
      ctx.sel.set([{ kind: 'dimensions', id: d.id }])
      ctx.tools.hint = 'Click more points to extend the chain · Enter/Esc/double-click to finish'
    }

    function extend(p: Vec2, anchor: string | null) {
      const d = chainDim()
      if (!d) return reset()
      const np = chainPoint(d, p)
      if (dist(np, d.points[d.points.length - 1]) < 1) return
      // an aligned chain point projected off the corner is not on it: not attached
      const on = anchor && dist(np, p) < 0.5 ? anchor : null
      const anchors = d.anchors || on ? [...(d.anchors ?? d.points.map(() => null)), on] : undefined
      ctx.doc.transact('Extend dimension', (tx) => tx.patch('dimensions', d.id, { points: [...d.points, np], ...(anchors ? { anchors } : {}) }))
    }

    return {
      cursor: 'crosshair',
      activate() {
        ctx.sel.clear()
        ctx.tools.hint = HINT
      },
      onPointerDown(e: ToolPointer) {
        if (e.button === 2) {
          reset()
          return
        }
        if (e.button !== 0) return
        if (phase === 'chain') {
          if (e.detail >= 2) return reset()
          const d = chainDim()
          const r = ctx.snap(e.world, { from: d?.points[d.points.length - 1] })
          extend(r.point, anchorOf(r))
          refresh(e.world)
          return
        }
        if (phase === 'idle') {
          const r = ctx.snap(e.world)
          p0 = r.point
          a0 = anchorOf(r)
          phase = 'second'
          ctx.tools.hint = 'Click second point · or type the distance + Enter'
          refresh(e.world)
        } else if (phase === 'second' && p0) {
          if (ctx.tools.input) return
          const r = ctx.snap(e.world, { from: p0 })
          if (dist(p0, r.point) < 1) return
          p1 = r.point
          a1 = anchorOf(r)
          phase = 'place'
          ctx.tools.hint = 'Move to place the dimension line, then click · Tab cycles kind'
          refresh(e.world)
        } else if (phase === 'place') {
          refresh(e.world)
          createDim()
          refresh(e.world)
        }
      },
      onPointerMove(e: ToolPointer) {
        refresh(e.world)
      },
      acceptsNumeric: () => phase === 'second',
      onNumericInput(mm: number) {
        if (phase !== 'second' || !p0 || mm <= 0) return
        const target = lastSnap?.point ?? lastCursor
        const dir = target && dist(target, p0) > 1e-6 ? norm(sub(target, p0)) : { x: 1, y: 0 }
        p1 = add(p0, scale(dir, mm))
        a1 = null
        phase = 'place'
        ctx.tools.hint = 'Move to place the dimension line, then click'
        if (lastCursor) refresh(lastCursor)
      },
      onKeyDown(e: KeyboardEvent) {
        if (e.key === 'Tab' && (phase === 'place' || phase === 'second')) {
          mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length]
          ctx.tools.hint = `Dimension mode: ${mode}`
          if (lastCursor) refresh(lastCursor)
          return true
        }
        queueMicrotask(() => lastCursor && refresh(lastCursor))
        return false
      },
      onConfirm() {
        if (phase !== 'idle') reset()
      },
      onCancel() {
        const busy = phase !== 'idle'
        reset()
        return busy
      },
      deactivate() {
        reset()
        ctx.tools.clearOverlay()
      },
    }
  },
}
