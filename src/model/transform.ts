// Pure 2D affine transforms of document entities (move / rotate / mirror). No store access.
import type { Block, Dimension, Opening, Room, TextNote, Vec2 } from './types'
import { dist, norm, perp, sub } from '../geometry/vec'

/** Affine map p -> (a·x + c·y + e, b·x + d·y + f). Linear part [[a c],[b d]] must be orthonormal for entity transforms. */
export interface Affine {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
}

export const IDENTITY: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }

export function translation(dx: number, dy: number): Affine {
  return { a: 1, b: 0, c: 0, d: 1, e: dx, f: dy }
}

/** Rotation by `rad` radians in world coordinates (y-down: positive = clockwise on screen) about `center`. */
export function rotation(rad: number, center: Vec2 = { x: 0, y: 0 }): Affine {
  let c = Math.cos(rad)
  let s = Math.sin(rad)
  // exact values for multiples of 90° keep coordinates clean
  if (Math.abs(c) < 1e-12) c = 0
  if (Math.abs(s) < 1e-12) s = 0
  if (Math.abs(Math.abs(c) - 1) < 1e-12) c = Math.sign(c)
  if (Math.abs(Math.abs(s) - 1) < 1e-12) s = Math.sign(s)
  return { a: c, b: s, c: -s, d: c, e: center.x - c * center.x + s * center.y, f: center.y - s * center.x - c * center.y }
}

/**
 * Mirror about an axis through `center`. 'horizontal' flips left↔right (reflect across the vertical
 * line x = center.x); 'vertical' flips top↔bottom (reflect across y = center.y).
 */
export function mirror(axis: 'horizontal' | 'vertical', center: Vec2 = { x: 0, y: 0 }): Affine {
  return axis === 'horizontal'
    ? { a: -1, b: 0, c: 0, d: 1, e: 2 * center.x, f: 0 }
    : { a: 1, b: 0, c: 0, d: -1, e: 0, f: 2 * center.y }
}

export function applyAffine(m: Affine, p: Vec2): Vec2 {
  return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f }
}

/** Linear part only (directions / offsets). */
export function applyLinear(m: Affine, v: Vec2): Vec2 {
  return { x: m.a * v.x + m.c * v.y, y: m.b * v.x + m.d * v.y }
}

export function isReflection(m: Affine): boolean {
  return m.a * m.d - m.b * m.c < 0
}

export function isTranslation(m: Affine): boolean {
  return m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1
}

const DEG = 180 / Math.PI
const RAD = Math.PI / 180

/** Normalise an angle in degrees to (-180, 180], rounding away float noise. */
export function normDeg(a: number): number {
  let r = ((a % 360) + 360) % 360
  if (r > 180) r -= 360
  const rounded = Math.round(r * 1e9) / 1e9
  return Object.is(rounded, -0) ? 0 : rounded
}

const angleOf = (v: Vec2) => Math.atan2(v.y, v.x) * DEG

export function transformPoint(p: Vec2, m: Affine): Vec2 {
  return applyAffine(m, p)
}

/** Block: centre moves; rotation follows; a reflection toggles `mirrored`. Matches `translate rotate scale(-1 1)`. */
export function transformBlock(b: Block, m: Affine): Block {
  const c = applyAffine(m, b)
  if (isTranslation(m)) return { ...b, x: c.x, y: c.y }
  const t = b.rotation * RAD
  const ax = { x: Math.cos(t), y: Math.sin(t) }
  if (isReflection(m)) {
    // R(α)·S' = L·R(θ)·S  with S·S'⁻¹ = diag(-1,1)  =>  α = angle(L·(-cosθ, -sinθ))
    const v = applyLinear(m, { x: -ax.x, y: -ax.y })
    return { ...b, x: c.x, y: c.y, rotation: normDeg(angleOf(v)), mirrored: !b.mirrored }
  }
  return { ...b, x: c.x, y: c.y, rotation: normDeg(angleOf(applyLinear(m, ax))) }
}

/** Approximate local text box (matches hit testing): x ∈ [0, w], y ∈ [-size, 0.3·size]. */
export function textBoxSize(t: Pick<TextNote, 'text' | 'size'>): { w: number; top: number; bottom: number } {
  const longest = t.text.split('\n').reduce((m, l) => Math.max(m, l.length), 0)
  return { w: Math.max(t.size, longest * t.size * 0.6), top: -t.size, bottom: t.size * 0.3 }
}

