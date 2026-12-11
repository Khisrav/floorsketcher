// Circular-arc walls. A wall is curved when it has a `sagitta`: the signed distance (mm) of the
// arc's midpoint from the chord midpoint, positive towards the left of a->b (+perp(dir), the same
// "left" as wall outlines). |sagitta| is capped at half the chord (a semicircle).
// Everything here is pure; walls without a sagitta are plain segments ("paths" cover both).
import type { Vec2 } from '../model/types'
import { closestOnSegment, segmentIntersect } from './vec'

export interface Arc {
  a: Vec2
  b: Vec2
  center: Vec2
  radius: number
  /** Angle of `a` seen from the centre (rad, atan2 in y-down world). */
  start: number
  /** Signed angle from a to b (|sweep| <= PI). */
  sweep: number
  /** Arc length (mm). */
  length: number
  /** The (clamped) sagitta it was built from. */
  sagitta: number
}

/** Sagittas below this (mm) are treated as straight. */
export const MIN_SAGITTA = 1
/** Max distance (mm) between an arc and the chords of its polyline approximation. */
const ARC_TOL = 1.5

const TWO_PI = Math.PI * 2
/** Wrap an angle into (-PI, PI]. */
const wrap = (x: number) => x - TWO_PI * Math.floor((x + Math.PI) / TWO_PI)

/** Largest allowed |sagitta| for a chord between a and b (a semicircle). */
export const maxSagitta = (a: Vec2, b: Vec2) => Math.hypot(b.x - a.x, b.y - a.y) / 2

export function isCurved(s: number | undefined): s is number {
  return s !== undefined && Math.abs(s) >= MIN_SAGITTA
}

/** Arc from a to b with the given sagitta, or null when that is (nearly) straight. */
export function makeArc(a: Vec2, b: Vec2, sagitta: number | undefined): Arc | null {
  if (!isCurved(sagitta)) return null
  const dx = b.x - a.x
  const dy = b.y - a.y
  const c = Math.hypot(dx, dy)
  if (c < 1) return null
  const s = Math.max(-c / 2, Math.min(c / 2, sagitta))
  const as = Math.abs(s)
  const R = (c * c) / 4 / (2 * as) + as / 2
  const nx = -dy / c
  const ny = dx / c
  const k = s - Math.sign(s) * R
  const center = { x: (a.x + b.x) / 2 + nx * k, y: (a.y + b.y) / 2 + ny * k }
  const start = Math.atan2(a.y - center.y, a.x - center.x)
  const end = Math.atan2(b.y - center.y, b.x - center.x)
  // the arc passes through the midpoint mid + n*s: pick the sweep direction that does
  const mAng = Math.atan2((a.y + b.y) / 2 + ny * s - center.y, (a.x + b.x) / 2 + nx * s - center.x)
  let sweep = wrap(end - start)
  if (Math.abs(wrap(mAng - (start + sweep / 2))) > 1e-6) sweep = sweep > 0 ? sweep - TWO_PI : sweep + TWO_PI
  return { a, b, center, radius: R, start, sweep, length: R * Math.abs(sweep), sagitta: s }
}

/** Point at parameter t (0 = a, 1 = b), offset by `off` along the left normal of the travel direction. */
export function arcPoint(arc: Arc, t: number, off = 0): Vec2 {
  const ang = arc.start + arc.sweep * t
  // left normal points away from the centre when the arc turns clockwise on screen (sweep > 0 is
  // clockwise in y-down), towards it otherwise
  const r = arc.radius - Math.sign(arc.sweep) * off
  return { x: arc.center.x + Math.cos(ang) * r, y: arc.center.y + Math.sin(ang) * r }
}

/** Unit tangent at t, in the direction of travel a -> b. */
export function arcTangent(arc: Arc, t: number): Vec2 {
  const ang = arc.start + arc.sweep * t
  const s = Math.sign(arc.sweep)
  return { x: -Math.sin(ang) * s, y: Math.cos(ang) * s }
}

/** Parameter (unclamped, 0..1 on the arc) of the point on the arc's circle closest to p. */
export function arcParam(arc: Arc, p: Vec2): number {
  const ang = Math.atan2(p.y - arc.center.y, p.x - arc.center.x)
  const d = wrap(ang - arc.start - arc.sweep / 2) + arc.sweep / 2
  return d / arc.sweep
}

