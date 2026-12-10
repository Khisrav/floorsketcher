import type { Id, Vec2, Wall, WallNode } from '../../../model/types'
import { closestOnSegment, dist, lineIntersect, segmentIntersect } from '../../vec'

export interface WallGraph {
  nodes: Record<Id, WallNode>
  walls: Record<Id, Wall>
}

/**
 * Outline of one wall after joining with its neighbours.
 * Corner order: [aLeft, bLeft, bRight, aRight] where "left" is the side at +perp(dir a->b)
 * (perp(d) = {x:-d.y, y:d.x}). At a degree-1 node the end is square. At a node with
 * degree >= 2, each corner is the intersection of this wall's edge with the adjacent
 * (angularly neighbouring) wall's edge, so walls meet with clean miters / T-joins and no overlap.
 * An optional extra centre point may be inserted at an end (e.g. for 3+ way joins) — so the
 * polygon is returned as a general point list, closed implicitly.
 */
export interface WallOutline {
  wallId: Id
  polygon: Vec2[]
  aLeft: Vec2
  aRight: Vec2
  bLeft: Vec2
  bRight: Vec2
}

/** One incident wall at a node (extends the public nodeIncidence entry). */
export interface IncidentWall {
  wallId: Id
  /** Node at the other end of the wall. */
  other: Id
  /** atan2 of the unit direction node -> other (radians, (-π, π]). */
  angle: number
  /** True when this node is the wall's `a` node (walking out of the node = a->b). */
  atA: boolean
  /** Half thickness. */
  half: number
  /** Unit direction node -> other. */
  dir: Vec2
  /** Centre-line length. */
  length: number
}

/** Join information for one node, as computed by computeWallOutlines. */
export interface NodeJoin {
  nodeId: Id
  pos: Vec2
  /** Incident (non-degenerate) walls sorted by ascending angle; ties broken by wall id. */
  inc: IncidentWall[]
  /**
   * sectors[s] = the corner point(s) of the gap between inc[s] and inc[(s+1) % n] (the angular
   * range from angle[s] to angle[s+1]). Listed in room-walk order: first the point on the edge of
   * inc[s+1], then the point on the edge of inc[s]. A clean miter is one shared point, a bevel /
   * thickness step two points. For a degree-1 node there is one sector: the two square-end points.
   */
  sectors: Vec2[][]
  /** True when the node was joined as a T (two collinear through walls + stems on one side). */
  tee: boolean
}

export interface WallJoins {
  nodes: Map<Id, NodeJoin>
  /** Index of each wall inside `inc` at its a / b node (-1 if the wall is degenerate). */
  slots: Map<Id, { a: number; b: number }>
}

/** Angular tolerance (rad) for treating two walls as collinear (straight continuation / T). */
export const COLLINEAR_TOL = 1e-3
/** Miter limit as a multiple of the larger half-thickness. */
export const MITER_LIMIT = 4
/** Walls shorter than this (mm) are treated as degenerate (no joins, no incidence). */
export const MIN_WALL_LENGTH = 1e-6

const joinCache = new WeakMap<Map<Id, WallOutline>, WallJoins>()

/** Join data (per-node sorted incidence + face corner points) for outlines returned by computeWallOutlines. */
export function getWallJoins(outlines: Map<Id, WallOutline>): WallJoins | undefined {
  return joinCache.get(outlines)
}

/** For each node: incident walls sorted by outgoing angle (atan2 of direction from that node).
 *  Zero-length walls and walls with missing nodes are skipped. Entries are IncidentWall objects. */
export function nodeIncidence(g: WallGraph): Map<Id, { wallId: Id; other: Id; angle: number }[]> {
  return buildIncidence(g)
}

