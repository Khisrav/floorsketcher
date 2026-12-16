import { shallowRef, ref, watch } from 'vue'
import type { Overlay, ToolContext, ToolDef, ToolInstance, ToolPointer } from './types'
import type { Id, SelRef, Vec2 } from '../model/types'
import type { Tx, DocumentStore } from '../stores/document'
import type { ViewStore } from '../stores/view'
import type { SnapResult } from '../geometry/snap'
import { add, closestOnSegment, deg, dist, dot, norm, perp, rad, scale, sub } from '../geometry/vec'
import { selKey } from '../stores/selection'
import { queryRect } from './hittest'
import { mergeNodes, planarize, wallsAtNode } from '../model/ops'
import { offsetAlongWall, openingFrame } from '../model/openings'
import {
  applyTransform,
  collectTargets,
  dropNode,
  selectionBounds,
  selectionCenter,
  targetsEmpty,
  type TransformTargets,
} from '../model/edit'
import { boundsCenter, rotation, translation, type Bounds } from '../model/transform'
import { formatLength } from '../model/units'
import { makeArc, maxSagitta, pathPoint, sagittaToward, wallPath } from '../geometry/arc'

/** Commit an edit after re-joining any walls it made touch or cross (keeps rooms detectable). */
function commitEdit(tx: Tx, doc: DocumentStore) {
  planarize(tx, doc.graph, doc.openings)
  tx.commit()
}

// ---------------------------------------------------------------------------------------------
// Handles (shared with HandlesLayer.vue): world positions, hit-tested in screen pixels.
// ---------------------------------------------------------------------------------------------

export type Handle =
  | { kind: 'node'; nodeId: Id; at: Vec2 }
  | { kind: 'wallMid'; wallId: Id; at: Vec2 }
  /** Round knob beside the middle of a single selected wall: drag to bend it (stem = the wall's middle). */
  | { kind: 'wallBend'; wallId: Id; at: Vec2; stem: Vec2 }
  | { kind: 'rotate'; at: Vec2; center: Vec2; stem: Vec2 }

export interface HandleSet {
  handles: Handle[]
  /** Selection bounds (world), shown as a dashed frame when rotation is available. */
  bounds: Bounds | null
}

const MAX_NODE_HANDLES = 64
export const HANDLE_PX = 8
const HANDLE_HIT_PX = 8
const ROTATE_OFFSET_PX = 28
const BEND_OFFSET_PX = 24
const DRAG_THRESHOLD_PX = 3

/** Current drag mode of the select tool (reactive; HandlesLayer hides handles while dragging). */
export const selectDragMode = shallowRef<null | 'move' | 'node' | 'parallel' | 'bend' | 'rotate' | 'box'>(null)

export function computeHandles(doc: DocumentStore, items: SelRef[], view: ViewStore): HandleSet {
  const handles: Handle[] = []
  if (!items.length) return { handles, bounds: null }
  let wallsOrNodes = true
  let rotatable = false
  for (const r of items) {
    if (r.kind !== 'walls' && r.kind !== 'nodes') wallsOrNodes = false
    if (r.kind !== 'openings' && r.kind !== 'nodes') rotatable = true
  }
  if (wallsOrNodes) {
    const nodes = new Set<Id>()
    for (const r of items) {
      if (r.kind === 'nodes') nodes.add(r.id)
      else {
        const w = doc.walls[r.id]
        if (w) {
          nodes.add(w.a)
          nodes.add(w.b)
        }
      }
      if (nodes.size > MAX_NODE_HANDLES) break
    }
    if (nodes.size <= MAX_NODE_HANDLES) {
      for (const id of nodes) {
        const n = doc.nodes[id]
        if (n) handles.push({ kind: 'node', nodeId: id, at: { x: n.x, y: n.y } })
      }
    }
    if (items.length === 1 && items[0].kind === 'walls') {
      const w = doc.walls[items[0].id]
      const a = w && doc.nodes[w.a]
      const b = w && doc.nodes[w.b]
      // at the middle of the arc for a curved wall (drag = offset, Alt+drag = bend)
      if (a && b && dist(a, b) * view.zoom > HANDLE_PX * 4) {
        const path = wallPath(a, b, w.sagitta)
        const mid = pathPoint(path, 0.5)
        handles.push({ kind: 'wallMid', wallId: w.id, at: mid })
        // the bend knob sits on the lower / right side of the middle, clear of the rotate handle above
        let n = perp(norm(sub(b, a)))
        if (n.y < 0 || (Math.abs(n.y) < 1e-9 && n.x < 0)) n = scale(n, -1)
        handles.push({ kind: 'wallBend', wallId: w.id, at: add(mid, scale(n, view.px(BEND_OFFSET_PX + w.thickness * view.zoom / 2))), stem: mid })
      }
    }
  }
  let bounds: Bounds | null = null
  if (rotatable) {
    bounds = selectionBounds(doc, items)
    if (bounds) {
      const top = boundsCenter(bounds)
      const center = selectionCenter(doc, items) ?? top
      const stem = { x: top.x, y: bounds.minY }
      handles.push({ kind: 'rotate', at: { x: top.x, y: bounds.minY - view.px(ROTATE_OFFSET_PX) }, center, stem })
    }
  }
  return { handles, bounds }
}

