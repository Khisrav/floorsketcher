import type { Id, Vec2 } from '../model/types'
import type { WallGraph } from './walls'
import { closestOnSegment, segmentIntersect } from './vec'

export type SnapKind = 'none' | 'grid' | 'endpoint' | 'midpoint' | 'intersection' | 'perpendicular' | 'onwall' | 'angle' | 'extension'

export interface SnapOptions {
  grid: boolean
  endpoints: boolean
  midpoints: boolean
  intersections: boolean
  perpendicular: boolean
  onWall: boolean
}

export interface SnapInput {
  /** Raw cursor position in world units. */
  p: Vec2
  graph: WallGraph
  /** Snap radius in world units (already converted from screen px by the caller). */
  tolerance: number
  gridStep: number
  options: SnapOptions
  /** Point the current segment starts from (enables perpendicular + angle lock). */
  from?: Vec2 | null
  /** Constrain direction from `from` to multiples of `angleStepDeg` (Shift). */
  angleLock?: boolean
  angleStepDeg?: number // default 45
  /** Node ids to ignore (e.g. the node being dragged). */
  excludeNodes?: Set<Id>
  /** Wall ids to ignore. */
  excludeWalls?: Set<Id>
}

export interface SnapResult {
  point: Vec2
  kind: SnapKind
  /** Node snapped to (endpoint). */
  nodeId?: Id
  /** Wall snapped onto (midpoint / onwall / perpendicular / intersection). */
  wallId?: Id
  /** Distance along that wall from its node a. */
  along?: number
  /** Optional guide line to draw (e.g. angle-lock ray, perpendicular foot). */
  guide?: { a: Vec2; b: Vec2 } | null
}

interface NearWall {
  id: Id
  A: Vec2
  B: Vec2
  L: number
  /** closest point to the query position and its parameter */
  c: Vec2
  t: number
  d: number
}

/** Unit direction of the allowed ray (multiple of stepDeg) closest to the direction from -> to. */
export function allowedDirection(from: Vec2, to: Vec2, stepDeg = 45): Vec2 {
  const step = ((stepDeg > 0 ? stepDeg : 45) * Math.PI) / 180
  const a = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / step) * step
  let x = Math.cos(a)
  let y = Math.sin(a)
  if (Math.abs(x) < 1e-12) x = 0
  if (Math.abs(y) < 1e-12) y = 0
  return { x, y }
}

/** Utility for tools: constrain `to` so that the direction from `from` is a multiple of stepDeg.
 *  The length is the projection of (to - from) onto the allowed direction. */
export function constrainAngle(from: Vec2, to: Vec2, stepDeg?: number): Vec2 {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (dx === 0 && dy === 0) return { x: from.x, y: from.y }
  const u = allowedDirection(from, to, stepDeg)
  const l = Math.max(0, dx * u.x + dy * u.y)
  return { x: from.x + u.x * l, y: from.y + u.y * l }
}

/**
 * Priority: endpoint > intersection > midpoint > perpendicular > onwall > grid > none.
 * With angleLock + from: the result is projected onto the nearest allowed ray from `from`; object
 * snaps that lie on that ray (within tolerance) still win, else the projected point (grid-snapped
 * along the ray length when grid is on: length rounded to gridStep) with kind 'angle'.
 * Must be fast with 500+ walls (linear scan with cheap bbox rejection is fine).
 *
 * Notes: walls incident to an excluded node are ignored too. Under angle lock the object snaps are
 * searched around the projected point; 'onwall' then returns the ray/wall intersection. Within a
 * kind the candidate nearest to the (projected) cursor wins.
 */
export function snapPoint(input: SnapInput): SnapResult {
  const { p, options } = input
  const from = input.from ?? null
  if (input.angleLock && from) {
    const u = allowedDirection(from, p, input.angleStepDeg ?? 45)
    const t = Math.max(0, (p.x - from.x) * u.x + (p.y - from.y) * u.y)
    const q = { x: from.x + u.x * t, y: from.y + u.y * t }
    const obj = objectSnap(input, q, from, u)
    if (obj) return obj
    let l = t
    if (options.grid && input.gridStep > 0) l = Math.round(l / input.gridStep) * input.gridStep
    const point = { x: from.x + u.x * l, y: from.y + u.y * l }
    return { point, kind: 'angle', guide: { a: { x: from.x, y: from.y }, b: point } }
  }
  const obj = objectSnap(input, p, from, null)
  if (obj) return obj
  if (options.grid && input.gridStep > 0) {
    const s = input.gridStep
    return { point: { x: Math.round(p.x / s) * s, y: Math.round(p.y / s) * s }, kind: 'grid' }
  }
  return { point: { x: p.x, y: p.y }, kind: 'none' }
}

