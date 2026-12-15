import type { Id, Vec2 } from '../model/types'
import type { WallGraph } from './walls'
import { closestOnSegment, segmentIntersect } from './vec'
import { intersectPaths, pathBounds, pathClosest, pathPoint, wallPath, type Path } from './arc'

/** Readable names of snap kinds (status bar and the label beside the cursor). */
export const SNAP_NAMES: Record<string, string> = {
  none: '—',
  grid: 'Grid',
  endpoint: 'Endpoint',
  midpoint: 'Midpoint',
  intersection: 'Intersection',
  perpendicular: 'Perpendicular',
  onwall: 'On wall',
  angle: 'Angle',
  extension: 'Extension',
  tracking: 'Tracking',
}

/** Shift locks drawing directions to multiples of this angle (spec 5.3). */
export const ANGLE_STEP = 15

export type SnapKind =
  | 'none'
  | 'grid'
  | 'endpoint'
  | 'midpoint'
  | 'intersection'
  | 'perpendicular'
  | 'onwall'
  | 'angle'
  | 'extension'
  | 'tracking'

export interface SnapOptions {
  grid: boolean
  endpoints: boolean
  midpoints: boolean
  intersections: boolean
  perpendicular: boolean
  onWall: boolean
  /** Horizontal/vertical tracking guides through nearby wall endpoints (object snap tracking). */
  tracking?: boolean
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
  /** Extra tracking sources besides wall endpoints and `from` (e.g. earlier points of a polygon). */
  trackPoints?: Vec2[]
  /** Only wall endpoints within this distance of the cursor act as tracking sources (default ∞). */
  trackRadius?: number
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
  /** Tracking guides: source point → snapped point (one or two lines). */
  tracks?: { from: Vec2; to: Vec2; axis: 'h' | 'v' }[]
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
  /** Centre line; `path.arc` is set for a curved wall (L is then the arc length). */
  path: Path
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
    const tr = options.tracking ? trackOnRay(input, from, u, q) : null
    if (tr) return tr
    let l = t
    if (options.grid && input.gridStep > 0) l = Math.round(l / input.gridStep) * input.gridStep
    const point = { x: from.x + u.x * l, y: from.y + u.y * l }
    return { point, kind: 'angle', guide: { a: { x: from.x, y: from.y }, b: point } }
  }
  const obj = objectSnap(input, p, from, null, !!options.tracking)
  if (obj) return obj
  if (options.tracking) {
    const tr = track(input, p)
    if (tr) return tr
  }
  if (options.onWall) {
    const ow = objectSnap({ ...input, options: { ...options, endpoints: false, intersections: false, midpoints: false, perpendicular: false } }, p, from, null)
    if (ow) return ow
  }
  if (options.grid && input.gridStep > 0) {
    const s = input.gridStep
    return { point: { x: Math.round(p.x / s) * s, y: Math.round(p.y / s) * s }, kind: 'grid' }
  }
  return { point: { x: p.x, y: p.y }, kind: 'none' }
}

