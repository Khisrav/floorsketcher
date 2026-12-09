import type { Opening, Vec2 } from './types'
import type { WallGraph } from '../geometry/walls'
import { add, dist, norm, perp, scale, sub } from '../geometry/vec'

export interface OpeningFrame {
  /** Centre of the opening on the wall centre line. */
  center: Vec2
  /** Unit direction of the wall a->b. */
  dir: Vec2
  /** Unit left normal (perp(dir)). */
  normal: Vec2
  width: number
  thickness: number
  /** Jamb points on the centre line: start (towards a) and end (towards b). */
  start: Vec2
  end: Vec2
  /** Rectangle covering the opening through the full wall thickness. */
  rect: Vec2[]
  wallLength: number
}

/** Geometry of an opening placed on its wall (null if the wall is gone). */
export function openingFrame(g: WallGraph, o: Opening): OpeningFrame | null {
  const w = g.walls[o.wallId]
  if (!w) return null
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  if (!a || !b) return null
  const L = dist(a, b)
  if (L < 1) return null
  const dir = norm(sub(b, a))
  const normal = perp(dir)
  const offset = clampOffset(o.offset, o.width, L)
  const center = add(a, scale(dir, offset))
  const hw = o.width / 2
  const start = add(center, scale(dir, -hw))
  const end = add(center, scale(dir, hw))
  const ht = w.thickness / 2
  const rect = [
    add(start, scale(normal, ht)),
    add(end, scale(normal, ht)),
    add(end, scale(normal, -ht)),
    add(start, scale(normal, -ht)),
  ]
  return { center, dir, normal, width: o.width, thickness: w.thickness, start, end, rect, wallLength: L }
}

/** Keep an opening fully on its wall. */
export function clampOffset(offset: number, width: number, wallLength: number): number {
  const hw = width / 2
  if (wallLength <= width) return wallLength / 2
  return Math.min(wallLength - hw, Math.max(hw, offset))
}

/** Distance along wall (from node a) of the projection of p onto the wall axis, clamped so an
 *  opening of `width` stays on the wall. Used by placement tools and by dragging (slide along wall). */
export function offsetAlongWall(g: WallGraph, wallId: string, p: Vec2, width: number): number | null {
  const w = g.walls[wallId]
  if (!w) return null
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  if (!a || !b) return null
  const L = dist(a, b)
  if (L < 1) return null
  const dir = norm(sub(b, a))
  const t = (p.x - a.x) * dir.x + (p.y - a.y) * dir.y
  return clampOffset(t, width, L)
}

/** Which side of the wall (a->b) point p lies on: +1 left (perp side), -1 right. */
export function sideOfWall(g: WallGraph, wallId: string, p: Vec2): 1 | -1 {
  const w = g.walls[wallId]
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  const n = perp(sub(b, a))
  return (p.x - a.x) * n.x + (p.y - a.y) * n.y >= 0 ? 1 : -1
}

// ---------------------------------------------------------------------------------------------
// Plan symbols (pure; shared by the canvas layer, export modules and the placement tools)
// ---------------------------------------------------------------------------------------------

export interface SymbolLine {
  a: Vec2
  b: Vec2
}
export interface SymbolArc {
  center: Vec2
  radius: number
  /** Radians (world, y-down). The arc always spans 90 degrees: sweep = end - start (+/- PI/2). */
  start: number
  end: number
  from: Vec2
  to: Vec2
}
export interface OpeningSymbol {
  kind: Opening['kind']
  /** Polygon (4 points) that cuts the wall. */
  cut: Vec2[]
  /** Hairlines (jambs, door leaf, window glazing lines). */
  lines: SymbolLine[]
  /** Door swing arc (empty for windows). */
  arcs: SymbolArc[]
}

/** Standard plan symbol of an opening in world coordinates (null if the wall is gone). */
export function openingSymbol(g: WallGraph, o: Opening): OpeningSymbol | null {
  const f = openingFrame(g, o)
  if (!f) return null
  const ht = f.thickness / 2
  const n = f.normal
  const lines: SymbolLine[] = [
    { a: add(f.start, scale(n, ht)), b: add(f.start, scale(n, -ht)) },
    { a: add(f.end, scale(n, ht)), b: add(f.end, scale(n, -ht)) },
  ]
  const arcs: SymbolArc[] = []
  if (o.kind === 'door') {
    const hinge = o.hinge === 'start' ? f.start : f.end
    const free = o.hinge === 'start' ? f.end : f.start
    const tip = add(hinge, scale(n, o.side * f.width))
    lines.push({ a: hinge, b: tip })
    const start = Math.atan2(tip.y - hinge.y, tip.x - hinge.x)
    const cr = (tip.x - hinge.x) * (free.y - hinge.y) - (tip.y - hinge.y) * (free.x - hinge.x)
    const end = start + (cr >= 0 ? Math.PI / 2 : -Math.PI / 2)
    arcs.push({ center: hinge, radius: f.width, start, end, from: tip, to: free })
  } else {
    for (const k of [ht, ht / 3, -ht / 3, -ht]) {
      lines.push({ a: add(f.start, scale(n, k)), b: add(f.end, scale(n, k)) })
    }
  }
  return { kind: o.kind, cut: f.rect, lines, arcs }
}

/** Does [offset-width/2, offset+width/2] overlap another opening on the wall? */
export function overlapsOpening(
  openings: Record<string, Opening>,
  wallId: string,
  offset: number,
  width: number,
  wallLength: number,
  excludeId?: string,
): boolean {
  const c = clampOffset(offset, width, wallLength)
  for (const id in openings) {
    const o = openings[id]
    if (o.wallId !== wallId || id === excludeId) continue
    const oc = clampOffset(o.offset, o.width, wallLength)
    if (Math.abs(c - oc) < (width + o.width) / 2 - 1e-6) return true
  }
  return false
}

/** Nearest non-overlapping offset to `offset` (nudging next to neighbours), or null if none within `maxShift`. */
export function resolveOffset(
  openings: Record<string, Opening>,
  wallId: string,
  offset: number,
  width: number,
  wallLength: number,
  excludeId?: string,
  maxShift = width,
): number | null {
  const want = clampOffset(offset, width, wallLength)
  const cands = [want]
  for (const id in openings) {
    const o = openings[id]
    if (o.wallId !== wallId || id === excludeId) continue
    const oc = clampOffset(o.offset, o.width, wallLength)
    const d = (o.width + width) / 2
    cands.push(clampOffset(oc - d, width, wallLength), clampOffset(oc + d, width, wallLength))
  }
  let best: number | null = null
  for (const c of cands) {
    if (overlapsOpening(openings, wallId, c, width, wallLength, excludeId)) continue
    if (Math.abs(c - want) > maxShift) continue
    if (best === null || Math.abs(c - want) < Math.abs(best - want)) best = c
  }
  return best
}

/** Snap an offset to the wall midpoint when within `midTol`, else to whole 10 mm. */
export function snapOffset(offset: number, wallLength: number, midTol: number): number {
  if (Math.abs(offset - wallLength / 2) <= midTol) return wallLength / 2
  return Math.round(offset / 10) * 10
}