/** Closest point on the arc (clamped to its ends). `along` is the arc length from a. */
export function arcClosest(arc: Arc, p: Vec2): { t: number; point: Vec2; along: number; dist: number } {
  const t = Math.max(0, Math.min(1, arcParam(arc, p)))
  const point = arcPoint(arc, t)
  return { t, point, along: t * arc.length, dist: Math.hypot(p.x - point.x, p.y - point.y) }
}

/** Number of polyline steps for the whole arc. */
export function arcSteps(arc: Arc): number {
  const step = 2 * Math.acos(Math.max(-1, 1 - ARC_TOL / Math.max(arc.radius, ARC_TOL)))
  return Math.max(4, Math.min(96, Math.ceil(Math.abs(arc.sweep) / Math.max(step, 1e-3))))
}

/**
 * Polyline points of the arc offset by `off`, at the arc's fixed sample parameters strictly between
 * t0 and t1 (both faces of a wall and the rooms beside it use the same samples, so they meet exactly).
 */
export function arcSamples(arc: Arc, off: number, t0: number, t1: number): Vec2[] {
  const n = arcSteps(arc)
  const out: Vec2[] = []
  const eps = 0.25 / n
  for (let k = 1; k < n; k++) {
    const t = k / n
    if (t > t0 + eps && t < t1 - eps) out.push(arcPoint(arc, t, off))
  }
  return out
}

/** The whole arc as a polyline (ends included), offset by `off`. */
export function arcPolyline(arc: Arc, off = 0): Vec2[] {
  return [arcPoint(arc, 0, off), ...arcSamples(arc, off, 0, 1), arcPoint(arc, 1, off)]
}

/** Sagitta of the part of an arc between t0 and t1 (same side as the arc). */
export function subArcSagitta(arc: Arc, t0: number, t1: number): number {
  const half = (Math.abs(arc.sweep) * Math.abs(t1 - t0)) / 2
  return Math.sign(arc.sagitta) * arc.radius * (1 - Math.cos(half))
}

/** Sagitta that makes the arc from a to b pass as close as possible to p (the bend handle). */
export function sagittaToward(a: Vec2, b: Vec2, p: Vec2): number {
  const c = Math.hypot(b.x - a.x, b.y - a.y)
  if (c < 1) return 0
  const s = ((p.x - (a.x + b.x) / 2) * -(b.y - a.y) + (p.y - (a.y + b.y) / 2) * (b.x - a.x)) / c
  return Math.max(-c / 2, Math.min(c / 2, s))
}

// ---------------------------------------------------------------------------------------------
// Paths: a wall's centre line, straight or curved
// ---------------------------------------------------------------------------------------------

export type Path = { a: Vec2; b: Vec2; arc: Arc | null; length: number }

export function wallPath(a: Vec2, b: Vec2, sagitta?: number): Path {
  const arc = makeArc(a, b, sagitta)
  return { a, b, arc, length: arc ? arc.length : Math.hypot(b.x - a.x, b.y - a.y) }
}

export function pathPoint(p: Path, t: number): Vec2 {
  return p.arc ? arcPoint(p.arc, t) : { x: p.a.x + (p.b.x - p.a.x) * t, y: p.a.y + (p.b.y - p.a.y) * t }
}

/** Unit direction of travel at t. */
export function pathTangent(p: Path, t: number): Vec2 {
  if (p.arc) return arcTangent(p.arc, t)
  const L = p.length || 1
  return { x: (p.b.x - p.a.x) / L, y: (p.b.y - p.a.y) / L }
}

/** Closest point on the path; t in 0..1, `along` in mm from a. */
export function pathClosest(p: Path, q: Vec2): { t: number; point: Vec2; along: number; dist: number } {
  if (p.arc) return arcClosest(p.arc, q)
  const c = closestOnSegment(q, p.a, p.b)
  return { t: c.t, point: c.point, along: c.t * p.length, dist: Math.hypot(q.x - c.point.x, q.y - c.point.y) }
}

