import type { Vec2 } from '../model/types'

export const EPS = 1e-9

export const v = (x: number, y: number): Vec2 => ({ x, y })
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, y: a.y * s })
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x
export const len = (a: Vec2): number => Math.hypot(a.x, a.y)
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y)
export const dist2 = (a: Vec2, b: Vec2): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
export const mid = (a: Vec2, b: Vec2): Vec2 => lerp(a, b, 0.5)
export const eq = (a: Vec2, b: Vec2, eps = 1e-6): boolean => Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps

export const norm = (a: Vec2): Vec2 => {
  const l = len(a)
  return l < EPS ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l }
}

/** Left-hand perpendicular in a y-down world (rotates +90° on screen counter-clockwise visually). */
export const perp = (a: Vec2): Vec2 => ({ x: -a.y, y: a.x })

export const angle = (a: Vec2): number => Math.atan2(a.y, a.x)

export const rotate = (p: Vec2, rad: number, origin: Vec2 = { x: 0, y: 0 }): Vec2 => {
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  const dx = p.x - origin.x
  const dy = p.y - origin.y
  return { x: origin.x + dx * c - dy * s, y: origin.y + dx * s + dy * c }
}

export const fromAngle = (rad: number, length = 1): Vec2 => ({ x: Math.cos(rad) * length, y: Math.sin(rad) * length })

/** Closest point on segment ab to p, with parameter t in [0,1]. */
export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number } {
  const ab = sub(b, a)
  const l2 = dot(ab, ab)
  if (l2 < EPS) return { point: { ...a }, t: 0 }
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2))
  return { point: lerp(a, b, t), t }
}

/** Intersection of infinite lines (p1 + t*d1) and (p2 + u*d2). Null if parallel. */
export function lineIntersect(p1: Vec2, d1: Vec2, p2: Vec2, d2: Vec2): Vec2 | null {
  const den = cross(d1, d2)
  if (Math.abs(den) < 1e-12) return null
  const t = cross(sub(p2, p1), d2) / den
  return add(p1, scale(d1, t))
}

/** Proper segment intersection (including endpoints touching). */
export function segmentIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): { point: Vec2; t: number; u: number } | null {
  const r = sub(b, a)
  const s = sub(d, c)
  const den = cross(r, s)
  if (Math.abs(den) < 1e-12) return null
  const qp = sub(c, a)
  const t = cross(qp, s) / den
  const u = cross(qp, r) / den
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null
  return { point: add(a, scale(r, t)), t, u }
}

export const deg = (rad: number) => (rad * 180) / Math.PI
export const rad = (deg: number) => (deg * Math.PI) / 180
