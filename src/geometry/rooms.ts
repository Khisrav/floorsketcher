import type { Id, Vec2 } from '../model/types'
import type { WallGraph, WallJoins, WallOutline } from './walls'
import { computeWallJoins, computeWallOutlines, faceSamples, getWallJoins } from './walls'
import { arcSamples } from './arc'

export interface DetectedRoom {
  /** Stable key: the face's node ids rotated so the smallest id is first, joined by ',' (direction-normalised). */
  key: string
  /** Node ids around the face, in traversal order. */
  nodeIds: Id[]
  /** Polygon through wall centre-line nodes. */
  centerPolygon: Vec2[]
  /** Interior (clear) polygon, bounded by the inner faces of the walls (uses the outline corners). */
  innerPolygon: Vec2[]
  /** Clear interior area in mm². */
  area: number
  /** Wall ids around the face, in traversal order (wallIds[i] leads from nodeIds[i-1] to nodeIds[i]). */
  wallIds: Id[]
}

/**
 * Rooms of the plan as it will be after the renovation: walls marked for demolition do not bound rooms
 * (the room runs through them). Same as detectRooms when no wall is marked.
 */
export function detectPlanRooms(g: WallGraph, outlines: Map<Id, WallOutline>): DetectedRoom[] {
  let any = false
  for (const id in g.walls) if (g.walls[id].status === 'demolish') { any = true; break }
  if (!any) return detectRooms(g, outlines)
  const walls: WallGraph['walls'] = {}
  for (const id in g.walls) if (g.walls[id].status !== 'demolish') walls[id] = g.walls[id]
  const kept = { nodes: g.nodes, walls }
  return detectRooms(kept, computeWallOutlines(kept))
}

/** Faces with a clear area below this (mm²) are discarded (0.1 m²). */
export const MIN_ROOM_AREA = 1e5

/**
 * Find enclosed rooms (bounded faces of the planar wall graph). Assumes walls only meet at nodes
 * (the document splits walls at T-junctions). Dangling walls (degree-1 chains) must not break
 * detection: faces are traced with a half-edge "next = most clockwise turn" walk, the unbounded
 * outer face(s) are discarded (negative/positive orientation), as are faces whose area is < 0.1 m².
 * Handles multiple disconnected components and holes (an island component inside a room is
 * reported as its own rooms; the outer room is not required to subtract it).
 *
 * Details:
 * - Walk: arriving at node v along wall inc[r] (v's incidence sorted by angle), leave along
 *   inc[r-1]. The face then always lies on the +perp (left) side of each half-edge, so bounded
 *   faces have positive signedArea (screen-clockwise) and outer faces negative / zero.
 * - innerPolygon is the concatenation of the join corner points of the traversed sectors
 *   (NodeJoin.sectors). A dangling wall inside a room is walked down one side and back the other,
 *   so its footprint becomes a slot in innerPolygon and `area` (shoelace of innerPolygon) is the
 *   room's clear area minus the dangling wall's footprint.
 * - key: among all rotations of the node sequence and of its reverse that start at the smallest
 *   node id, the lexicographically smallest (element-wise) — independent of start and direction.
 *   Note the key changes whenever the face's topology changes (wall split, dangling wall added).
 */