function buildIncidence(g: WallGraph): Map<Id, IncidentWall[]> {
  const inc = new Map<Id, IncidentWall[]>()
  const push = (n: Id, e: IncidentWall) => {
    const l = inc.get(n)
    if (l) l.push(e)
    else inc.set(n, [e])
  }
  for (const id in g.walls) {
    const w = g.walls[id]!
    if (w.a === w.b) continue
    const A = g.nodes[w.a]
    const B = g.nodes[w.b]
    if (!A || !B) continue
    const dx = B.x - A.x
    const dy = B.y - A.y
    const L = Math.hypot(dx, dy)
    if (L < MIN_WALL_LENGTH) continue
    const ux = dx / L
    const uy = dy / L
    const half = Math.max(0, w.thickness) / 2
    push(w.a, { wallId: w.id, other: w.b, angle: Math.atan2(uy, ux), atA: true, half, dir: { x: ux, y: uy }, length: L })
    push(w.b, { wallId: w.id, other: w.a, angle: Math.atan2(-uy, -ux), atA: false, half, dir: { x: -ux, y: -uy }, length: L })
  }
  for (const l of inc.values()) {
    if (l.length > 1) l.sort((p, q) => p.angle - q.angle || (p.wallId < q.wallId ? -1 : p.wallId > q.wallId ? 1 : 0))
  }
  return inc
}

/** One wall end: points from the end's minus side (-perp of outgoing dir) to its plus side. */
interface EndBuild {
  minus: Vec2[]
  centre: Vec2 | null
  plus: Vec2[]
}

interface SectorBuild {
  /** Points appended to the plus side of inc[s] (from centre towards its edge). */
  plusI: Vec2[]
  /** Points of the minus side of inc[s+1] (from its edge towards centre). */
  minusJ: Vec2[]
  face: Vec2[]
}

const TWO_PI = Math.PI * 2

/** Compute joined outlines for all walls. Must be O(total degree · log) and robust to
 *  zero-length walls, collinear joins (straight continuation -> no visible seam),
 *  very sharp angles (miter length clamped to 4× half-thickness: fall back to bevel),
 *  and walls with different thicknesses meeting.
 *
 *  Join rules per node (incident walls sorted by angle, consecutive pairs = "sectors"):
 *  - degree 1: square end.
 *  - sector ≈ 180° (collinear): shared corner on the common face (equal thickness) or a square step.
 *  - reflex sector (> 180°): miter, unless farther than MITER_LIMIT × max half thickness -> bevel
 *    (each wall gets its square edge point, plus the bevel midpoint on the spoke).
 *  - convex sector (< 180°): true intersection of the facing edges (the room's inner corner); it is
 *    only beveled when beyond the miter limit AND past the far end of one of the walls.
 *  - T (degree ≥ 3 with one collinear sector): the two through walls end square at the node (their
 *    faces stay continuous), stems end flush on the through wall's face.
 *  - otherwise each end includes the node as centre point (spokes), so 3+ way joins tile exactly.
 *  The returned map also carries join data, see getWallJoins().
 */
export function computeWallOutlines(g: WallGraph): Map<Id, WallOutline> {
  return computeWallJoins(g).outlines
}

