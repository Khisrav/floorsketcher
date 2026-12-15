import type { Id, Vec2, Wall, WallNode } from '../model/types'
import { dist, lineIntersect } from './vec'
import { arcParam, arcPolyline, arcSamples, arcTangent, pathBounds, pathClosest, wallArc, wallPath, intersectPaths, type Arc } from './arc'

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
  /** Centre-line arc of a curved wall (its faces in `polygon` follow the arc). */
  arc?: Arc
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

function buildIncidence(g: WallGraph, arcs?: Map<Id, Arc>): Map<Id, IncidentWall[]> {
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
    const arc = arcs?.get(w.id)
    if (arc) {
      // a curved wall joins its neighbours along its end tangents
      const ta = arcTangent(arc, 0)
      const tb = arcTangent(arc, 1)
      push(w.a, { wallId: w.id, other: w.b, angle: Math.atan2(ta.y, ta.x), atA: true, half, dir: ta, length: arc.length })
      push(w.b, { wallId: w.id, other: w.a, angle: Math.atan2(-tb.y, -tb.x), atA: false, half, dir: { x: -tb.x, y: -tb.y }, length: arc.length })
      continue
    }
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
  /** The join corners on the minus / plus edge that this wall must reach for the joins at this node
   *  to tile (= minus[0] / last of plus, except for T through walls, which end square but whose
   *  stems still rely on the through wall extending past the stem's corner on its face). */
  minusCorner: Vec2
  plusCorner: Vec2
}

interface SectorBuild {
  /** Points appended to the plus side of inc[s] (from centre towards its edge). */
  plusI: Vec2[]
  /** Points of the minus side of inc[s+1] (from its edge towards centre). */
  minusJ: Vec2[]
  face: Vec2[]
  /** Inner corner (sector < 180°): its corner lies inward along both walls (positive depth). */
  convex: boolean
}

/** Per-node build state (degree >= 2), kept so joins can be redone after short-wall demotions. */
interface NodeBuild {
  n: Vec2
  list: IncidentWall[]
  sectors: SectorBuild[]
  /** Index of the empty straight sector of a T-join, or -1. */
  free: number
  /** Sectors switched to overlap joins because a wall next to them is too short (lazily created). */
  demoted: Uint8Array | null
}

