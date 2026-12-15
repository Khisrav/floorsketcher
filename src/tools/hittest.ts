import type { DocumentStore } from '../stores/document'
import type { LayerId, SelRef, SelectableKind, Vec2 } from '../model/types'
import { LAYER_OF } from '../model/types'
import { closestOnSegment, dist, rad, rotate, sub } from '../geometry/vec'
import { pointInPolygon } from '../geometry/polygon'
import { hitWallOutline } from '../geometry/walls'
import { pathClosest, wallPath } from '../geometry/arc'
import { openingFrame } from '../model/openings'
import { dimensionGeometry } from '../model/dimensions'
import { visibleAutoAnnotations } from '../model/autodims'
import { refShapes, type Shape } from '../model/edit'
import { blockLayer } from '../model/defaults'
import { canEditOn, refState } from '../model/sheets'

/**
 * Generic hit testing. Order = visual stacking from top: annotations, furniture, openings,
 * walls (nodes when requested), automatic dimensions, then rooms. Hidden or locked layers are skipped.
 */
export function hitTest(doc: DocumentStore, p: Vec2, tol: number, kinds?: SelectableKind[], autoDims = true, anySheet = false): SelRef | null {
  const want = (k: SelectableKind) => (!kinds || kinds.includes(k)) && layerOk(doc, LAYER_OF[k])
  // only objects editable on the open sheet (or, with `anySheet`, any object drawn on it)
  const ok = (r: SelRef) => {
    const st = refState(doc, doc.sheet, r)
    return anySheet ? st !== 'hide' : st === 'edit'
  }

  if (want('texts')) {
    for (const t of Object.values(doc.texts).reverse()) {
      const local = rotate(sub(p, t), -rad(t.rotation))
      const w = Math.max(t.size, t.text.length * t.size * 0.6)
      if (local.x >= -tol && local.x <= w + tol && local.y >= -t.size - tol && local.y <= t.size * 0.3 + tol)
        if (ok({ kind: 'texts', id: t.id })) return { kind: 'texts', id: t.id }
    }
  }
  if (want('dimensions')) {
    for (const d of Object.values(doc.dimensions).reverse()) {
      const g = dimensionGeometry(d)
      if (!ok({ kind: 'dimensions', id: d.id })) continue
      for (const s of g.segments) if (dist(closestOnSegment(p, s.a, s.b).point, p) <= tol * 1.5) return { kind: 'dimensions', id: d.id }
    }
  }
  // blocks live on the furniture layer, except columns and drywall boxes (walls layer)
  if (!kinds || kinds.includes('blocks')) {
    for (const b of Object.values(doc.blocks).reverse()) {
      if (!layerOk(doc, blockLayer(b)) || !ok({ kind: 'blocks', id: b.id })) continue
      const local = rotate(sub(p, b), -rad(b.rotation))
      if (Math.abs(local.x) <= b.width / 2 + tol && Math.abs(local.y) <= b.depth / 2 + tol) return { kind: 'blocks', id: b.id }
    }
  }
  if (want('openings')) {
    for (const o of Object.values(doc.openings).reverse()) {
      if (!ok({ kind: 'openings', id: o.id })) continue
      const f = openingFrame(doc.graph, o)
      if (!f) continue
      if (pointInPolygon(p, f.rect)) return { kind: 'openings', id: o.id }
    }
  }
  // nodes are only picked when explicitly requested (selection of nodes happens via handles)
  if (kinds?.includes('nodes') && want('nodes')) {
    let best: string | null = null
    let bd = tol * 1.2
    for (const n of Object.values(doc.nodes)) {
      if (!ok({ kind: 'nodes', id: n.id })) continue
      const d = dist(n, p)
      if (d <= bd) {
        bd = d
        best = n.id
      }
    }
    if (best) return { kind: 'nodes', id: best }
  }
  if (want('walls')) {
    const id = hitWallOutline(doc.outlines, p, (wid) => ok({ kind: 'walls', id: wid }))
    if (id) return { kind: 'walls', id }
    // thin walls at low zoom: fall back to centre-line distance
    let best: string | null = null
    let bd = tol
    for (const w of Object.values(doc.walls)) {
      const a = doc.nodes[w.a]
      const b = doc.nodes[w.b]
      if (!a || !b || !ok({ kind: 'walls', id: w.id })) continue
      const d = (w.sagitta !== undefined ? pathClosest(wallPath(a, b, w.sagitta), p).dist : dist(closestOnSegment(p, a, b).point, p)) - w.thickness / 2
      if (d <= bd) {
        bd = d
        best = w.id
      }
    }
    if (best) return { kind: 'walls', id: best }
  }
  // automatic dimensions rank below real entities: they run close to walls and must not steal clicks
  if (autoDims && want('autoDim')) {
    const auto = visibleAutoAnnotations(doc.autoAnnotations, (l) => doc.layers[l].visible)
    for (const d of auto.dims) {
      const g = dimensionGeometry(d)
      for (const s of g.segments) if (s.kind === 'dim' && dist(closestOnSegment(p, s.a, s.b).point, p) <= tol) return { kind: 'autoDim', id: d.id }
    }
  }
  if (want('rooms')) {
    for (const r of Object.values(doc.rooms).reverse()) if (ok({ kind: 'rooms', id: r.id }) && pointInPolygon(p, r.points)) return { kind: 'rooms', id: r.id }
  }
  if (want('autoRoom')) {
    for (const r of doc.detectedRooms) if (ok({ kind: 'autoRoom', id: r.key }) && pointInPolygon(p, r.innerPolygon)) return { kind: 'autoRoom', id: r.key }
  }
  return null
}