/** computeWallOutlines plus the join data (also attached to the outlines map, see getWallJoins). */
export function computeWallJoins(g: WallGraph): { outlines: Map<Id, WallOutline>; joins: WallJoins } {
  const inc = buildIncidence(g)
  const ends = new Map<Id, { a?: EndBuild; b?: EndBuild }>()
  const slots = new Map<Id, { a: number; b: number }>()
  const nodes = new Map<Id, NodeJoin>()

  const setEnd = (e: IncidentWall, end: EndBuild) => {
    let r = ends.get(e.wallId)
    if (!r) ends.set(e.wallId, (r = {}))
    if (e.atA) r.a = end
    else r.b = end
  }

  for (const [nodeId, list] of inc) {
    const node = g.nodes[nodeId]!
    const n: Vec2 = { x: node.x, y: node.y }
    const deg = list.length
    for (let k = 0; k < deg; k++) {
      const e = list[k]!
      let s = slots.get(e.wallId)
      if (!s) slots.set(e.wallId, (s = { a: -1, b: -1 }))
      if (e.atA) s.a = k
      else s.b = k
    }

    if (deg === 1) {
      const e = list[0]!
      const px = -e.dir.y * e.half
      const py = e.dir.x * e.half
      const pm = { x: n.x - px, y: n.y - py }
      const pp = { x: n.x + px, y: n.y + py }
      setEnd(e, { minus: [pm], centre: null, plus: [pp] })
      nodes.set(nodeId, { nodeId, pos: n, inc: list, sectors: [[pm, pp]], tee: false })
      continue
    }

    const sectors: SectorBuild[] = new Array(deg)
    let free = -1
    for (let s = 0; s < deg; s++) {
      const ei = list[s]!
      const ej = list[(s + 1) % deg]!
      let delta = ej.angle - ei.angle
      if (s === deg - 1) delta += TWO_PI
      sectors[s] = buildSector(n, ei, ej, delta)
      if (free < 0 && deg >= 3 && Math.abs(delta - Math.PI) < COLLINEAR_TOL) free = s
    }

    if (free >= 0) {
      // T-join: through walls k (= inc[free]) and i (= inc[free+1]); stems on the +perp(d_i) side.
      const ki = free
      const ii = (free + 1) % deg
      const ek = list[ki]!
      const ei = list[ii]!
      const nx = -ei.dir.y
      const ny = ei.dir.x
      const hf = Math.min(ei.half, ek.half)
      const centreT = { x: n.x + nx * hf, y: n.y + ny * hf }
      for (let x = 0; x < deg; x++) {
        const e = list[x]!
        const before = sectors[(x - 1 + deg) % deg]!
        const after = sectors[x]!
        if (x === ii) {
          setEnd(e, { minus: before.minusJ, centre: null, plus: [{ x: n.x + nx * e.half, y: n.y + ny * e.half }] })
        } else if (x === ki) {
          setEnd(e, { minus: [{ x: n.x + nx * e.half, y: n.y + ny * e.half }], centre: null, plus: after.plusI })
        } else {
          setEnd(e, { minus: before.minusJ, centre: centreT, plus: after.plusI })
        }
      }
    } else {
      for (let x = 0; x < deg; x++) {
        setEnd(list[x]!, { minus: sectors[(x - 1 + deg) % deg]!.minusJ, centre: n, plus: sectors[x]!.plusI })
      }
    }
    nodes.set(nodeId, { nodeId, pos: n, inc: list, sectors: sectors.map((s) => s.face), tee: free >= 0 })
  }

  const outlines = new Map<Id, WallOutline>()
  for (const id in g.walls) {
    const w = g.walls[id]!
    const A = g.nodes[w.a]
    const B = g.nodes[w.b]
    if (!A || !B) continue
    const e = ends.get(w.id)
    if (!e || !e.a || !e.b) {
      // Degenerate (zero length / self loop): collapsed outline at node a.
      const p = { x: A.x, y: A.y }
      outlines.set(w.id, { wallId: w.id, polygon: [p, { ...p }, { ...p }, { ...p }], aLeft: p, bLeft: p, bRight: p, aRight: p })
      continue
    }
    const aPts = endPoints(e.a) // aRight ... aLeft
    const bPts = endPoints(e.b) // bLeft ... bRight
    const aLeft = aPts[aPts.length - 1]!
    const aRight = aPts[0]!
    const bLeft = bPts[0]!
    const bRight = bPts[bPts.length - 1]!
    const polygon: Vec2[] = [aLeft]
    for (const p of bPts) polygon.push(p)
    for (let k = 0; k < aPts.length - 1; k++) polygon.push(aPts[k]!)
    outlines.set(w.id, { wallId: w.id, polygon, aLeft, aRight, bLeft, bRight })
  }

  const joins: WallJoins = { nodes, slots }
  joinCache.set(outlines, joins)
  return { outlines, joins }
}

function endPoints(e: EndBuild): Vec2[] {
  const out = e.minus.slice()
  if (e.centre) {
    const p = e.minus[e.minus.length - 1]
    const q = e.plus[0]
    if (!p || !q || distToLine(e.centre, p, q) > 1e-6) out.push(e.centre)
  }
  for (const q of e.plus) out.push(q)
  return out
}