/** Text: rotates with the selection; under reflection the box is mirrored but the text stays readable. */
export function transformText(t: TextNote, m: Affine): TextNote {
  if (isTranslation(m)) {
    const p = applyAffine(m, t)
    return { ...t, x: p.x, y: p.y }
  }
  const th = t.rotation * RAD
  const dir = { x: Math.cos(th), y: Math.sin(th) }
  if (!isReflection(m)) {
    const p = applyAffine(m, t)
    return { ...t, x: p.x, y: p.y, rotation: normDeg(angleOf(applyLinear(m, dir))) }
  }
  // Reflection: map the box centre, then choose a readable direction.
  const { w, top, bottom } = textBoxSize(t)
  const lc = { x: w / 2, y: (top + bottom) / 2 }
  const rot = (v: Vec2, a: number) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) })
  const lcw = rot(lc, th)
  const centre = applyAffine(m, { x: t.x + lcw.x, y: t.y + lcw.y })
  // mirrored baseline direction; keep it reading left-to-right so the text stays legible
  let a = angleOf(applyLinear(m, dir))
  if (Math.cos(a * RAD) < -1e-9) a += 180
  const na = normDeg(a)
  const off = rot(lc, na * RAD)
  return { ...t, x: centre.x - off.x, y: centre.y - off.y, rotation: na }
}

/** Dimension: points transform; kind/offset are re-derived so the dimension line keeps its world position. */
export function transformDimension(d: Dimension, m: Affine): Dimension {
  const points = d.points.map((p) => applyAffine(m, p))
  if (isTranslation(m)) return { ...d, points }
  const p0 = d.points[0]
  const pN = d.points[d.points.length - 1]
  const oldDir =
    d.kind === 'horizontal' ? { x: 1, y: 0 } : d.kind === 'vertical' ? { x: 0, y: 1 } : dist(p0, pN) < 1e-6 ? { x: 1, y: 0 } : norm(sub(pN, p0))
  const offVec = applyLinear(m, { x: perp(oldDir).x * d.offset, y: perp(oldDir).y * d.offset })
  const nd = applyLinear(m, oldDir)
  let kind = d.kind
  let newDir: Vec2
  if (d.kind === 'aligned') {
    const q0 = points[0]
    const qN = points[points.length - 1]
    newDir = dist(q0, qN) < 1e-6 ? { x: 1, y: 0 } : norm(sub(qN, q0))
  } else if (Math.abs(nd.y) < 1e-9) {
    kind = 'horizontal'
    newDir = { x: 1, y: 0 }
  } else if (Math.abs(nd.x) < 1e-9) {
    kind = 'vertical'
    newDir = { x: 0, y: 1 }
  } else {
    kind = 'aligned'
    const q0 = points[0]
    const qN = points[points.length - 1]
    newDir = dist(q0, qN) < 1e-6 ? nd : norm(sub(qN, q0))
  }
  const n = perp(newDir)
  const offset = offVec.x * n.x + offVec.y * n.y
  return { ...d, kind, points, offset: Math.round(offset * 1e9) / 1e9 }
}

export function transformRoom(r: Room, m: Affine): Room {
  return { ...r, points: r.points.map((p) => applyAffine(m, p)) }
}

/** Opening on a wall whose both nodes were transformed by `m`: a reflection flips the swing side. */
export function transformOpeningOnWall(o: Opening, m: Affine): Opening {
  if (!isReflection(m)) return o
  return { ...o, side: (-o.side) as 1 | -1 }
}

/** Axis-aligned bounds of points. */
export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function emptyBounds(): Bounds {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
}

export function extendBounds(b: Bounds, p: Vec2) {
  if (p.x < b.minX) b.minX = p.x
  if (p.y < b.minY) b.minY = p.y
  if (p.x > b.maxX) b.maxX = p.x
  if (p.y > b.maxY) b.maxY = p.y
}

export function boundsValid(b: Bounds): boolean {
  return isFinite(b.minX) && isFinite(b.maxX)
}

export function boundsCenter(b: Bounds): Vec2 {
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }
}