function objectSnap(input: SnapInput, pos: Vec2, from: Vec2 | null, ray: Vec2 | null): SnapResult | null {
  const { graph: g, options: o } = input
  const tol = input.tolerance
  const tol2 = tol * tol
  const exN = input.excludeNodes
  const exW = input.excludeWalls

  if (o.endpoints) {
    let bestId: Id | null = null
    let bestD = tol2
    for (const id in g.nodes) {
      if (exN?.has(id)) continue
      const n = g.nodes[id]!
      const dx = n.x - pos.x
      const dy = n.y - pos.y
      const d = dx * dx + dy * dy
      if (d <= bestD) {
        bestD = d
        bestId = id
      }
    }
    if (bestId !== null) {
      const n = g.nodes[bestId]!
      return { point: { x: n.x, y: n.y }, kind: 'endpoint', nodeId: bestId, guide: from && ray ? { a: from, b: { x: n.x, y: n.y } } : null }
    }
  }

  if (!(o.intersections || o.midpoints || o.perpendicular || o.onWall)) return null

  // Walls whose centre line passes within tol of pos.
  const near: NearWall[] = []
  for (const id in g.walls) {
    if (exW?.has(id)) continue
    const w = g.walls[id]!
    if (exN && (exN.has(w.a) || exN.has(w.b))) continue
    const A = g.nodes[w.a]
    const B = g.nodes[w.b]
    if (!A || !B) continue
    if (pos.x < Math.min(A.x, B.x) - tol || pos.x > Math.max(A.x, B.x) + tol) continue
    if (pos.y < Math.min(A.y, B.y) - tol || pos.y > Math.max(A.y, B.y) + tol) continue
    const L = Math.hypot(B.x - A.x, B.y - A.y)
    if (L < 1e-9) continue
    const c = closestOnSegment(pos, A, B)
    const d = Math.hypot(c.point.x - pos.x, c.point.y - pos.y)
    if (d > tol) continue
    near.push({ id, A, B, L, c: c.point, t: c.t, d })
  }
  if (near.length === 0) return null

  const guideTo = (b: Vec2) => (from && ray ? { a: { x: from.x, y: from.y }, b: { x: b.x, y: b.y } } : null)

  if (o.intersections && near.length > 1) {
    let best: SnapResult | null = null
    let bestD = tol
    const m = Math.min(near.length, 32)
    for (let i = 0; i < m; i++) {
      for (let j = i + 1; j < m; j++) {
        const w1 = near[i]!
        const w2 = near[j]!
        const si = segmentIntersect(w1.A, w1.B, w2.A, w2.B)
        if (!si) continue
        const d = Math.hypot(si.point.x - pos.x, si.point.y - pos.y)
        if (d <= bestD) {
          bestD = d
          best = { point: si.point, kind: 'intersection', wallId: w1.id, along: si.t * w1.L, guide: guideTo(si.point) }
        }
      }
    }
    if (best) return best
  }

  if (o.midpoints) {
    let best: SnapResult | null = null
    let bestD = tol
    for (const w of near) {
      const mx = (w.A.x + w.B.x) / 2
      const my = (w.A.y + w.B.y) / 2
      const d = Math.hypot(mx - pos.x, my - pos.y)
      if (d <= bestD) {
        bestD = d
        best = { point: { x: mx, y: my }, kind: 'midpoint', wallId: w.id, along: w.L / 2, guide: guideTo({ x: mx, y: my }) }
      }
    }
    if (best) return best
  }

  if (o.perpendicular && from) {
    let best: SnapResult | null = null
    let bestD = tol
    for (const w of near) {
      const ux = (w.B.x - w.A.x) / w.L
      const uy = (w.B.y - w.A.y) / w.L
      const s = (from.x - w.A.x) * ux + (from.y - w.A.y) * uy
      if (s < 0 || s > w.L) continue
      const F = { x: w.A.x + ux * s, y: w.A.y + uy * s }
      if (Math.hypot(F.x - from.x, F.y - from.y) < 1e-6) continue
      const d = Math.hypot(F.x - pos.x, F.y - pos.y)
      if (d <= bestD) {
        bestD = d
        best = { point: F, kind: 'perpendicular', wallId: w.id, along: s, guide: { a: { x: from.x, y: from.y }, b: { x: F.x, y: F.y } } }
      }
    }
    if (best) return best
  }

  if (o.onWall) {
    let best: SnapResult | null = null
    let bestD = tol
    for (const w of near) {
      let pt = w.c
      let t = w.t
      if (from && ray) {
        // Intersection of the ray's line with the wall centre line (fallback: closest point).
        const ex = w.B.x - w.A.x
        const ey = w.B.y - w.A.y
        const den = ray.x * ey - ray.y * ex
        if (Math.abs(den) > 1e-12) {
          const u = ((w.A.x - from.x) * ray.y - (w.A.y - from.y) * ray.x) / den
          if (u < 0 || u > 1) continue
          pt = { x: w.A.x + ex * u, y: w.A.y + ey * u }
          t = u
        }
      }
      const d = Math.hypot(pt.x - pos.x, pt.y - pos.y)
      if (d <= bestD) {
        bestD = d
        best = { point: { x: pt.x, y: pt.y }, kind: 'onwall', wallId: w.id, along: t * w.L, guide: guideTo(pt) }
      }
    }
    if (best) return best
  }
  return null
}