function distToLine(c: Vec2, p: Vec2, q: Vec2): number {
  const dx = q.x - p.x
  const dy = q.y - p.y
  const l = Math.hypot(dx, dy)
  if (l < 1e-12) return Math.hypot(c.x - p.x, c.y - p.y)
  return Math.abs((c.x - p.x) * dy - (c.y - p.y) * dx) / l
}

/** Corner(s) of the gap between ei and the next wall ej (counter-angle order), delta = angular size. */
function buildSector(n: Vec2, ei: IncidentWall, ej: IncidentWall, delta: number): SectorBuild {
  // Edge of ei facing the sector: +perp(d_i) * h_i. Edge of ej facing it: -perp(d_j) * h_j.
  const pi = { x: n.x - ei.dir.y * ei.half, y: n.y + ei.dir.x * ei.half }
  const pj = { x: n.x + ej.dir.y * ej.half, y: n.y - ej.dir.x * ej.half }

  if (Math.abs(delta - Math.PI) < COLLINEAR_TOL) {
    if (Math.abs(ei.half - ej.half) < 1e-9) {
      const q = { x: (pi.x + pj.x) / 2, y: (pi.y + pj.y) / 2 }
      return { plusI: [q], minusJ: [q], face: [q] }
    }
    return { plusI: [pi], minusJ: [pj], face: [pj, pi] }
  }
  if (delta > COLLINEAR_TOL) {
    const c = lineIntersect(pi, ei.dir, pj, ej.dir)
    if (c) {
      const limit = MITER_LIMIT * Math.max(ei.half, ej.half)
      if (dist(c, n) <= limit) return { plusI: [c], minusJ: [c], face: [c] }
      if (delta < Math.PI) {
        // Convex (inner) corner: this is the true meeting point of the two faces; keep it unless it
        // lies beyond the end of either wall (very sharp V with short walls).
        const ai = (c.x - n.x) * ei.dir.x + (c.y - n.y) * ei.dir.y
        const aj = (c.x - n.x) * ej.dir.x + (c.y - n.y) * ej.dir.y
        if (ai <= ei.length && aj <= ej.length) return { plusI: [c], minusJ: [c], face: [c] }
      }
    }
  }
  // Bevel (sharp reflex corner, or overlapping / parallel walls).
  const m = { x: (pi.x + pj.x) / 2, y: (pi.y + pj.y) / 2 }
  return { plusI: [m, pi], minusJ: [pj, m], face: [pj, pi] }
}

/** Find a wall whose interior (excluding the end portions within `tol` of its nodes) passes within
 *  `tol` of p. Returns the wall, closest point and distance along the wall from node a. */
export function hitWallSegment(g: WallGraph, p: Vec2, tol: number): { wallId: Id; point: Vec2; along: number } | null {
  let best: { wallId: Id; point: Vec2; along: number } | null = null
  let bestD = tol
  for (const id in g.walls) {
    const w = g.walls[id]!
    const A = g.nodes[w.a]
    const B = g.nodes[w.b]
    if (!A || !B) continue
    if (p.x < Math.min(A.x, B.x) - tol || p.x > Math.max(A.x, B.x) + tol) continue
    if (p.y < Math.min(A.y, B.y) - tol || p.y > Math.max(A.y, B.y) + tol) continue
    const L = dist(A, B)
    if (L <= 2 * tol) continue
    const c = closestOnSegment(p, A, B)
    const along = c.t * L
    if (along < tol || along > L - tol) continue
    const d = dist(c.point, p)
    if (d <= bestD) {
      bestD = d
      best = { wallId: w.id, point: c.point, along }
    }
  }
  return best
}

