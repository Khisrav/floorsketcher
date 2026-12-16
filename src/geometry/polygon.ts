import type { Vec2 } from '../model/types'

/** Signed area (shoelace). Positive when points are clockwise on a y-down screen (i.e. CCW in math coords). */
export function signedArea(pts: Vec2[]): number {
  const n = pts.length
  if (n < 3) return 0
  let s = 0
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const p = pts[j]!
    const q = pts[i]!
    s += p.x * q.y - q.x * p.y
  }
  return s / 2
}

/** Absolute area in world units² (mm²). */
export function polygonArea(pts: Vec2[]): number {
  return Math.abs(signedArea(pts))
}

/** Area centroid; falls back to vertex average for degenerate polygons. */
export function polygonCentroid(pts: Vec2[]): Vec2 {
  const n = pts.length
  if (n === 0) return { x: 0, y: 0 }
  // Translate to the first vertex for numerical stability with large coordinates.
  const ox = pts[0]!.x
  const oy = pts[0]!.y
  let a = 0
  let cx = 0
  let cy = 0
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const px = pts[j]!.x - ox
    const py = pts[j]!.y - oy
    const qx = pts[i]!.x - ox
    const qy = pts[i]!.y - oy
    const c = px * qy - qx * py
    a += c
    cx += (px + qx) * c
    cy += (py + qy) * c
  }
  if (Math.abs(a) < 1e-9) {
    let sx = 0
    let sy = 0
    for (const p of pts) {
      sx += p.x
      sy += p.y
    }
    return { x: sx / n, y: sy / n }
  }
  return { x: ox + cx / (3 * a), y: oy + cy / (3 * a) }
}

/** Even-odd ray casting. Points exactly on the boundary may go either way. */
export function pointInPolygon(p: Vec2, pts: Vec2[]): boolean {
  const n = pts.length
  if (n < 3) return false
  let inside = false
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = pts[i]!
    const b = pts[j]!
    if (a.y > p.y !== b.y > p.y) {
      const x = a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)
      if (p.x < x) inside = !inside
    }
  }
  return inside
}

export function polygonBounds(pts: Vec2[]): { minX: number; minY: number; maxX: number; maxY: number } {
  if (pts.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of pts) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return { minX, minY, maxX, maxY }
}

/** Distance from p to the closest polygon edge (unsigned). */
export function distanceToPolygonEdges(p: Vec2, pts: Vec2[]): number {
  const n = pts.length
  let best = Infinity
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = pts[j]!
    const b = pts[i]!
    const abx = b.x - a.x
    const aby = b.y - a.y
    const l2 = abx * abx + aby * aby
    let t = l2 > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2 : 0
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const dx = a.x + abx * t - p.x
    const dy = a.y + aby * t - p.y
    const d = dx * dx + dy * dy
    if (d < best) best = d
  }
  return Math.sqrt(best)
}

/**
 * A good label position: centroid if inside, otherwise a "pole of inaccessibility" approximation
 * (interior point roughly farthest from all edges, found by coarse grid sampling + local refinement).
 */
export function labelPoint(pts: Vec2[]): Vec2 {
  const c = polygonCentroid(pts)
  if (pts.length < 3 || pointInPolygon(c, pts)) return c
  return poleOfInaccessibility(pts) ?? c
}

/** Approximate pole of inaccessibility; null if no interior sample was found. */
export function poleOfInaccessibility(pts: Vec2[], gridN = 24, refineSteps = 6): Vec2 | null {
  const b = polygonBounds(pts)
  const w = b.maxX - b.minX
  const h = b.maxY - b.minY
  if (!(w > 0 && h > 0)) return null
  const st: { best: Vec2 | null; d: number } = { best: null, d: -Infinity }
  const sample = (x: number, y: number) => {
    const q = { x, y }
    if (!pointInPolygon(q, pts)) return
    const d = distanceToPolygonEdges(q, pts)
    if (d > st.d) {
      st.d = d
      st.best = q
    }
  }
  const sx = w / gridN
  const sy = h / gridN
  for (let i = 0; i < gridN; i++) for (let j = 0; j < gridN; j++) sample(b.minX + (i + 0.5) * sx, b.minY + (j + 0.5) * sy)
  if (!st.best) return null
  let cx = sx
  let cy = sy
  for (let k = 0; k < refineSteps; k++) {
    const centre: Vec2 = st.best
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i || j) sample(centre.x + (i * cx) / 2, centre.y + (j * cy) / 2)
    cx /= 2
    cy /= 2
  }
  return st.best
}