export function layerOk(doc: DocumentStore, layer: LayerId) {
  const l = doc.layers[layer]
  return l.visible && !l.locked
}

// ---- Box (rectangle) selection ----

export interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function rectFromPoints(a: Vec2, b: Vec2): Rect {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) }
}

const inRect = (p: Vec2, r: Rect) => p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY

/** Segment ab intersects (or lies in) rect r — Liang–Barsky clip. */
export function segmentTouchesRect(a: Vec2, b: Vec2, r: Rect): boolean {
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-12) return q >= 0
    const t = q / p
    if (p < 0) {
      if (t > t1) return false
      if (t > t0) t0 = t
    } else {
      if (t < t0) return false
      if (t < t1) t1 = t
    }
    return true
  }
  return clip(-dx, a.x - r.minX) && clip(dx, r.maxX - a.x) && clip(-dy, a.y - r.minY) && clip(dy, r.maxY - a.y)
}

/** Whether a shape is fully inside (`window`) or touches (`crossing`) the rectangle. */
export function shapeInRect(s: Shape, r: Rect, mode: 'window' | 'crossing', allowContainment = true): boolean {
  const pts = s.pts
  if (!pts.length) return false
  if (mode === 'window') {
    for (const p of pts) if (!inRect(p, r)) return false
    return true
  }
  for (const p of pts) if (inRect(p, r)) return true
  const n = pts.length
  const m = s.closed ? n : n - 1
  for (let i = 0; i < m; i++) if (segmentTouchesRect(pts[i], pts[(i + 1) % n], r)) return true
  // rectangle entirely inside a closed shape
  if (allowContainment && s.closed && n >= 3) return pointInPolygon({ x: r.minX, y: r.minY }, pts)
  return false
}

/**
 * Entities selected by a selection rectangle. `window` (left→right) = fully inside, `crossing`
 * (right→left) = touching. Hidden/locked layers are skipped. Auto rooms are only picked by a window.
 */
export function queryRect(doc: DocumentStore, a: Vec2, b: Vec2, mode: 'window' | 'crossing', kinds?: SelectableKind[]): SelRef[] {
  const r = rectFromPoints(a, b)
  const out: SelRef[] = []
  const want = (k: SelectableKind) => (!kinds || kinds.includes(k)) && layerOk(doc, LAYER_OF[k])
  const test = (ref: SelRef, containment = true) => {
    const shapes = refShapes(doc, ref)
    if (!shapes.length) return
    if (!canEditOn(doc, doc.sheet, ref)) return
    const hit = mode === 'window' ? shapes.every((s) => shapeInRect(s, r, mode)) : shapes.some((s) => shapeInRect(s, r, mode, containment))
    if (hit) out.push(ref)
  }
  if (want('walls')) {
    for (const id in doc.walls) {
      const w = doc.walls[id]
      const na = doc.nodes[w.a]
      const nb = doc.nodes[w.b]
      if (!na || !nb) continue
      // quick reject on the centre line expanded by thickness (and by the bulge of a curved wall)
      const h = w.thickness + Math.abs(w.sagitta ?? 0)
      if (Math.max(na.x, nb.x) + h < r.minX || Math.min(na.x, nb.x) - h > r.maxX) continue
      if (Math.max(na.y, nb.y) + h < r.minY || Math.min(na.y, nb.y) - h > r.maxY) continue
      test({ kind: 'walls', id })
    }
  }
  if (want('openings')) for (const id in doc.openings) test({ kind: 'openings', id })
  if (!kinds || kinds.includes('blocks')) for (const id in doc.blocks) if (layerOk(doc, blockLayer(doc.blocks[id]))) test({ kind: 'blocks', id })
  if (want('texts')) for (const id in doc.texts) test({ kind: 'texts', id })
  if (want('dimensions')) for (const id in doc.dimensions) test({ kind: 'dimensions', id })
  if (want('rooms')) for (const id in doc.rooms) test({ kind: 'rooms', id }, false)
  if (want('nodes') && kinds?.includes('nodes')) for (const id in doc.nodes) test({ kind: 'nodes', id })
  if (mode === 'window' && want('autoRoom')) for (const d of doc.detectedRooms) test({ kind: 'autoRoom', id: d.key })
  return out
}