/** Bounding box of a path (arcs include their bulge). */
export function pathBounds(p: Path): { minX: number; minY: number; maxX: number; maxY: number } {
  const pts = p.arc ? [p.a, p.b, arcPoint(p.arc, 0.25), arcPoint(p.arc, 0.5), arcPoint(p.arc, 0.75)] : [p.a, p.b]
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const q of pts) {
    minX = Math.min(minX, q.x)
    minY = Math.min(minY, q.y)
    maxX = Math.max(maxX, q.x)
    maxY = Math.max(maxY, q.y)
  }
  // between the quarter points an arc of <= 180° bulges by at most R(1 - cos(sweep/8))
  const pad = p.arc ? p.arc.radius * (1 - Math.cos(Math.abs(p.arc.sweep) / 8)) : 0
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad }
}

/** Intersections of a segment (s0 -> s1) with a circle, as segment parameters u in [0, 1]. */
function segCircle(s0: Vec2, s1: Vec2, c: Vec2, r: number): number[] {
  const dx = s1.x - s0.x
  const dy = s1.y - s0.y
  const fx = s0.x - c.x
  const fy = s0.y - c.y
  const A = dx * dx + dy * dy
  if (A < 1e-12) return []
  const B = 2 * (fx * dx + fy * dy)
  const C = fx * fx + fy * fy - r * r
  const disc = B * B - 4 * A * C
  if (disc < 0) return []
  const sq = Math.sqrt(disc)
  const out = [(-B - sq) / (2 * A), (-B + sq) / (2 * A)].filter((u) => u >= -1e-9 && u <= 1 + 1e-9)
  return disc < 1e-12 ? out.slice(0, 1) : out
}

/** Intersections of two circles. */
function circleCircle(c0: Vec2, r0: number, c1: Vec2, r1: number): Vec2[] {
  const dx = c1.x - c0.x
  const dy = c1.y - c0.y
  const d = Math.hypot(dx, dy)
  if (d < 1e-9 || d > r0 + r1 || d < Math.abs(r0 - r1)) return []
  const a = (r0 * r0 - r1 * r1 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, r0 * r0 - a * a))
  const mx = c0.x + (dx * a) / d
  const my = c0.y + (dy * a) / d
  if (h < 1e-9) return [{ x: mx, y: my }]
  return [
    { x: mx - (dy * h) / d, y: my + (dx * h) / d },
    { x: mx + (dy * h) / d, y: my - (dx * h) / d },
  ]
}

const onArc = (t: number) => t >= -1e-9 && t <= 1 + 1e-9

/** Crossing points of two paths with their parameters on each (collinear overlaps are not reported). */
export function intersectPaths(p: Path, q: Path): { point: Vec2; t: number; u: number }[] {
  if (!p.arc && !q.arc) {
    const si = segmentIntersect(p.a, p.b, q.a, q.b)
    return si ? [{ point: si.point, t: si.t, u: si.u }] : []
  }
  if (p.arc && q.arc) {
    const out: { point: Vec2; t: number; u: number }[] = []
    for (const x of circleCircle(p.arc.center, p.arc.radius, q.arc.center, q.arc.radius)) {
      const t = arcParam(p.arc, x)
      const u = arcParam(q.arc, x)
      if (onArc(t) && onArc(u)) out.push({ point: x, t, u })
    }
    return out
  }
  // one segment, one arc
  const seg = p.arc ? q : p
  const arc = (p.arc ?? q.arc)!
  const out: { point: Vec2; t: number; u: number }[] = []
  for (const s of segCircle(seg.a, seg.b, arc.center, arc.radius)) {
    const x = { x: seg.a.x + (seg.b.x - seg.a.x) * s, y: seg.a.y + (seg.b.y - seg.a.y) * s }
    const v = arcParam(arc, x)
    if (!onArc(v)) continue
    out.push(p.arc ? { point: x, t: v, u: s } : { point: x, t: s, u: v })
  }
  return out
}

/** Arc of a wall in a graph (null when the wall is straight or its nodes are missing). */
export function wallArc(g: { nodes: Record<string, Vec2> }, w: { a: string; b: string; sagitta?: number }): Arc | null {
  if (!isCurved(w.sagitta)) return null
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  return a && b ? makeArc(a, b, w.sagitta) : null
}

/** Centre-line path of a wall in a graph (null when a node is missing). */
export function pathOfWall(g: { nodes: Record<string, Vec2> }, w: { a: string; b: string; sagitta?: number }): Path | null {
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  return a && b ? wallPath(a, b, w.sagitta) : null
}