function hitHandle(set: HandleSet, screen: Vec2, view: ViewStore): Handle | null {
  let best: Handle | null = null
  let bd = HANDLE_HIT_PX
  // later handles win ties: order is node, wallMid, rotate; prefer rotate > node > mid on overlap
  const prio = (h: Handle) => (h.kind === 'rotate' || h.kind === 'wallBend' ? 0 : h.kind === 'node' ? 0.5 : 1)
  for (const h of set.handles) {
    const s = view.toScreen(h.at)
    const d = Math.hypot(s.x - screen.x, s.y - screen.y) + prio(h)
    if (d <= bd) {
      bd = d
      best = h
    }
  }
  return best
}

// ---------------------------------------------------------------------------------------------

type Pending = {
  mode: 'pending'
  start: Vec2
  startScreen: Vec2
  hit: SelRef | null
  handle: Handle | null
  shift: boolean
  alt: boolean
  wasSelected: boolean
  background: boolean
}
type BoxDrag = { mode: 'box'; start: Vec2; base: SelRef[]; before: SelRef[] }
type MoveDrag = {
  mode: 'move'
  tx: Tx
  targets: TransformTargets
  ref: Vec2
  refNode: Id | null
  grab: Vec2
  delta: Vec2
  snap: SnapResult | null
  /** Single opening being dragged (may hop to another wall). */
  opening: { id: Id; wallId: Id; center: Vec2; width: number } | null
}
type NodeDrag = {
  mode: 'node'
  tx: Tx
  nodeId: Id
  orig: Vec2
  anchor: Vec2 | null
  excludeNodes: Set<Id>
  excludeWalls: Set<Id>
  snap: SnapResult | null
  pos: Vec2
}
type ParallelDrag = {
  mode: 'parallel'
  tx: Tx
  wallId: Id
  a: Id
  b: Id
  A: Vec2
  B: Vec2
  mid: Vec2
  normal: Vec2
  grab: Vec2
  offset: number
  excludeNodes: Set<Id>
  excludeWalls: Set<Id>
}
type BendDrag = { mode: 'bend'; tx: Tx; wallId: Id; A: Vec2; B: Vec2; sagitta: number; grab: Vec2 }
type RotateDrag = { mode: 'rotate'; tx: Tx; targets: TransformTargets; center: Vec2; startAngle: number; angle: number }
type Done = { mode: 'done' }
type State = Pending | BoxDrag | MoveDrag | NodeDrag | ParallelDrag | BendDrag | RotateDrag | Done | null

const sameRef = (a: SelRef | null, b: SelRef | null) => (a && b ? a.kind === b.kind && a.id === b.id : a === b)

const HINT = 'Click to select · Shift+click to add · drag empty space to box-select · drag to move · Alt+[ ] rotate 15° · Shift+[ ] 90° · Shift+H/V mirror · drag a wall\'s round knob to bend it'