const TWO_PI = Math.PI * 2
/** Tolerance (mm) for the short-wall checks (corner overlap along a wall, polygon simplicity). */
const SHORT_EPS = 1e-6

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
 *
 *  Short walls: an inner (convex) corner lies inward along the wall, at a depth of up to the
 *  neighbour's thickness. When the corners of the two ends of a wall meet or pass each other on
 *  one side (wall shorter than its neighbours' joins), or the outline would otherwise not be a
 *  simple polygon, the offending convex sectors are switched to an *overlap* join: both walls of
 *  the sector end square at the node (through the node centre), so each covers its own footprint
 *  there and the overlap is drawn by both. Such a demotion only moves corners outward (towards the
 *  node), so it never creates new conflicts; it is applied once. Walls of normal length keep their
 *  joins exactly. Every returned polygon is simple with negative signedArea (y-down), except
 *  degenerate (zero-length) walls, which get a collapsed 4-point outline at node a.
 *  The room faces in the join data (NodeJoin.sectors) always keep the true corners.
 *  The returned map also carries join data, see getWallJoins().
 */
export function computeWallOutlines(g: WallGraph): Map<Id, WallOutline> {
  return computeWallJoins(g).outlines
}

/** computeWallOutlines plus the join data (also attached to the outlines map, see getWallJoins). */
export function computeWallJoins(g: WallGraph): { outlines: Map<Id, WallOutline>; joins: WallJoins } {
  let arcs: Map<Id, Arc> | undefined
  for (const id in g.walls) {
    const w = g.walls[id]!
    if (w.sagitta === undefined) continue
    const arc = wallArc(g, w)
    if (arc) (arcs ??= new Map()).set(id, arc)
  }
  const inc = buildIncidence(g, arcs)
  const ends = new Map<Id, { a?: EndBuild; b?: EndBuild }>()
  const slots = new Map<Id, { a: number; b: number }>()
  const nodes = new Map<Id, NodeJoin>()
  const builds = new Map<Id, NodeBuild>()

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
      setEnd(e, { minus: [pm], centre: null, plus: [pp], minusCorner: pm, plusCorner: pp })
      nodes.set(nodeId, { nodeId, pos: n, inc: list, sectors: [[pm, pp]], tee: false })
      continue
    }

    const sectors: SectorBuild[] = new Array(deg)
    const faces: Vec2[][] = new Array(deg)
    let free = -1
    for (let s = 0; s < deg; s++) {
      const ei = list[s]!
      const ej = list[(s + 1) % deg]!
      let delta = ej.angle - ei.angle
      if (s === deg - 1) delta += TWO_PI
      faces[s] = (sectors[s] = buildSector(n, ei, ej, delta)).face
      if (free < 0 && deg >= 3 && Math.abs(delta - Math.PI) < COLLINEAR_TOL) free = s
    }
    const nb: NodeBuild = { n, list, sectors, free, demoted: null }
    builds.set(nodeId, nb)
    assignEnds(nb, setEnd)
    nodes.set(nodeId, { nodeId, pos: n, inc: list, sectors: faces, tee: free >= 0 })
  }

  const outlines = new Map<Id, WallOutline>()
  // Nodes with demoted sectors, and walls whose outline must be rebuilt / re-validated.
  let demotedNodes: Set<Id> | null = null
  let redo: Set<Id> | null = null
  const demote = (nodeId: Id, slot: number, side: 'plus' | 'minus') => {
    const nb = builds.get(nodeId)
    if (!nb) return
    const deg = nb.list.length
    const s = side === 'plus' ? slot : (slot - 1 + deg) % deg
    if (!nb.sectors[s]!.convex) return
    if (!nb.demoted) nb.demoted = new Uint8Array(deg)
    nb.demoted[s] = 1
    ;(demotedNodes ??= new Set()).add(nodeId)
  }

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
    const aPts = endPoints(e.a)
    const bPts = endPoints(e.b)
    const o = buildOutline(w.id, aPts, bPts, arcs?.get(w.id), w.thickness)
    outlines.set(w.id, o)
    const flags = checkOutline(o, aPts, bPts, e.a, e.b, A, B)
    if (flags === 0) continue
    ;(redo ??= new Set()).add(w.id)
    // Left side = plus side at a, minus side at b; right side = minus at a, plus at b.
    const s = slots.get(w.id)!
    if (flags & 1) demote(w.a, s.a, 'plus')
    if (flags & 2) demote(w.a, s.a, 'minus')
    if (flags & 4) demote(w.b, s.b, 'minus')
    if (flags & 8) demote(w.b, s.b, 'plus')
  }

  if (redo) {
    for (const nodeId of demotedNodes ?? []) {
      const nb = builds.get(nodeId)!
      const deg = nb.list.length
      for (let s = 0; s < deg; s++) {
        if (!nb.demoted![s]) continue
        nb.sectors[s] = overlapSector(nb.n, nb.list[s]!, nb.list[(s + 1) % deg]!, nb.sectors[s]!.face)
      }
      assignEnds(nb, setEnd)
      for (const e of nb.list) redo.add(e.wallId)
    }
    for (const id of redo) {
      const w = g.walls[id]!
      const e = ends.get(id)!
      const A = g.nodes[w.a]!
      const B = g.nodes[w.b]!
      const aPts = endPoints(e.a!)
      const bPts = endPoints(e.b!)
      const arc = arcs?.get(id)
      const o = buildOutline(id, aPts, bPts, arc, w.thickness)
      // Demotions only move corners towards their node, so this holds unless the caps themselves
      // are malformed (extreme thickness ratios at sharp angles): fall back to the bare footprint.
      outlines.set(id, checkOutline(o, aPts, bPts, e.a!, e.b!, A, B) === 0 ? o : footprint(id, A, B, w.thickness, arc))
    }
  }

  const joins: WallJoins = { nodes, slots }
  joinCache.set(outlines, joins)
  return { outlines, joins }
}

/** Set the end builds of all walls at a node of degree >= 2 from its sectors. */
function assignEnds(nb: NodeBuild, setEnd: (e: IncidentWall, end: EndBuild) => void) {
  const { n, list, sectors, free, demoted } = nb
  const deg = list.length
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
      const bi = (x - 1 + deg) % deg
      const before = sectors[bi]!
      const after = sectors[x]!
      if (x === ii) {
        const plus = after.plusI
        setEnd(e, {
          minus: before.minusJ,
          centre: null,
          plus: [{ x: n.x + nx * e.half, y: n.y + ny * e.half }],
          minusCorner: before.minusJ[0]!,
          plusCorner: plus[plus.length - 1]!,
        })
      } else if (x === ki) {
        const plus = after.plusI
        setEnd(e, {
          minus: [{ x: n.x + nx * e.half, y: n.y + ny * e.half }],
          centre: null,
          plus,
          minusCorner: before.minusJ[0]!,
          plusCorner: plus[plus.length - 1]!,
        })
      } else {
        // With any overlap join at the node, stems end through the node itself (so that neighbouring
        // stems still share their spoke and the demoted ones cover their own footprint).
        const centre = demoted ? n : centreT
        const plus = after.plusI
        setEnd(e, { minus: before.minusJ, centre, plus, minusCorner: before.minusJ[0]!, plusCorner: plus[plus.length - 1]! })
      }
    }
  } else {
    for (let x = 0; x < deg; x++) {
      const minus = sectors[(x - 1 + deg) % deg]!.minusJ
      const plus = sectors[x]!.plusI
      setEnd(list[x]!, { minus, centre: n, plus, minusCorner: minus[0]!, plusCorner: plus[plus.length - 1]! })
    }
  }
}

