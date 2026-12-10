import type { Id, Vec2 } from '../../../model/types'
import type { WallGraph, WallJoins, WallOutline } from './walls'
import { computeWallJoins, getWallJoins } from './walls'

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
        centre.push(nj.pos)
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
      if (!ok || nodeIds.length < 3) continue
      if (shoelace(centre) <= 0) continue
      const area = shoelace(inner)
      if (area < MIN_ROOM_AREA) continue
      rooms.push({
        key: faceKey(nodeIds),
        nodeIds,
        centerPolygon: centre.map((p) => ({ x: p.x, y: p.y })),
        innerPolygon: inner.map((p) => ({ x: p.x, y: p.y })),
        area,
        wallIds: faceWalls,
      })
    }
  }
  return rooms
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