/** Is p inside the joined outline of some wall? returns top-most hit (last in iteration order). */
export function hitWallOutline(outlines: Map<Id, WallOutline>, p: Vec2): Id | null {
  let hit: Id | null = null
  for (const o of outlines.values()) {
    const poly = o.polygon
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const q of poly) {
      if (q.x < minX) minX = q.x
      if (q.x > maxX) maxX = q.x
      if (q.y < minY) minY = q.y
      if (q.y > maxY) maxY = q.y
    }
    if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue
    let inside = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const u = poly[i]!
      const v = poly[j]!
      if (u.y > p.y !== v.y > p.y && p.x < u.x + ((p.y - u.y) * (v.x - u.x)) / (v.y - u.y)) inside = !inside
    }
    if (inside) hit = o.wallId
  }
  return hit
}

/** Distance (mm) within which a touch counts (and within which hits near a/b are ignored). */
export const TOUCH_TOL = 1

/** Points where the segment a-b crosses or touches existing walls (excluding given walls), sorted by
 *  t along a-b. Used to split walls so the graph stays planar (T-junctions and X-crossings). Touches
 *  at an existing node report that nodeId instead of a wallId. Ignores hits within 1 mm of a or b
 *  unless they are on a wall interior (then the caller splits that wall at a/b).
 *  Wall-interior hits within 1 mm of the wall's own nodes are reported as node touches instead.
 *  When a or b lies within 1 mm of a wall interior, the hit is reported at t = 0 / 1 with the point
 *  projected onto the wall. Collinear overlaps report the nodes inside a-b and a/b inside the wall. */
export function findCrossings(
  g: WallGraph,
  a: Vec2,
  b: Vec2,
  excludeWalls?: Set<Id>,
): { point: Vec2; t: number; wallId?: Id; along?: number; nodeId?: Id }[] {
  const out: { point: Vec2; t: number; wallId?: Id; along?: number; nodeId?: Id }[] = []
  const L = dist(a, b)
  if (L < 1e-9) return out
  const T = TOUCH_TOL
  const minX = Math.min(a.x, b.x) - T
  const maxX = Math.max(a.x, b.x) + T
  const minY = Math.min(a.y, b.y) - T
  const maxY = Math.max(a.y, b.y) + T
  const seen = new Set<Id>()

  const checkNode = (id: Id, P: WallNode) => {
    if (seen.has(id)) return
    seen.add(id)
    if (P.x < minX || P.x > maxX || P.y < minY || P.y > maxY) return
    const c = closestOnSegment(P, a, b)
    if (dist(P, c.point) > T) return
    const along = c.t * L
    if (along <= T || L - along <= T) return
    out.push({ point: { x: P.x, y: P.y }, t: c.t, nodeId: id })
  }

  for (const id in g.walls) {
    if (excludeWalls?.has(id)) continue
    const w = g.walls[id]!
    const A = g.nodes[w.a]
    const B = g.nodes[w.b]
    if (!A || !B) continue
    checkNode(w.a, A)
    checkNode(w.b, B)
    if (Math.max(A.x, B.x) < minX || Math.min(A.x, B.x) > maxX || Math.max(A.y, B.y) < minY || Math.min(A.y, B.y) > maxY) continue
    const WL = dist(A, B)
    if (WL <= 2 * T) continue
    const hits: { point: Vec2; t: number; along: number }[] = []
    const addHit = (point: Vec2, t: number, along: number) => {
      if (along <= T || WL - along <= T) return
      for (const h of hits) if (Math.abs(h.t - t) * L <= T) return
      hits.push({ point, t, along })
    }
    // a / b resting on the wall interior (T touch, possibly with tiny numerical gap)
    const ca = closestOnSegment(a, A, B)
    if (dist(a, ca.point) <= T) addHit(ca.point, 0, ca.t * WL)
    const cb = closestOnSegment(b, A, B)
    if (dist(b, cb.point) <= T) addHit(cb.point, 1, cb.t * WL)
    const si = segmentIntersect(a, b, A, B)
    if (si) addHit(si.point, si.t, si.u * WL)
    for (const h of hits) out.push({ point: h.point, t: h.t, wallId: w.id, along: h.along })
  }
  out.sort((p, q) => p.t - q.t)
  return out
}