/**
 * Outline polygon from the end point lists aPts (aRight ... aLeft) and bPts (bLeft ... bRight). A
 * curved wall's faces follow its arc between the corners: the arc's fixed samples (shared with the
 * rooms beside it, see detectRooms) are inserted along both sides.
 */
function buildOutline(wallId: Id, aPts: Vec2[], bPts: Vec2[], arc?: Arc, thickness = 0): WallOutline {
  const aLeft = aPts[aPts.length - 1]!
  const aRight = aPts[0]!
  const bLeft = bPts[0]!
  const bRight = bPts[bPts.length - 1]!
  const polygon: Vec2[] = [aLeft]
  if (arc) polygon.push(...faceSamples(arc, thickness / 2, aLeft, bLeft))
  for (const p of bPts) polygon.push(p)
  if (arc) polygon.push(...faceSamples(arc, -thickness / 2, aRight, bRight).reverse())
  for (let k = 0; k < aPts.length - 1; k++) polygon.push(aPts[k]!)
  return arc ? { wallId, polygon, aLeft, aRight, bLeft, bRight, arc } : { wallId, polygon, aLeft, aRight, bLeft, bRight }
}

/** Arc samples (offset `off`, a -> b order) strictly between the corner points p (near a) and q (near b). */
export function faceSamples(arc: Arc, off: number, p: Vec2, q: Vec2): Vec2[] {
  return arcSamples(arc, off, arcParam(arc, p), arcParam(arc, q))
}

/** Square-ended footprint of a wall (last-resort outline). */
function footprint(wallId: Id, A: Vec2, B: Vec2, thickness: number, arc?: Arc): WallOutline {
  if (arc) {
    const left = arcPolyline(arc, thickness / 2)
    const right = arcPolyline(arc, -thickness / 2)
    const polygon = [...left, ...right.reverse()]
    return { wallId, polygon, aLeft: left[0]!, bLeft: left[left.length - 1]!, bRight: right[0]!, aRight: right[right.length - 1]!, arc }
  }
  const L = Math.hypot(B.x - A.x, B.y - A.y)
  const h = Math.max(0, thickness) / 2
  const px = (-(B.y - A.y) / L) * h
  const py = ((B.x - A.x) / L) * h
  const aLeft = { x: A.x + px, y: A.y + py }
  const bLeft = { x: B.x + px, y: B.y + py }
  const bRight = { x: B.x - px, y: B.y - py }
  const aRight = { x: A.x - px, y: A.y - py }
  return { wallId, polygon: [aLeft, bLeft, bRight, aRight], aLeft, aRight, bLeft, bRight }
}

/**
 * Validate a wall outline against short-wall conflicts. Returns 0 when it is fine, otherwise bit
 * flags of the end sides whose convex sectors should be demoted: 1 = a-left, 2 = a-right,
 * 4 = b-left, 8 = b-right (16 = malformed without a conflicting side). Fast path: the two end caps
 * are separated along the wall axis (always the case for walls longer than their joins).
 */