function objectSnap(input: SnapInput, pos: Vec2, from: Vec2 | null, ray: Vec2 | null, deferOnWall = false): SnapResult | null {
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
    if (w.sagitta !== undefined) {
      const path = wallPath(A, B, w.sagitta)
      if (path.arc) {
        const bb = pathBounds(path)
        if (pos.x < bb.minX - tol || pos.x > bb.maxX + tol || pos.y < bb.minY - tol || pos.y > bb.maxY + tol) continue
        const c = pathClosest(path, pos)
        if (c.dist > tol) continue
        near.push({ id, A, B, L: path.length, c: c.point, t: c.t, d: c.dist, path })
        continue
      }
    }
    if (pos.x < Math.min(A.x, B.x) - tol || pos.x > Math.max(A.x, B.x) + tol) continue
    if (pos.y < Math.min(A.y, B.y) - tol || pos.y > Math.max(A.y, B.y) + tol) continue
    const L = Math.hypot(B.x - A.x, B.y - A.y)
    if (L < 1e-9) continue
    const c = closestOnSegment(pos, A, B)
    const d = Math.hypot(c.point.x - pos.x, c.point.y - pos.y)
    if (d > tol) continue
    near.push({ id, A, B, L, c: c.point, t: c.t, d, path: { a: A, b: B, arc: null, length: L } })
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
        const xs = w1.path.arc || w2.path.arc ? intersectPaths(w1.path, w2.path) : []
        if (!w1.path.arc && !w2.path.arc) {
          const si = segmentIntersect(w1.A, w1.B, w2.A, w2.B)
          if (si) xs.push({ point: si.point, t: si.t, u: si.u })
        }
        for (const si of xs) {
          const d = Math.hypot(si.point.x - pos.x, si.point.y - pos.y)
          if (d <= bestD) {
            bestD = d
            best = { point: si.point, kind: 'intersection', wallId: w1.id, along: si.t * w1.L, guide: guideTo(si.point) }
          }
        }
      }
    }
    if (best) return best
  }

  if (o.midpoints) {
    let best: SnapResult | null = null
    let bestD = tol
    for (const w of near) {
      // the middle of the arc for a curved wall
      const m = w.path.arc ? pathPoint(w.path, 0.5) : { x: (w.A.x + w.B.x) / 2, y: (w.A.y + w.B.y) / 2 }
      const mx = m.x
      const my = m.y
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
      if (w.path.arc) {
        // foot of the perpendicular on an arc: the radial projection of `from`
        const c = pathClosest(w.path, from)
        if (c.t <= 0 || c.t >= 1 || c.dist < 1e-6) continue
        const d = Math.hypot(c.point.x - pos.x, c.point.y - pos.y)
        if (d <= bestD) {
          bestD = d
          best = { point: c.point, kind: 'perpendicular', wallId: w.id, along: c.along, guide: { a: { x: from.x, y: from.y }, b: { x: c.point.x, y: c.point.y } } }
        }
        continue
      }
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

  if (o.onWall && !deferOnWall) {
    let best: SnapResult | null = null
    let bestD = tol
    for (const w of near) {
      let pt = w.c
      let t = w.t
      if (from && ray && w.path.arc) {
        // where the ray's line crosses the arc (nearest to the cursor), else the closest point
        const far = 1e7
        const xs = intersectPaths(wallPath({ x: from.x - ray.x * far, y: from.y - ray.y * far }, { x: from.x + ray.x * far, y: from.y + ray.y * far }), w.path)
        let bx: { point: Vec2; u: number } | null = null
        for (const x of xs) if (!bx || Math.hypot(x.point.x - pos.x, x.point.y - pos.y) < Math.hypot(bx.point.x - pos.x, bx.point.y - pos.y)) bx = x
        if (!bx) continue
        pt = bx.point
        t = bx.u
      } else if (from && ray) {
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

// ---------------------------------------------------------------------------------------------
// Object snap tracking: horizontal / vertical alignment with nearby wall endpoints.
// ---------------------------------------------------------------------------------------------

interface Align {
  /** coordinate of the tracking line (x for 'v', y for 'h') */
  c: number
  src: Vec2
  /** distance of the cursor to the line */
  d: number
}

/** Best vertical (x = const) and horizontal (y = const) tracking lines within tolerance of `p`. */
function alignments(input: SnapInput, p: Vec2): { v: Align | null; h: Align | null } {
  const tol = input.tolerance
  const r2 = input.trackRadius !== undefined ? input.trackRadius * input.trackRadius : Infinity
  const exN = input.excludeNodes
  let v: Align | null = null
  let h: Align | null = null
  const consider = (src: Vec2) => {
    const dx = Math.abs(p.x - src.x)
    const dy = Math.abs(p.y - src.y)
    // the source itself (cursor right on it) is an endpoint snap, not tracking
    if (dx < 1e-6 && dy < 1e-6) return
    // prefer the closest line; among equally close lines, the nearest source
    if (dx <= tol && dy > tol && (!v || dx < v.d - 1e-9 || (Math.abs(dx - v.d) <= 1e-9 && dy < Math.abs(p.y - v.src.y))))
      v = { c: src.x, src: { x: src.x, y: src.y }, d: dx }
    if (dy <= tol && dx > tol && (!h || dy < h.d - 1e-9 || (Math.abs(dy - h.d) <= 1e-9 && dx < Math.abs(p.x - h.src.x))))
      h = { c: src.y, src: { x: src.x, y: src.y }, d: dy }
  }
  const g = input.graph
  for (const id in g.nodes) {
    if (exN?.has(id)) continue
    const n = g.nodes[id]!
    const ddx = n.x - p.x
    const ddy = n.y - p.y
    if (ddx * ddx + ddy * ddy > r2) continue
    consider(n)
  }
  if (input.from) consider(input.from)
  if (input.trackPoints) for (const t of input.trackPoints) consider(t)
  return { v, h }
}

function track(input: SnapInput, p: Vec2): SnapResult | null {
  const { v, h } = alignments(input, p)
  if (!v && !h) return null
  if (v && h) {
    const point = { x: v.c, y: h.c }
    return {
      point,
      kind: 'tracking',
      ...wallThrough(input, point),
      tracks: [
        { from: v.src, to: point, axis: 'v' },
        { from: h.src, to: point, axis: 'h' },
      ],
    }
  }
  const a = (v ?? h)!
  const axis: 'v' | 'h' = v ? 'v' : 'h'
  // Tracking line crossing a nearby wall: snap to that crossing.
  const onWall = input.options.onWall ? trackLineOnWall(input, p, axis, a.c) : null
  if (onWall) return { ...onWall, kind: 'tracking', tracks: [{ from: a.src, to: onWall.point, axis }] }
  let free = axis === 'v' ? p.y : p.x
  if (input.options.grid && input.gridStep > 0) free = Math.round(free / input.gridStep) * input.gridStep
  const point = axis === 'v' ? { x: a.c, y: free } : { x: free, y: a.c }
  return { point, kind: 'tracking', ...wallThrough(input, point), tracks: [{ from: a.src, to: point, axis }] }
}

/** The wall whose centre line passes through `pt` (so tools connect to it), if any. */
function wallThrough(input: SnapInput, pt: Vec2): { wallId?: Id; along?: number } {
  const g = input.graph
  for (const id in g.walls) {
    if (input.excludeWalls?.has(id)) continue
    const w = g.walls[id]!
    if (input.excludeNodes && (input.excludeNodes.has(w.a) || input.excludeNodes.has(w.b))) continue
    const A = g.nodes[w.a]
    const B = g.nodes[w.b]
    if (!A || !B) continue
    const c = pathClosest(wallPath(A, B, w.sagitta), pt)
    if (c.dist < 0.01 && c.t > 0 && c.t < 1) return { wallId: id, along: c.along }
  }
  return {}
}

/** Intersection of the tracking line (x = c or y = c) with a wall centre line near p. */
function trackLineOnWall(input: SnapInput, p: Vec2, axis: 'v' | 'h', c: number): { point: Vec2; wallId: Id; along: number } | null {
  const g = input.graph
  const tol = input.tolerance
  const exN = input.excludeNodes
  const exW = input.excludeWalls
  let best: { point: Vec2; wallId: Id; along: number } | null = null
  let bestD = tol
  for (const id in g.walls) {
    if (exW?.has(id)) continue
    const w = g.walls[id]!
    if (exN && (exN.has(w.a) || exN.has(w.b))) continue
    const A = g.nodes[w.a]
    const B = g.nodes[w.b]
    if (!A || !B) continue
    if (w.sagitta !== undefined) {
      const path = wallPath(A, B, w.sagitta)
      if (path.arc) {
        const bb = pathBounds(path)
        const line = axis === 'v' ? wallPath({ x: c, y: bb.minY - 1 }, { x: c, y: bb.maxY + 1 }) : wallPath({ x: bb.minX - 1, y: c }, { x: bb.maxX + 1, y: c })
        for (const x of intersectPaths(line, path)) {
          const d = Math.hypot(x.point.x - p.x, x.point.y - p.y)
          if (d <= bestD) {
            bestD = d
            best = { point: x.point, wallId: id, along: x.u * path.length }
          }
        }
        continue
      }
    }
    const a0 = axis === 'v' ? A.x : A.y
    const b0 = axis === 'v' ? B.x : B.y
    if (Math.abs(b0 - a0) < 1e-9) continue // parallel to the tracking line
    const t = (c - a0) / (b0 - a0)
    if (t < 0 || t > 1) continue
    const point = { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t }
    const d = Math.hypot(point.x - p.x, point.y - p.y)
    if (d <= bestD) {
      bestD = d
      best = { point, wallId: id, along: t * Math.hypot(B.x - A.x, B.y - A.y) }
    }
  }
  return best
}

/** Angle lock + tracking: where the locked ray from `from` crosses a tracking line near q. */
function trackOnRay(input: SnapInput, from: Vec2, u: Vec2, q: Vec2): SnapResult | null {
  const { v, h } = alignments(input, q)
  let best: SnapResult | null = null
  let bestD = input.tolerance
  const tryLine = (a: Align | null, axis: 'v' | 'h') => {
    if (!a) return
    const du = axis === 'v' ? u.x : u.y
    if (Math.abs(du) < 1e-9) return // ray parallel to the line
    const l = (a.c - (axis === 'v' ? from.x : from.y)) / du
    if (l <= 0) return
    const point = { x: from.x + u.x * l, y: from.y + u.y * l }
    const d = Math.hypot(point.x - q.x, point.y - q.y)
    if (d <= bestD) {
      bestD = d
      best = { point, kind: 'tracking', guide: { a: { x: from.x, y: from.y }, b: point }, tracks: [{ from: a.src, to: point, axis }] }
    }
  }
  tryLine(v, 'v')
  tryLine(h, 'h')
  return best
}