export function detectRooms(g: WallGraph, outlines: Map<Id, WallOutline>): DetectedRoom[] {
  const joins: WallJoins = getWallJoins(outlines) ?? computeWallJoins(g).joins
  const { nodes, slots } = joins

  // Index walls that take part in the graph.
  const wallIds: Id[] = []
  const wallA: Id[] = []
  const wallB: Id[] = []
  const slotA: number[] = []
  const slotB: number[] = []
  const index = new Map<Id, number>()
  for (const [id, s] of slots) {
    const w = g.walls[id]
    if (!w || s.a < 0 || s.b < 0) continue
    index.set(id, wallIds.length)
    wallIds.push(id)
    wallA.push(w.a)
    wallB.push(w.b)
    slotA.push(s.a)
    slotB.push(s.b)
  }
  const W = wallIds.length
  const visited = new Uint8Array(W * 2)
  const rooms: DetectedRoom[] = []

  for (let w0 = 0; w0 < W; w0++) {
    for (let d0 = 0; d0 < 2; d0++) {
      if (visited[w0 * 2 + d0]) continue
      const nodeIds: Id[] = []
      const faceWalls: Id[] = []
      const centre: Vec2[] = []
      const inner: Vec2[] = []
      const firstIdx: number[] = []
      /** Direction each step arrived along its wall (0 = a -> b). */
      const arrive: number[] = []
      let cw = w0
      let cd = d0
      let ok = true
      for (let guard = 0; ; guard++) {
        if (guard > 2 * W) {
          ok = false
          break
        }
        visited[cw * 2 + cd] = 1
        const v = cd === 0 ? wallB[cw]! : wallA[cw]!
        const r = cd === 0 ? slotB[cw]! : slotA[cw]!
        const nj = nodes.get(v)
        if (!nj) {
          ok = false
          break
        }
        const deg = nj.inc.length
        const s = (r - 1 + deg) % deg
        nodeIds.push(v)
        faceWalls.push(wallIds[cw]!)
        arrive.push(cd)
        centre.push(nj.pos)
        firstIdx.push(inner.length)
        for (const p of nj.sectors[s]!) inner.push(p)
        const e = nj.inc[s]!
        const ni = index.get(e.wallId)
        if (ni === undefined) {
          ok = false
          break
        }
        cw = ni
        cd = e.atA ? 0 : 1
        if (cw === w0 && cd === d0) break
      }
      if (!ok) continue
      let curved = false
      for (const id of faceWalls) if (outlines.get(id)?.arc) { curved = true; break }
      // the centre polygon follows curved walls too (a room can be bounded by just two nodes)
      const centreFull = curved ? withArcs(centre, faceWalls, arrive, outlines, g) : centre
      if (centreFull.length < 3) continue
      if (shoelace(centreFull) <= 0) continue
      let poly = faceBacktracks(inner, centre, firstIdx)
        ? cleanFace(inner, centre, firstIdx)
        : selfCrosses(inner)
          ? largestLoop(inner)
          : inner
      if (!poly) continue
      // curved faces: the arc samples go between the corners (faces that needed cleaning keep chords)
      if (curved && poly === inner) poly = innerWithArcs(inner, firstIdx, faceWalls, arrive, outlines, g)
      const area = shoelace(poly)
      if (area < MIN_ROOM_AREA) continue
      rooms.push({
        key: faceKey(nodeIds),
        nodeIds,
        centerPolygon: centreFull.map((p) => ({ x: p.x, y: p.y })),
        innerPolygon: poly.map((p) => ({ x: p.x, y: p.y })),
        area,
        wallIds: faceWalls,
      })
    }
  }
  // Two faces can share their nodes when curved walls are involved (a circle split by a straight
  // wall: both halves are bounded by the same two nodes); tell them apart by their walls.
  if (rooms.length > 1) {
    const count = new Map<string, number>()
    for (const r of rooms) count.set(r.key, (count.get(r.key) ?? 0) + 1)
    for (const r of rooms) if (count.get(r.key)! > 1) r.key += '|' + [...new Set(r.wallIds)].sort().join(',')
  }
  return rooms
}

/** Centre polygon of a face with the centre-line samples of its curved walls inserted. */
function withArcs(centre: Vec2[], walls: Id[], arrive: number[], outlines: Map<Id, WallOutline>, g: WallGraph): Vec2[] {
  const out: Vec2[] = []
  for (let i = 0; i < centre.length; i++) {
    const arc = outlines.get(walls[i]!)?.arc
    if (arc && g.walls[walls[i]!]) {
      const pts = arcSamples(arc, 0, 0, 1)
      out.push(...(arrive[i] === 0 ? pts : pts.reverse()))
    }
    out.push(centre[i]!)
  }
  return out
}

/** Inner polygon with the face samples of curved walls inserted between the corners they connect. */
function innerWithArcs(inner: Vec2[], firstIdx: number[], walls: Id[], arrive: number[], outlines: Map<Id, WallOutline>, g: WallGraph): Vec2[] {
  const m = inner.length
  const n = firstIdx.length
  const out: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const k = firstIdx[i]!
    const arc = outlines.get(walls[i]!)?.arc
    const w = g.walls[walls[i]!]
    if (arc && w) {
      const prev = inner[(k - 1 + m) % m]!
      const cur = inner[k]!
      // the room is on the left of travel: the wall's left face going a -> b, its right face going b -> a
      const half = w.thickness / 2
      out.push(...(arrive[i] === 0 ? faceSamples(arc, half, prev, cur) : faceSamples(arc, -half, cur, prev).reverse()))
    }
    const end = i + 1 < n ? firstIdx[i + 1]! : m
    for (let j = k; j < end; j++) out.push(inner[j]!)
  }
  return out
}

/** Tolerance (mm) for face edge lengths. */
const FACE_EPS = 1e-6