function checkOutline(o: WallOutline, aPts: Vec2[], bPts: Vec2[], ea: EndBuild, eb: EndBuild, A: Vec2, B: Vec2): number {
  const dx = B.x - A.x
  const dy = B.y - A.y
  const L = Math.hypot(dx, dy)
  const ux = dx / L
  const uy = dy / L
  // Each side: the join corner at a must stay before the one at b (positions along a->b). Left side
  // = plus side at a, minus side at b.
  const tAL = (ea.plusCorner.x - A.x) * ux + (ea.plusCorner.y - A.y) * uy
  const tAR = (ea.minusCorner.x - A.x) * ux + (ea.minusCorner.y - A.y) * uy
  const tBL = (eb.minusCorner.x - A.x) * ux + (eb.minusCorner.y - A.y) * uy
  const tBR = (eb.plusCorner.x - A.x) * ux + (eb.plusCorner.y - A.y) * uy
  let flags = 0
  if (tAL > tBL - SHORT_EPS) flags |= (tAL > SHORT_EPS ? 1 : 0) | (tBL < L - SHORT_EPS ? 4 : 0)
  if (tAR > tBR - SHORT_EPS) flags |= (tAR > SHORT_EPS ? 2 : 0) | (tBR < L - SHORT_EPS ? 8 : 0)
  if (flags) return flags
  // Fast path: cap A strictly before cap B along the axis, and both caps strictly monotone across
  // the wall (lateral s = perp(d)·p increasing from aRight to aLeft, decreasing from bLeft to bRight).
  // Then the polygon is simple with the usual orientation.
  let ok = true
  let maxA = -Infinity
  let prev = -Infinity
  for (const p of aPts) {
    const rx = p.x - A.x
    const ry = p.y - A.y
    const t = rx * ux + ry * uy
    const s = ry * ux - rx * uy
    if (t > maxA) maxA = t
    if (s <= prev + SHORT_EPS) ok = false
    prev = s
  }
  let minB = Infinity
  prev = Infinity
  for (const p of bPts) {
    const rx = p.x - A.x
    const ry = p.y - A.y
    const t = rx * ux + ry * uy
    const s = ry * ux - rx * uy
    if (t < minB) minB = t
    if (s >= prev - SHORT_EPS) ok = false
    prev = s
  }
  if ((ok && maxA < minB - SHORT_EPS) || isSimpleOutline(o.polygon)) return 0
  return 31
}

/** Strictly simple polygon (no zero-length edges, no fold-backs, non-adjacent edges keep apart)
 *  with negative signedArea (the orientation of all wall outlines). O(n²); n is small. */
function isSimpleOutline(p: Vec2[]): boolean {
  const n = p.length
  if (n < 3) return false
  let area = 0
  for (let i = 0; i < n; i++) {
    const a = p[i]!
    const b = p[(i + 1) % n]!
    const c = p[(i + 2) % n]!
    area += a.x * b.y - b.x * a.y
    const ex = b.x - a.x
    const ey = b.y - a.y
    const l = Math.hypot(ex, ey)
    if (l < SHORT_EPS) return false
    const fx = c.x - b.x
    const fy = c.y - b.y
    if (Math.abs(ex * fy - ey * fx) <= SHORT_EPS * l && ex * fx + ey * fy < 0) return false
  }
  if (area >= 0) return false
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      if (segmentsTouch(p[i]!, p[(i + 1) % n]!, p[j]!, p[(j + 1) % n]!)) return false
    }
  }
  return true
}

/** Do segments ab and cd intersect or come within SHORT_EPS of each other? */
function segmentsTouch(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o1 = orient(a, b, c)
  const o2 = orient(a, b, d)
  const o3 = orient(c, d, a)
  const o4 = orient(c, d, b)
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true
  return (
    pointSegDist(a, c, d) < SHORT_EPS ||
    pointSegDist(b, c, d) < SHORT_EPS ||
    pointSegDist(c, a, b) < SHORT_EPS ||
    pointSegDist(d, a, b) < SHORT_EPS
  )
}

function orient(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

function pointSegDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const l2 = dx * dx + dy * dy
  let t = l2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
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
      return { plusI: [q], minusJ: [q], face: [q], convex: false }
    }
    return { plusI: [pi], minusJ: [pj], face: [pj, pi], convex: false }
  }
  const convex = delta < Math.PI
  if (delta > COLLINEAR_TOL) {
    const c = lineIntersect(pi, ei.dir, pj, ej.dir)
    if (c) {
      const limit = MITER_LIMIT * Math.max(ei.half, ej.half)
      if (dist(c, n) <= limit) return { plusI: [c], minusJ: [c], face: [c], convex }
      if (delta < Math.PI) {
        // Convex (inner) corner: this is the true meeting point of the two faces; keep it unless it
        // lies beyond the end of either wall (very sharp V with short walls), or behind the node on
        // one of them (nearly straight continuation with a thickness change: long thin wedge).
        const ai = (c.x - n.x) * ei.dir.x + (c.y - n.y) * ei.dir.y
        const aj = (c.x - n.x) * ej.dir.x + (c.y - n.y) * ej.dir.y
        if (ai >= 0 && aj >= 0 && ai <= ei.length && aj <= ej.length) return { plusI: [c], minusJ: [c], face: [c], convex }
      }
    }
  }
  // Bevel (sharp reflex corner, or overlapping / parallel walls).
  const m = { x: (pi.x + pj.x) / 2, y: (pi.y + pj.y) / 2 }
  return { plusI: [m, pi], minusJ: [pj, m], face: [pj, pi], convex }
}