/**
 * Hatch lines clipped to a polygon (even-odd): parallel lines at `angleDeg` (SVG rotate sense, y-down)
 * spaced `spacing` apart on a grid anchored at the origin, so neighbouring polygons line up.
 */
export function hatchSegments(pts: Vec2[], spacing: number, angleDeg: number): { a: Vec2; b: Vec2 }[] {
  if (pts.length < 3 || spacing <= 0) return []
  const t = (angleDeg * Math.PI) / 180
  // line direction u = rotate((0,1), t); scan along v = rotate((1,0), t)
  const u = { x: -Math.sin(t), y: Math.cos(t) }
  const v = { x: Math.cos(t), y: Math.sin(t) }
  const local = pts.map((p) => ({ s: p.x * v.x + p.y * v.y, w: p.x * u.x + p.y * u.y }))
  let lo = Infinity
  let hi = -Infinity
  for (const p of local) {
    lo = Math.min(lo, p.s)
    hi = Math.max(hi, p.s)
  }
  const out: { a: Vec2; b: Vec2 }[] = []
  for (let k = Math.ceil(lo / spacing); k * spacing <= hi; k++) {
    const s = k * spacing
    const ws: number[] = []
    for (let i = 0, j = local.length - 1; i < local.length; j = i++) {
      const p = local[j]
      const q = local[i]
      if ((p.s <= s) === (q.s <= s)) continue
      ws.push(p.w + ((s - p.s) / (q.s - p.s)) * (q.w - p.w))
    }
    ws.sort((x, y) => x - y)
    for (let i = 0; i + 1 < ws.length; i += 2) {
      if (ws[i + 1] - ws[i] < 1e-6) continue
      out.push({
        a: { x: s * v.x + ws[i] * u.x, y: s * v.y + ws[i] * u.y },
        b: { x: s * v.x + ws[i + 1] * u.x, y: s * v.y + ws[i + 1] * u.y },
      })
    }
  }
  return out
}

/**
 * Offset a simple polygon by `d` (positive = outwards, negative = inwards), keeping its corners
 * mitred. Used to turn the inside or outside faces a user drew into wall centre lines.
 */
export function offsetPolygon(pts: Vec2[], d: number): Vec2[] {
  const n = pts.length
  if (n < 3 || d === 0) return pts.slice()
  const sgn = signedArea(pts) > 0 ? -1 : 1
  const edge = (i: number) => {
    const a = pts[i]!
    const b = pts[(i + 1) % n]!
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }
    const nrm = { x: -u.y * sgn, y: u.x * sgn }
    return { p: { x: a.x + nrm.x * d, y: a.y + nrm.y * d }, u, nrm }
  }
  const out: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const e1 = edge((i - 1 + n) % n)
    const e2 = edge(i)
    const cross = e1.u.x * e2.u.y - e1.u.y * e2.u.x
    if (Math.abs(cross) < 1e-9) {
      out.push({ x: pts[i]!.x + e2.nrm.x * d, y: pts[i]!.y + e2.nrm.y * d })
      continue
    }
    // e1.p + e1.u * s = e2.p + e2.u * t
    const dx = e2.p.x - e1.p.x
    const dy = e2.p.y - e1.p.y
    const s = (dx * e2.u.y - dy * e2.u.x) / cross
    out.push({ x: e1.p.x + e1.u.x * s, y: e1.p.y + e1.u.y * s })
  }
  return out
}
