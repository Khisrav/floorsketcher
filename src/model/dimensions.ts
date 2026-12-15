import type { Dimension, Vec2 } from './types'
import { add, dist, dot, norm, perp, scale, sub } from '../geometry/vec'

export interface DimensionGeometry {
  /** Lines to stroke: dimension line, extension lines. */
  segments: { a: Vec2; b: Vec2; kind: 'dim' | 'ext' }[]
  /** Tick marks (architectural 45° slashes) at each measured point on the dimension line. */
  ticks: Vec2[]
  /** One label per span. `angle` in degrees, already flipped to read left-to-right/bottom-up. */
  labels: { at: Vec2; value: number; angle: number }[]
  /** Unit direction of the dimension line and its normal. */
  dir: Vec2
  normal: Vec2
}

/** Compute drawable geometry of a (possibly chained) dimension. */
export function dimensionGeometry(d: Dimension): DimensionGeometry {
  const pts = d.points
  const p0 = pts[0]
  const pN = pts[pts.length - 1]
  let dir: Vec2
  if (d.kind === 'horizontal') dir = { x: 1, y: 0 }
  else if (d.kind === 'vertical') dir = { x: 0, y: 1 }
  else dir = dist(p0, pN) < 1e-6 ? { x: 1, y: 0 } : norm(sub(pN, p0))
  const normal = perp(dir)
  // base line passes through p0 offset by `offset` along normal
  const base = add(p0, scale(normal, d.offset))
  const project = (p: Vec2) => add(base, scale(dir, dot(sub(p, base), dir)))
  const onLine = pts.map(project)
  const segments: DimensionGeometry['segments'] = []
  const ext = 150 // extension beyond dim line (mm)
  const gap = 100 // gap from measured point (mm)
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = onLine[i]
    const v = sub(q, p)
    const l = Math.hypot(v.x, v.y)
    if (l > 1e-6) {
      const u = scale(v, 1 / l)
      segments.push({ a: add(p, scale(u, Math.min(gap, l))), b: add(q, scale(u, ext)), kind: 'ext' })
    }
  }
  // sort along dir for the dimension line extents
  const ts = onLine.map((q) => dot(sub(q, base), dir))
  const tmin = Math.min(...ts)
  const tmax = Math.max(...ts)
  segments.push({ a: add(base, scale(dir, tmin - ext)), b: add(base, scale(dir, tmax + ext)), kind: 'dim' })
  const labels: DimensionGeometry['labels'] = []
  let ang = (Math.atan2(dir.y, dir.x) * 180) / Math.PI
  if (ang > 90.01 || ang <= -90) ang += 180
  if (ang > 180) ang -= 360
  for (let i = 0; i < onLine.length - 1; i++) {
    const a = onLine[i]
    const b = onLine[i + 1]
    labels.push({ at: scale(add(a, b), 0.5), value: dist(a, b), angle: ang })
  }
  // chain total (spec MS-2): written once more, a text line further out from the measured points
  if (d.showTotal && pts.length > 2) {
    const out = d.offset < 0 ? -1 : 1
    labels.push({ at: add(add(base, scale(dir, (tmin + tmax) / 2)), scale(normal, out * 330)), value: tmax - tmin, angle: ang })
  }
  return { segments, ticks: onLine, labels, dir, normal }
}

// ---- Rendering constants and pure helpers shared by AnnotationsLayer, tools and exporters ----

/** Dimension label text height (mm, world). */
export const DIM_TEXT_SIZE = 180
/** Half-length of the 45° architectural tick slash (mm). */
export const DIM_TICK_SIZE = 120
/** Gap between dimension line and label baseline (mm). */
export const DIM_LABEL_GAP = 50
/** Default size of new text notes (mm). */
export const TEXT_DEFAULT_SIZE = 250
/** Offsets of automatic dimensions from the plan bbox (mm). */
export const AUTO_DIM_OFFSET_NEAR = 800
export const AUTO_DIM_OFFSET_FAR = 1400

/** 45° tick slash segments, one per measured point. */
export function dimensionTicks(geom: DimensionGeometry, size = DIM_TICK_SIZE): { a: Vec2; b: Vec2 }[] {
  const t = norm(add(geom.dir, geom.normal))
  return geom.ticks.map((q) => ({ a: sub(q, scale(t, size)), b: add(q, scale(t, size)) }))
}

export interface DimensionLabelPlacement {
  /** Anchor (text-anchor middle, alphabetic baseline) in world coords, already lifted above the line. */
  at: Vec2
  /** Rotation in degrees (SVG rotate(), clockwise on screen). */
  angle: number
  size: number
  text: string
  value: number
}

export function dimensionLabels(
  geom: DimensionGeometry,
  format: (mm: number) => string,
  size = DIM_TEXT_SIZE,
): DimensionLabelPlacement[] {
  return geom.labels.map((l) => {
    const a = (l.angle * Math.PI) / 180
    const up = { x: Math.sin(a), y: -Math.cos(a) }
    return { at: add(l.at, scale(up, DIM_LABEL_GAP)), angle: l.angle, size, text: format(l.value), value: l.value }
  })
}

/**
 * Choose dimension kind from the cursor position relative to the bbox of the two points
 * (AutoCAD DIMLINEAR style): cursor beyond the bbox vertically but within its x range ->
 * horizontal; beyond horizontally but within y range -> vertical; otherwise aligned.
 */
export function dimensionKindFor(p0: Vec2, p1: Vec2, cursor: Vec2): Dimension['kind'] {
  const minX = Math.min(p0.x, p1.x), maxX = Math.max(p0.x, p1.x)
  const minY = Math.min(p0.y, p1.y), maxY = Math.max(p0.y, p1.y)
  const inX = cursor.x >= minX && cursor.x <= maxX
  const inY = cursor.y >= minY && cursor.y <= maxY
  if (inX && !inY) return 'horizontal'
  if (inY && !inX) return 'vertical'
  return 'aligned'
}

/** Signed offset (along the dimension normal) that puts the dimension line through `cursor`. */
export function dimensionOffsetFor(kind: Dimension['kind'], points: Vec2[], cursor: Vec2): number {
  const p0 = points[0]
  const pN = points[points.length - 1]
  let dir: Vec2
  if (kind === 'horizontal') dir = { x: 1, y: 0 }
  else if (kind === 'vertical') dir = { x: 0, y: 1 }
  else dir = dist(p0, pN) < 1e-6 ? { x: 1, y: 0 } : norm(sub(pN, p0))
  return dot(sub(cursor, p0), perp(dir))
}