/** Overlap join of a convex sector (short-wall fallback): both walls end square at the node, so
 *  each keeps its own footprint there; the face (room corner) is unchanged. */
function overlapSector(n: Vec2, ei: IncidentWall, ej: IncidentWall, face: Vec2[]): SectorBuild {
  const pi = { x: n.x - ei.dir.y * ei.half, y: n.y + ei.dir.x * ei.half }
  const pj = { x: n.x + ej.dir.y * ej.half, y: n.y - ej.dir.x * ej.half }
  return { plusI: [pi], minusJ: [pj], face, convex: true }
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
    const path = wallPath(A, B, w.sagitta)
    const bb = path.arc ? pathBounds(path) : { minX: Math.min(A.x, B.x), maxX: Math.max(A.x, B.x), minY: Math.min(A.y, B.y), maxY: Math.max(A.y, B.y) }
    if (p.x < bb.minX - tol || p.x > bb.maxX + tol || p.y < bb.minY - tol || p.y > bb.maxY + tol) continue
    const L = path.length
    if (L <= 2 * tol) continue
    const c = pathClosest(path, p)
    if (c.along < tol || c.along > L - tol) continue
    if (c.dist <= bestD) {
      bestD = c.dist
      best = { wallId: w.id, point: c.point, along: c.along }
    }
  }
  return best
}

/** Is p inside the joined outline of some wall? returns top-most hit (last in iteration order). */
export function hitWallOutline(outlines: Map<Id, WallOutline>, p: Vec2, accept?: (id: Id) => boolean): Id | null {
  let hit: Id | null = null
  for (const [oid, o] of outlines) {
    if (accept && !accept(oid)) continue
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
 *  projected onto the wall. Collinear overlaps report the nodes inside a-b and a/b inside the wall.
 *  With `sagitta`, the probe a-b is that arc (t is then the arc parameter); curved walls are hit along
 *  their arcs. */
export function findCrossings(
  g: WallGraph,
  a: Vec2,
  b: Vec2,
  excludeWalls?: Set<Id>,
  sagitta?: number,
): { point: Vec2; t: number; wallId?: Id; along?: number; nodeId?: Id }[] {
  const out: { point: Vec2; t: number; wallId?: Id; along?: number; nodeId?: Id }[] = []
  const probe = wallPath(a, b, sagitta)
  const L = probe.length
  if (L < 1e-9) return out
  const T = TOUCH_TOL
  const pb = pathBounds(probe)
  const minX = pb.minX - T
  const maxX = pb.maxX + T
  const minY = pb.minY - T
  const maxY = pb.maxY + T
  const seen = new Set<Id>()

  const checkNode = (id: Id, P: WallNode) => {
    if (seen.has(id)) return
    seen.add(id)
    if (P.x < minX || P.x > maxX || P.y < minY || P.y > maxY) return
    const c = pathClosest(probe, P)
    if (c.dist > T) return
    if (c.along <= T || L - c.along <= T) return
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
    const path = wallPath(A, B, w.sagitta)
    const bb = path.arc ? pathBounds(path) : { minX: Math.min(A.x, B.x), maxX: Math.max(A.x, B.x), minY: Math.min(A.y, B.y), maxY: Math.max(A.y, B.y) }
    if (bb.maxX < minX || bb.minX > maxX || bb.maxY < minY || bb.minY > maxY) continue
    const WL = path.length
    if (WL <= 2 * T) continue
    const hits: { point: Vec2; t: number; along: number }[] = []
    const addHit = (point: Vec2, t: number, along: number) => {
      if (along <= T || WL - along <= T) return
      for (const h of hits) if (Math.abs(h.t - t) * L <= T) return
      hits.push({ point, t, along })
    }
    // a / b resting on the wall interior (T touch, possibly with tiny numerical gap)
    const ca = pathClosest(path, a)
    if (ca.dist <= T) addHit(ca.point, 0, ca.along)
    const cb = pathClosest(path, b)
    if (cb.dist <= T) addHit(cb.point, 1, cb.along)
    for (const x of intersectPaths(probe, path)) addHit(x.point, x.t, x.u * WL)
    for (const h of hits) out.push({ point: h.point, t: h.t, wallId: w.id, along: h.along })
  }
  out.sort((p, q) => p.t - q.t)
  return out
}