/**
 * Does the face walk run backwards along some wall? Each step i arrives at centre[i] along the wall
 * from centre[i-1]; the face edge along that wall runs from the last corner of the previous sector
 * to inner[firstIdx[i]] and must point the same way as the wall. It does not when the wall is
 * shorter than the joins at its ends (short jog / stub swallowed by its neighbours) or when walls
 * overlap (two parallel walls closer than their thickness, connected by a short wall).
 */
function faceBacktracks(inner: Vec2[], centre: Vec2[], firstIdx: number[]): boolean {
  const m = inner.length
  const n = centre.length
  for (let i = 0; i < n; i++) {
    const c0 = centre[(i - 1 + n) % n]!
    const c1 = centre[i]!
    const k = firstIdx[i]!
    const p = inner[(k - 1 + m) % m]!
    const q = inner[k]!
    const dx = c1.x - c0.x
    const dy = c1.y - c0.y
    if ((q.x - p.x) * dx + (q.y - p.y) * dy < FACE_EPS * Math.hypot(dx, dy)) return true
  }
  return false
}

/**
 * Clean a face whose walk backtracks: every face edge lies on a line (a wall face, a bevel, a
 * thickness step or a square wall end) with the room on its left. Edges that end up with negative
 * length are dropped and their neighbours extended to meet, like edge events of a polygon offset:
 * - neighbours crossing: they meet at their intersection;
 * - neighbours parallel, same direction: the one farther from the room is dropped too (e.g. the
 *   square end of a stub swallowed by the wall it stands on), collinear ones merge;
 * - neighbours anti-parallel: a corridor between two overlapping walls has closed up; the corridor
 *   side whose removal lets the remaining edges meet properly is dropped as well.
 * Returns the cleaned polygon, or null when nothing is left of the face.
 */