export const selectTool: ToolDef = {
  id: 'select',
  label: 'Select',
  shortcut: 'V',
  icon: 'M5 3l13 8-6 1.5L9 19z',
  hint: HINT,
  create(ctx: ToolContext): ToolInstance {
    const { doc, sel, view, tools } = ctx
    let state: State = null
    const cursor = ref('default')

    const units = () => doc.settings.units
    const fmt = (mm: number) => formatLength(mm, units())

    function setMode(m: typeof selectDragMode.value) {
      if (selectDragMode.value !== m) selectDragMode.value = m
    }

    function setHover(h: SelRef | null) {
      if (!sameRef(sel.hover, h)) sel.hover = h
    }

    function reset() {
      state = null
      setMode(null)
      tools.clearOverlay()
      tools.input = ''
      tools.hint = HINT
    }

    // ---- reference point of a grabbed entity (the point that snaps while moving) ----
    function refPoint(hit: SelRef | null, p: Vec2): { point: Vec2; node: Id | null } {
      const nearest = (pts: Vec2[]) => {
        let best = pts[0]
        let bd = Infinity
        for (const q of pts) {
          const d = dist(q, p)
          if (d < bd) {
            bd = d
            best = q
          }
        }
        return best
      }
      if (hit) {
        switch (hit.kind) {
          case 'walls': {
            const w = doc.walls[hit.id]
            const a = w && doc.nodes[w.a]
            const b = w && doc.nodes[w.b]
            if (a && b) {
              const n = dist(a, p) <= dist(b, p) ? a : b
              return { point: { x: n.x, y: n.y }, node: n.id }
            }
            break
          }
          case 'blocks': {
            const b = doc.blocks[hit.id]
            if (b) return { point: { x: b.x, y: b.y }, node: null }
            break
          }
          case 'texts': {
            const t = doc.texts[hit.id]
            if (t) return { point: { x: t.x, y: t.y }, node: null }
            break
          }
          case 'dimensions': {
            const d = doc.dimensions[hit.id]
            if (d && d.points.length) return { point: nearest(d.points), node: null }
            break
          }
          case 'rooms': {
            const r = doc.rooms[hit.id]
            if (r && r.points.length) return { point: nearest(r.points), node: null }
            break
          }
          case 'autoRoom': {
            const r = doc.detectedRooms.find((d) => d.key === hit.id)
            if (r) {
              const pts = r.nodeIds.map((id) => doc.nodes[id]).filter(Boolean)
              if (pts.length) {
                const n = nearest(pts) as (typeof pts)[number]
                return { point: { x: n.x, y: n.y }, node: n.id }
              }
            }
            break
          }
        }
      }
      return { point: p, node: null }
    }

    // ---------------- drag starters ----------------
    function startMove(p: Pending): boolean {
      const targets = collectTargets(doc, sel.items)
      if (targetsEmpty(targets)) return false
      const { point, node } = refPoint(p.hit, p.start)
      let opening: MoveDrag['opening'] = null
      if (targets.slideOpenings.length === 1 && !targets.nodes.length && !targets.blocks.length && !targets.texts.length && !targets.dimensions.length && !targets.rooms.length) {
        const o = doc.openings[targets.slideOpenings[0]]
        const f = o && openingFrame(doc.graph, o)
        if (f) opening = { id: o.id, wallId: o.wallId, center: f.center, width: o.width }
      }
      state = {
        mode: 'move',
        tx: doc.begin('Move'),
        targets,
        ref: opening ? opening.center : point,
        refNode: node && targets.nodeSet.has(node) ? node : null,
        grab: p.start,
        delta: { x: 0, y: 0 },
        snap: null,
        opening,
      }
      setMode('move')
      setHover(null)
      tools.hint = 'Drag to move · type a distance + Enter · Shift = axis lock · Esc to cancel'
      return true
    }

    function startNode(h: Extract<Handle, { kind: 'node' }>) {
      const n = doc.nodes[h.nodeId]
      if (!n) return
      const walls = wallsAtNode(doc.graph, h.nodeId)
      let lw = walls[0]
      const selWall = sel.items.length === 1 && sel.items[0].kind === 'walls' ? doc.walls[sel.items[0].id] : null
      if (selWall && (selWall.a === h.nodeId || selWall.b === h.nodeId)) lw = selWall
      const otherId = lw ? (lw.a === h.nodeId ? lw.b : lw.a) : null
      const other = otherId ? doc.nodes[otherId] : null
      state = {
        mode: 'node',
        tx: doc.begin('Move point'),
        nodeId: h.nodeId,
        orig: { x: n.x, y: n.y },
        anchor: other ? { x: other.x, y: other.y } : null,
        excludeNodes: new Set([h.nodeId]),
        excludeWalls: new Set(walls.map((w) => w.id)),
        snap: null,
        pos: { x: n.x, y: n.y },
      }
      setMode('node')
      setHover(null)
      tools.hint = 'Drag the point · drop on a point/wall to connect · type a wall length + Enter · Esc to cancel'
    }

    function startParallel(h: Extract<Handle, { kind: 'wallMid' }>, grab: Vec2) {
      const w = doc.walls[h.wallId]
      const A = w && doc.nodes[w.a]
      const B = w && doc.nodes[w.b]
      if (!A || !B) return
      const excludeWalls = new Set<Id>()
      for (const x of wallsAtNode(doc.graph, w.a)) excludeWalls.add(x.id)
      for (const x of wallsAtNode(doc.graph, w.b)) excludeWalls.add(x.id)
      state = {
        mode: 'parallel',
        tx: doc.begin('Offset wall'),
        wallId: w.id,
        a: w.a,
        b: w.b,
        A: { x: A.x, y: A.y },
        B: { x: B.x, y: B.y },
        mid: h.at,
        normal: perp(norm(sub(B, A))),
        grab,
        offset: 0,
        excludeNodes: new Set([w.a, w.b]),
        excludeWalls,
      }
      setMode('parallel')
      setHover(null)
      tools.hint = 'Drag to offset the wall · type a distance + Enter · Esc to cancel'
    }

    /** Bend from the knob (or Alt+drag of the middle handle): the wall's middle follows the cursor. */
    function startBend(h: Extract<Handle, { kind: 'wallMid' | 'wallBend' }>) {
      const w = doc.walls[h.wallId]
      const A = w && doc.nodes[w.a]
      const B = w && doc.nodes[w.b]
      if (!A || !B) return
      const mid = h.kind === 'wallBend' ? h.stem : h.at
      state = {
        mode: 'bend',
        tx: doc.begin('Bend wall'),
        wallId: w.id,
        A: { x: A.x, y: A.y },
        B: { x: B.x, y: B.y },
        sagitta: w.sagitta ?? 0,
        grab: sub(h.at, mid),
      }
      setMode('bend')
      setHover(null)
      tools.hint = 'Drag to bend the wall · back to the chord = straight · type the curve height + Enter · Esc to cancel'
    }

    /** Set the bend of the dragged wall (0 = straight) and show its curve height and radius. */
    function applyBend(s: BendDrag, sag: number) {
      s.tx.rollback()
      const cap = maxSagitta(s.A, s.B)
      sag = Math.max(-cap, Math.min(cap, sag))
      s.sagitta = sag
      const w = doc.walls[s.wallId]
      if (!w) return
      const next = { ...w }
      if (Math.abs(sag) < 1) delete next.sagitta
      else next.sagitta = sag
      s.tx.set('walls', s.wallId, next)
    }

    function updateBend(s: BendDrag, cur: Vec2) {
      let sag = sagittaToward(s.A, s.B, sub(cur, s.grab))
      // snap back to straight near the chord, else to whole 10 mm
      sag = Math.abs(sag) < view.px(8) ? 0 : Math.round(sag / 10) * 10
      applyBend(s, sag)
      const mid = { x: (s.A.x + s.B.x) / 2, y: (s.A.y + s.B.y) / 2 }
      const arc = makeArc(s.A, s.B, s.sagitta)
      const top = arc ? pathPoint(wallPath(s.A, s.B, s.sagitta), 0.5) : mid
      tools.setOverlay({
        lines: [{ a: mid, b: top, kind: 'measure' }, { a: s.A, b: s.B, kind: 'guide' }],
        labels: [
          {
            at: top,
            text: tools.input ? `${tools.input}▌` : arc ? `${fmt(Math.abs(s.sagitta))} · R ${fmt(arc.radius)} · L ${fmt(arc.length)}` : 'straight',
            dy: -18,
            kind: tools.input ? 'input' : 'accent',
          },
        ],
      })
    }

    function startRotate(h: Extract<Handle, { kind: 'rotate' }>, grab: Vec2) {
      const targets = collectTargets(doc, sel.items)
      if (targetsEmpty(targets)) return
      state = {
        mode: 'rotate',
        tx: doc.begin('Rotate'),
        targets,
        center: h.center,
        startAngle: Math.atan2(grab.y - h.center.y, grab.x - h.center.x),
        angle: 0,
      }
      setMode('rotate')
      setHover(null)
      tools.hint = 'Drag to rotate (1° steps) · Shift = 15° · type an angle + Enter · Esc to cancel'
    }

    function startBox(p: Pending) {
      state = { mode: 'box', start: p.start, base: p.shift ? sel.items.slice() : [], before: sel.items.slice() }
      setMode('box')
      setHover(null)
    }

    // ---------------- drag updates ----------------
    function updateMove(s: MoveDrag, cur: Vec2, shift: boolean) {
      s.tx.rollback()
      const raw = add(s.ref, sub(cur, s.grab))
      const o: Overlay = { lines: [], labels: [] }
      if (s.opening) {
        tools.snap = null
        // hop to another wall when dragged clearly off its own wall
        const own = doc.walls[s.opening.wallId]
        const A = own && doc.nodes[own.a]
        const B = own && doc.nodes[own.b]
        const off = A && B ? dist(closestOnSegment(cur, A, B).point, cur) : Infinity
        if (own && off > own.thickness / 2 + view.px(12)) {
          const hit = ctx.hitTest(cur, { kinds: ['walls'] })
          if (hit && hit.id !== s.opening.wallId) {
            const op = doc.openings[s.opening.id]
            const at = op ? offsetAlongWall(doc.graph, hit.id, cur, op.width) : null
            if (op && at !== null) {
              s.tx.set('openings', op.id, { ...op, wallId: hit.id, offset: at })
              s.delta = sub(cur, s.grab)
              tools.setOverlay(o)
              return
            }
          }
        }
        let delta = sub(raw, s.ref)
        if (shift && A && B) {
          const d = norm(sub(B, A))
          delta = scale(d, dot(delta, d))
        }
        s.delta = delta
        applyTransform(s.tx, doc, s.targets, translation(delta.x, delta.y))
        const op = doc.openings[s.opening.id]
        const f = op && openingFrame(doc.graph, op)
        if (f && own && A) {
          const along = dist(A, f.start)
          const along2 = f.wallLength - dist(A, f.end)
          o.labels!.push({ at: f.center, text: `${fmt(along)} | ${fmt(along2)}`, dy: -22, kind: 'accent' })
        }
        tools.setOverlay(o)
        return
      }
      const r = ctx.snap(raw, {
        from: shift ? s.ref : null,
        angleLock: shift,
        excludeNodes: s.targets.nodeSet,
        excludeWalls: s.targets.touchedWalls,
      })
      s.snap = r
      s.delta = sub(r.point, s.ref)
      applyTransform(s.tx, doc, s.targets, translation(s.delta.x, s.delta.y))
      const L = Math.hypot(s.delta.x, s.delta.y)
      if (L > 0.5) {
        o.lines!.push({ a: s.ref, b: r.point, kind: 'measure' })
        o.labels!.push({
          at: { x: (s.ref.x + r.point.x) / 2, y: (s.ref.y + r.point.y) / 2 },
          text: tools.input ? `${tools.input}▌` : fmt(L),
          dy: -16,
          kind: tools.input ? 'input' : 'accent',
        })
      }
      if (r.guide) o.lines!.push({ ...r.guide, kind: 'guide' })
      tools.setOverlay(o)
    }

    function nodeLabel(s: NodeDrag, p: Vec2): Overlay {
      const o: Overlay = { lines: [], labels: [] }
      if (s.anchor) {
        const L = dist(s.anchor, p)
        let a = -deg(Math.atan2(p.y - s.anchor.y, p.x - s.anchor.x))
        if (a < 0) a += 360
        o.labels!.push({
          at: { x: (s.anchor.x + p.x) / 2, y: (s.anchor.y + p.y) / 2 },
          text: tools.input ? `${tools.input}▌` : `${fmt(L)}  ${a.toFixed(1).replace(/\.0$/, '')}°`,
          dy: -18,
          kind: tools.input ? 'input' : 'accent',
        })
      }
      if (s.snap?.guide) o.lines!.push({ ...s.snap.guide, kind: 'guide' })
      return o
    }

    function updateNode(s: NodeDrag, cur: Vec2, shift: boolean) {
      s.tx.rollback()
      const r = ctx.snap(cur, { from: s.anchor, angleLock: shift && !!s.anchor, excludeNodes: s.excludeNodes, excludeWalls: s.excludeWalls })
      s.snap = r
      s.pos = r.point
      s.tx.set('nodes', s.nodeId, { id: s.nodeId, x: r.point.x, y: r.point.y })
      tools.setOverlay(nodeLabel(s, r.point))
    }

    function applyParallel(s: ParallelDrag, off: number) {
      s.offset = off
      const v = scale(s.normal, off)
      s.tx.set('nodes', s.a, { id: s.a, x: s.A.x + v.x, y: s.A.y + v.y })
      s.tx.set('nodes', s.b, { id: s.b, x: s.B.x + v.x, y: s.B.y + v.y })
    }

    function updateParallel(s: ParallelDrag, cur: Vec2) {
      s.tx.rollback()
      const raw = add(s.mid, sub(cur, s.grab))
      const r = ctx.snap(raw, { excludeNodes: s.excludeNodes, excludeWalls: s.excludeWalls })
      const off = dot(sub(r.point, s.mid), s.normal)
      applyParallel(s, off)
      const m2 = add(s.mid, scale(s.normal, off))
      tools.setOverlay({
        lines: [{ a: s.mid, b: m2, kind: 'measure' }],
        labels: [
          {
            at: { x: (s.mid.x + m2.x) / 2, y: (s.mid.y + m2.y) / 2 },
            text: tools.input ? `${tools.input}▌` : fmt(Math.abs(off)),
            dy: -16,
            kind: tools.input ? 'input' : 'accent',
          },
        ],
      })
    }

    function applyRotate(s: RotateDrag, worldDeg: number) {
      s.angle = worldDeg
      s.tx.rollback()
      applyTransform(s.tx, doc, s.targets, rotation(rad(worldDeg), s.center))
    }

    function rotateOverlay(s: RotateDrag, cur: Vec2 | null) {
      const r = cur ? dist(s.center, cur) : view.px(60)
      const a0 = s.startAngle
      const a1 = s.startAngle + rad(s.angle)
      const o: Overlay = {
        lines: [
          { a: s.center, b: add(s.center, { x: Math.cos(a0) * r, y: Math.sin(a0) * r }), kind: 'guide' },
          { a: s.center, b: add(s.center, { x: Math.cos(a1) * r, y: Math.sin(a1) * r }), kind: 'accent' },
        ],
        arcs: [{ center: s.center, radius: r * 0.6, start: a0, end: a1 }],
        points: [s.center],
        labels: [
          {
            at: add(s.center, { x: Math.cos(a1) * r, y: Math.sin(a1) * r }),
            text: tools.input ? `${tools.input}▌°` : `${fmtDeg(-s.angle)}°`,
            dy: -18,
            kind: tools.input ? 'input' : 'accent',
          },
        ],
      }
      tools.setOverlay(o)
    }

    function updateRotate(s: RotateDrag, cur: Vec2, shift: boolean) {
      const a = Math.atan2(cur.y - s.center.y, cur.x - s.center.x)
      let d = deg(a - s.startAngle)
      while (d > 180) d -= 360
      while (d <= -180) d += 360
      const step = shift ? 15 : 1
      d = Math.round(d / step) * step
      if (d !== s.angle || !s.tx) applyRotate(s, d)
      rotateOverlay(s, cur)
    }

    function updateBox(s: BoxDrag, cur: Vec2) {
      const crossing = cur.x < s.start.x
      tools.setOverlay({ box: { a: s.start, b: cur, crossing } })
      const hits = queryRect(doc, s.start, cur, crossing ? 'crossing' : 'window')
      const next = s.base.length ? [...s.base, ...hits] : hits
      // avoid needless reactivity churn
      const cur0 = sel.items
      if (next.length !== cur0.length || next.some((r, i) => selKey(r) !== selKey(cur0[i]))) sel.set(next)
    }

    // ---------------- commits ----------------
    /** Merge moved wall nodes that landed exactly on non-moved nodes (keeps the graph connected). */
    function connectMovedNodes(s: MoveDrag) {
      const g = doc.graph
      const t = s.targets
      if (!t.nodes.length) return
      let refInto: Id | null = null
      if (s.refNode && s.snap) refInto = dropNode(s.tx, doc, s.refNode, s.snap)
      const grid = new Map<string, Id>()
      const key = (p: Vec2) => `${Math.round(p.x * 2)}|${Math.round(p.y * 2)}`
      for (const k in g.nodes) if (!t.nodeSet.has(k)) grid.set(key(g.nodes[k]), k)
      for (const id of t.nodes) {
        if (id === s.refNode) continue
        const n = g.nodes[id]
        if (!n) continue
        const other = grid.get(key(n))
        if (other && other !== id && other !== refInto && g.nodes[other] && dist(g.nodes[other], n) < 0.5)
          mergeNodes(s.tx, g, id, other, doc.openings)
      }
    }

    function finish(commit: boolean) {
      const s = state
      if (!s) return
      if (commit) {
        if (s.mode === 'move') {
          connectMovedNodes(s)
          commitEdit(s.tx, doc)
        } else if (s.mode === 'node') {
          dropNode(s.tx, doc, s.nodeId, s.snap)
          commitEdit(s.tx, doc)
        } else if (s.mode === 'parallel' || s.mode === 'bend' || s.mode === 'rotate') commitEdit(s.tx, doc)
      } else if (s.mode === 'move' || s.mode === 'node' || s.mode === 'parallel' || s.mode === 'bend' || s.mode === 'rotate') s.tx.cancel()
      reset()
    }

    function fmtDeg(d: number) {
      const r = Math.round(d * 100) / 100
      return String(Object.is(r, -0) ? 0 : r)
    }

    // Refresh the live label while a length/angle is being typed during a drag.
    let lastPointer: ToolPointer | null = null
    watch(
      () => tools.input,
      () => {
        const m = state?.mode
        if (lastPointer && (m === 'move' || m === 'node' || m === 'parallel' || m === 'bend' || m === 'rotate')) onMove(lastPointer)
      },
    )

    function onMove(e: ToolPointer) {
      lastPointer = e
      const s = state
      if (!s) {
        // idle: hover feedback
        const hs = computeHandles(doc, sel.items, view)
        const h = hitHandle(hs, e.screen, view)
        if (h) {
          setHover(null)
          cursor.value = h.kind === 'rotate' || h.kind === 'wallBend' ? 'grab' : h.kind === 'wallMid' ? 'move' : 'crosshair'
          return
        }
        const hit = ctx.hitTest(e.world)
        setHover(hit)
        cursor.value = hit && sel.has(hit) ? 'move' : 'default'
        return
      }
      switch (s.mode) {
        case 'pending': {
          const moved = Math.hypot(e.screen.x - s.startScreen.x, e.screen.y - s.startScreen.y)
          if (moved < DRAG_THRESHOLD_PX) return
          if (s.handle) {
            if (s.handle.kind === 'node') startNode(s.handle)
            else if (s.handle.kind === 'wallMid') {
              if (s.alt) startBend(s.handle)
              else startParallel(s.handle, s.start)
            } else if (s.handle.kind === 'wallBend') startBend(s.handle)
            else startRotate(s.handle, s.start)
          } else if (s.background) startBox(s)
          else if (!sel.has(s.hit!) || !startMove(s)) {
            state = { mode: 'done' }
            return
          }
          if (!state || (state as State)?.mode === 'pending') {
            state = { mode: 'done' }
            return
          }
          onMove(e)
          return
        }
        case 'box':
          updateBox(s, e.world)
          return
        case 'move':
          updateMove(s, e.world, e.shift)
          return
        case 'node':
          updateNode(s, e.world, e.shift)
          return
        case 'parallel':
          updateParallel(s, e.world)
          return
        case 'bend':
          updateBend(s, e.world)
          return
        case 'rotate':
          updateRotate(s, e.world, e.shift)
          return
      }
    }

    // ---------------- pointer handlers ----------------
    return {
      get cursor() {
        return cursor.value
      },
      activate() {
        reset()
      },
      deactivate() {
        setHover(null)
        setMode(null)
      },
      onPointerDown(e: ToolPointer) {
        if (e.button !== 0) return
        if (state && state.mode !== 'done') finish(false)
        const hs = computeHandles(doc, sel.items, view)
        const handle = hitHandle(hs, e.screen, view)
        let hit: SelRef | null = null
        let background = true
        let wasSelected = false
        if (!handle) {
          hit = ctx.hitTest(e.world)
          background = !hit || ((hit.kind === 'rooms' || hit.kind === 'autoRoom') && !sel.has(hit))
          if (hit && !background) {
            wasSelected = sel.has(hit)
            if (!wasSelected) {
              if (e.shift) sel.add([hit])
              else sel.set([hit])
            }
          }
        }
        state = {
          mode: 'pending',
          start: e.world,
          startScreen: e.screen,
          hit,
          handle,
          shift: e.shift,
          alt: e.alt,
          wasSelected,
          background: !handle && background,
        }
      },
      onPointerMove: onMove,
      onPointerUp(e: ToolPointer) {
        const s = state
        if (!s || e.button !== 0) return
        if (s.mode === 'pending') {
          // plain click (no drag)
          if (s.handle) {
            if (s.handle.kind === 'node') {
              const r: SelRef = { kind: 'nodes', id: s.handle.nodeId }
              if (s.shift) sel.toggle(r)
              else sel.set([r])
            }
          } else if (s.background) {
            if (s.hit) {
              if (s.shift) sel.toggle(s.hit)
              else sel.set([s.hit])
            } else if (!s.shift) sel.clear()
          } else if (s.hit && s.wasSelected) {
            if (s.shift) sel.toggle(s.hit)
            else if (sel.items.length > 1) sel.set([s.hit])
          }
          reset()
          return
        }
        if (s.mode === 'box') {
          reset()
          return
        }
        finish(true)
      },
      acceptsNumeric() {
        return !!state && (state.mode === 'move' || state.mode === 'node' || state.mode === 'parallel' || state.mode === 'bend' || state.mode === 'rotate')
      },
      onNumericInput(mm: number, raw: string) {
        const s = state
        if (!s) return
        if (s.mode === 'move') {
          s.tx.rollback()
          if (s.opening) {
            const op = doc.openings[s.opening.id]
            const w = op && doc.walls[op.wallId]
            const A = w && doc.nodes[w.a]
            const B = w && doc.nodes[w.b]
            if (!A || !B) return
            const d = norm(sub(B, A))
            const sign = dot(s.delta, d) < 0 ? -1 : 1
            const v = scale(d, sign * mm)
            applyTransform(s.tx, doc, s.targets, translation(v.x, v.y))
          } else {
            const L = Math.hypot(s.delta.x, s.delta.y)
            if (L < 1e-6) {
              tools.hint = 'Drag in the direction to move first, then type the distance'
              return
            }
            const v = scale(s.delta, mm / L)
            applyTransform(s.tx, doc, s.targets, translation(v.x, v.y))
            s.snap = null
          }
          connectMovedNodes(s)
          commitEdit(s.tx, doc)
        } else if (s.mode === 'node') {
          if (!s.anchor || mm <= 0) return
          s.tx.rollback()
          const dir = dist(s.pos, s.anchor) > 1e-6 ? norm(sub(s.pos, s.anchor)) : norm(sub(s.orig, s.anchor))
          const p = add(s.anchor, scale(dir, mm))
          s.tx.set('nodes', s.nodeId, { id: s.nodeId, x: p.x, y: p.y })
          dropNode(s.tx, doc, s.nodeId, null)
          commitEdit(s.tx, doc)
        } else if (s.mode === 'parallel') {
          s.tx.rollback()
          applyParallel(s, (s.offset < 0 ? -1 : 1) * Math.abs(mm))
          commitEdit(s.tx, doc)
        } else if (s.mode === 'bend') {
          // typed curve height, on the side the wall is being bent to
          applyBend(s, (s.sagitta < 0 ? -1 : 1) * Math.abs(mm))
          commitEdit(s.tx, doc)
        } else if (s.mode === 'rotate') {
          const v = parseFloat(raw.replace(',', '.'))
          if (!isFinite(v)) return
          applyRotate(s, -v)
          commitEdit(s.tx, doc)
        } else return
        tools.clearOverlay()
        tools.input = ''
        tools.hint = HINT
        setMode(null)
        state = { mode: 'done' }
      },
      onCancel() {
        if (!state) return false
        const wasDrag = state.mode !== 'done' && state.mode !== 'pending'
        if (state.mode === 'box') {
          // restore the selection from before the box
          sel.set((state as BoxDrag).before)
        }
        finish(false)
        return wasDrag
      },
    }
  },
}