function cleanFace(inner: Vec2[], centre: Vec2[], firstIdx: number[]): Vec2[] | null {
  const m = inner.length
  const n = centre.length
  // Edge k runs from vertex k to vertex k+1 along the line (inner[k], dir k).
  const dx = new Float64Array(m)
  const dy = new Float64Array(m)
  const wallEdge = new Uint8Array(m)
  for (let i = 0; i < n; i++) {
    const c0 = centre[(i - 1 + n) % n]!
    const c1 = centre[i]!
    const l = Math.hypot(c1.x - c0.x, c1.y - c0.y)
    const k = (firstIdx[i]! - 1 + m) % m
    dx[k] = (c1.x - c0.x) / l
    dy[k] = (c1.y - c0.y) / l
    wallEdge[k] = 1
  }
  const vx = new Float64Array(m)
  const vy = new Float64Array(m)
  const next = new Int32Array(m)
  const prev = new Int32Array(m)
  for (let k = 0; k < m; k++) {
    vx[k] = inner[k]!.x
    vy[k] = inner[k]!.y
    next[k] = (k + 1) % m
    prev[k] = (k - 1 + m) % m
  }
  let alive = m
  const unlink = (k: number) => {
    next[prev[k]!] = next[k]!
    prev[next[k]!] = prev[k]!
    alive--
  }
  // Intra-sector edges get their direction from their end points; drop zero-length ones.
  for (let k = 0; k < m; k++) {
    if (wallEdge[k]) continue
    const q = inner[(k + 1) % m]!
    const l = Math.hypot(q.x - vx[k]!, q.y - vy[k]!)
    if (l < FACE_EPS) {
      dx[k] = NaN
      continue
    }
    dx[k] = (q.x - vx[k]!) / l
    dy[k] = (q.y - vy[k]!) / l
  }
  for (let k = 0; k < m; k++) {
    if (Number.isNaN(dx[k]!) && alive > 3) {
      unlink(k)
      // The next edge now starts where the dropped one started (same point within FACE_EPS).
    }
  }
  if (alive < 3) return null

  const len = (k: number) => (vx[next[k]!]! - vx[k]!) * dx[k]! + (vy[next[k]!]! - vy[k]!) * dy[k]!
  // Intersection of the lines of edges a and b, or null when (nearly) parallel.
  const meet = (a: number, b: number): Vec2 | null => {
    const den = dx[a]! * dy[b]! - dy[a]! * dx[b]!
    if (Math.abs(den) < 1e-9) return null
    const px = inner[b]!.x - inner[a]!.x
    const py = inner[b]!.y - inner[a]!.y
    const t = (px * dy[b]! - py * dx[b]!) / den
    return { x: inner[a]!.x + dx[a]! * t, y: inner[a]!.y + dy[a]! * t }
  }
  // Would edges a -> b (b's start moved to v) both keep a non-negative length?
  const fits = (a: number, b: number, v: Vec2) =>
    (v.x - vx[a]!) * dx[a]! + (v.y - vy[a]!) * dy[a]! >= -FACE_EPS &&
    (vx[next[b]!]! - v.x) * dx[b]! + (vy[next[b]!]! - v.y) * dy[b]! >= -FACE_EPS
  // Join edge a directly to edge b (everything between is already unlinked).
  const join = (a: number, b: number): void => {
    if (alive < 3) return
    const v = meet(a, b)
    if (v) {
      vx[b] = v.x
      vy[b] = v.y
      return
    }
    // Parallel: signed offset of b's line to the left of a's.
    const off = (inner[b]!.x - inner[a]!.x) * -dy[a]! + (inner[b]!.y - inner[a]!.y) * dx[a]!
    if (dx[a]! * dx[b]! + dy[a]! * dy[b]! > 0) {
      if (Math.abs(off) < FACE_EPS) {
        // Collinear: merge b into a.
        unlink(b)
        return
      }
      // Keep the line nearer the room (to the left); drop the other.
      if (off > 0) {
        const pa = prev[a]!
        unlink(a)
        join(pa, b)
      } else {
        const nb = next[b]!
        unlink(b)
        join(a, nb)
      }
      return
    }
    // Anti-parallel: a closed corridor. Drop b (a meets b's successor) or a (a's predecessor meets b).
    const nb = next[b]!
    const pa = prev[a]!
    const vb = meet(a, nb)
    if (vb && fits(a, nb, vb)) {
      unlink(b)
      join(a, nb)
      return
    }
    const va = meet(pa, b)
    unlink(a)
    if (va && fits(pa, b, va)) join(pa, b)
    else join(pa, b)
  }

  for (let guard = 0; guard < 4 * m && alive >= 3; guard++) {
    // Find an edge running backwards.
    let bad = -1
    let k = next[0]!
    // Start from any alive edge: walk the ring once.
    let start = -1
    for (let j = 0; j < m; j++) if (next[prev[j]!] === j && prev[next[j]!] === j) { start = j; break }
    if (start < 0) return null
    k = start
    do {
      if (len(k) < -FACE_EPS) {
        bad = k
        break
      }
      k = next[k]!
    } while (k !== start)
    if (bad < 0) break
    const a = prev[bad]!
    const b = next[bad]!
    unlink(bad)
    join(a, b)
  }
  if (alive < 3) return null
  const out: Vec2[] = []
  let start = -1
  for (let j = 0; j < m; j++) if (next[prev[j]!] === j && prev[next[j]!] === j) { start = j; break }
  if (start < 0) return null
  let k = start
  do {
    const p = { x: vx[k]!, y: vy[k]! }
    const last = out[out.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= FACE_EPS) out.push(p)
    k = next[k]!
  } while (k !== start)
  while (out.length > 1 && Math.hypot(out[0]!.x - out[out.length - 1]!.x, out[0]!.y - out[out.length - 1]!.y) < FACE_EPS) out.pop()
  // Pockets cut off by a wall face further along (several short walls swallowed by one thick wall)
  // still cross the rest of the face.
  return largestLoop(out)
}

/** Split a face polygon at its self-crossings and keep the largest room-oriented (positive) loop.
 *  Negative loops are pockets inside walls; small positive ones are slivers pinched off by
 *  overlapping walls. */
function largestLoop(pts: Vec2[]): Vec2[] | null {
  let best: Vec2[] | null = null
  let bestArea = 0
  for (const loop of simpleLoops(pts, 0)) {
    const a = shoelace(loop)
    if (a > bestArea) {
      bestArea = a
      best = loop
    }
  }
  return best
}

/** Do two non-adjacent edges of the closed polygon touch? (walls overlapping without a short wall
 *  between them, e.g. at a very sharp V). O(n²) with a bounding-box pre-test; n is small. */
function selfCrosses(p: Vec2[]): boolean {
  const n = p.length
  if (n < 4) return false
  for (let i = 0; i < n; i++) {
    const a = p[i]!
    const b = p[(i + 1) % n]!
    const minX = Math.min(a.x, b.x) - FACE_EPS
    const maxX = Math.max(a.x, b.x) + FACE_EPS
    const minY = Math.min(a.y, b.y) - FACE_EPS
    const maxY = Math.max(a.y, b.y) + FACE_EPS
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) break
      const c = p[j]!
      const d = p[(j + 1) % n]!
      if ((c.x < minX && d.x < minX) || (c.x > maxX && d.x > maxX) || (c.y < minY && d.y < minY) || (c.y > maxY && d.y > maxY)) continue
      if (touchPoint(a, b, c, d)) return true
    }
  }
  return false
}

/** Remove repeated points and zero-width spikes (consecutive edges folding back). */
function dropFolds(pts: Vec2[]): Vec2[] {
  const out = pts.slice()
  for (let changed = true; changed && out.length >= 3; ) {
    changed = false
    for (let i = 0; i < out.length && out.length >= 3; i++) {
      const a = out[(i - 1 + out.length) % out.length]!
      const b = out[i]!
      const c = out[(i + 1) % out.length]!
      const ex = b.x - a.x
      const ey = b.y - a.y
      const fx = c.x - b.x
      const fy = c.y - b.y
      const le = Math.hypot(ex, ey)
      const lf = Math.hypot(fx, fy)
      if (le < FACE_EPS || (Math.abs(ex * fy - ey * fx) <= FACE_EPS * Math.max(le, lf) && ex * fx + ey * fy <= 0)) {
        out.splice(i, 1)
        changed = true
        i--
      }
    }
  }
  return out
}

/** Split a closed polygon at its self-intersections into loops without crossings. */
function simpleLoops(pts: Vec2[], depth: number): Vec2[][] {
  const p = dropFolds(pts)
  const n = p.length
  if (n < 3) return []
  if (depth > 64) return [p]
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const x = touchPoint(p[i]!, p[i + 1]!, p[j]!, p[(j + 1) % n]!)
      if (!x) continue
      const l1: Vec2[] = [x]
      for (let k = i + 1; k <= j; k++) l1.push(p[k]!)
      const l2: Vec2[] = [x]
      for (let k = j + 1; k < n; k++) l2.push(p[k]!)
      for (let k = 0; k <= i; k++) l2.push(p[k]!)
      return [...simpleLoops(l1, depth + 1), ...simpleLoops(l2, depth + 1)]
    }
  }
  return [p]
}

/** A point shared by segments ab and cd (crossing, touching, or start of a collinear overlap). */
function touchPoint(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const rx = b.x - a.x
  const ry = b.y - a.y
  const sx = d.x - c.x
  const sy = d.y - c.y
  const den = rx * sy - ry * sx
  const qx = c.x - a.x
  const qy = c.y - a.y
  const lr = Math.hypot(rx, ry)
  const ls = Math.hypot(sx, sy)
  if (lr < FACE_EPS || ls < FACE_EPS) return null
  if (Math.abs(den) > 1e-12 * lr * ls) {
    const t = (qx * sy - qy * sx) / den
    const u = (qx * ry - qy * rx) / den
    const et = FACE_EPS / lr
    const eu = FACE_EPS / ls
    if (t < -et || t > 1 + et || u < -eu || u > 1 + eu) return null
    return { x: a.x + rx * t, y: a.y + ry * t }
  }
  // Parallel: collinear overlap?
  if (Math.abs(qx * ry - qy * rx) > FACE_EPS * lr) return null
  const tc = (qx * rx + qy * ry) / (lr * lr)
  const td = ((d.x - a.x) * rx + (d.y - a.y) * ry) / (lr * lr)
  const lo = Math.max(0, Math.min(tc, td))
  const hi = Math.min(1, Math.max(tc, td))
  if (lo > hi + FACE_EPS / lr) return null
  return { x: a.x + rx * lo, y: a.y + ry * lo }
}

function shoelace(pts: Vec2[]): number {
  let s = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += pts[j]!.x * pts[i]!.y - pts[i]!.x * pts[j]!.y
  return s / 2
}

/** Canonical face key: start/direction independent (see detectRooms docs). */
export function faceKey(ids: Id[]): string {
  const n = ids.length
  if (n === 0) return ''
  let min = ids[0]!
  for (const id of ids) if (id < min) min = id
  // Candidates: (start index, direction) with ids[start] === min.
  let bestStart = -1
  let bestDir = 1
  const at = (start: number, dir: number, k: number) => ids[(((start + dir * k) % n) + n) % n]!
  for (let i = 0; i < n; i++) {
    if (ids[i] !== min) continue
    for (const dir of [1, -1]) {
      if (bestStart < 0) {
        bestStart = i
        bestDir = dir
        continue
      }
      for (let k = 1; k < n; k++) {
        const x = at(i, dir, k)
        const y = at(bestStart, bestDir, k)
        if (x === y) continue
        if (x < y) {
          bestStart = i
          bestDir = dir
        }
        break
      }
    }
  }
  const out: Id[] = new Array(n)
  for (let k = 0; k < n; k++) out[k] = at(bestStart, bestDir, k)
  return out.join(',')
}
