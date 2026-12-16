// High-level wall-graph edits, expressed on a transaction so they are undoable.
import type { Tx } from '../stores/document'
import type { DocSettings, Id, Opening, Vec2, Wall, WallMaterial, WallNode, WallType } from './types'
import type { SheetId } from './sheets'
import { WALL_THICKNESS } from './defaults'
import { newId } from './ids'
import { closestOnSegment, dist, eq } from '../geometry/vec'
import { findCrossings, type WallGraph } from '../geometry/walls'
import { arcClosest, subArcSagitta, wallArc } from '../geometry/arc'

export type PointRef = { point: Vec2; nodeId?: Id; wallId?: Id }

const MERGE_TOL = 0.5 // mm

/** Centre-line length of a wall (arc length for a curved wall). */
export function wallLength(g: WallGraph, w: Wall): number {
  const arc = wallArc(g, w)
  if (arc) return arc.length
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  return a && b ? dist(a, b) : 0
}

/** Same shape key for two walls between the same nodes (a straight and a curved wall may coexist). */
export function wallShapeKey(w: Wall): string {
  const s = Math.round((w.a < w.b ? 1 : -1) * (w.sagitta ?? 0))
  const lo = w.a < w.b ? w.a : w.b
  const hi = w.a < w.b ? w.b : w.a
  return `${lo}|${hi}|${Math.abs(s) < 1 ? 0 : s}`
}

export function wallsAtNode(g: WallGraph, nodeId: Id): Wall[] {
  const out: Wall[] = []
  for (const k in g.walls) {
    const w = g.walls[k]
    if (w.a === nodeId || w.b === nodeId) out.push(w)
  }
  return out
}

export function findNodeAt(g: WallGraph, p: Vec2, tol = MERGE_TOL): Id | null {
  for (const k in g.nodes) if (dist(g.nodes[k], p) <= tol) return k
  return null
}

export function addNode(tx: Tx, p: Vec2): Id {
  const id = newId('n')
  tx.set('nodes', id, { id, x: p.x, y: p.y } as WallNode)
  return id
}

/** Split a wall at a point (projected onto it). Returns the new node id. Openings keep their position. */
export function splitWall(tx: Tx, g: WallGraph, wallId: Id, p: Vec2, openings: Record<Id, Opening>): Id {
  const w = g.walls[wallId]
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  const arc = wallArc(g, w)
  const c = arc ? arcClosest(arc, p) : null
  const point = c ? c.point : closestOnSegment(p, a, b).point
  if (eq(point, a, MERGE_TOL)) return w.a
  if (eq(point, b, MERGE_TOL)) return w.b
  const n = addNode(tx, point)
  const splitAt = c ? c.along : dist(a, point)
  const w2: Wall = { ...w, id: newId('w'), a: n, b: w.b }
  const w1: Wall = { ...w, b: n }
  if (arc && c) {
    // both parts keep the circle: each gets the sagitta of its part of the arc
    w1.sagitta = subArcSagitta(arc, 0, c.t)
    w2.sagitta = subArcSagitta(arc, c.t, 1)
  }
  tx.set('walls', wallId, w1)
  tx.set('walls', w2.id, w2)
  for (const k in openings) {
    const o = openings[k]
    if (o.wallId !== wallId) continue
    if (o.offset > splitAt) tx.set('openings', o.id, { ...o, wallId: w2.id, offset: o.offset - splitAt })
  }
  return n
}

/** Resolve a snapped point to a node id, creating/splitting as needed. */
export function resolveNode(tx: Tx, g: WallGraph, ref: PointRef, openings: Record<Id, Opening>): Id {
  if (ref.nodeId && g.nodes[ref.nodeId]) return ref.nodeId
  const existing = findNodeAt(g, ref.point)
  if (existing) return existing
  if (ref.wallId && g.walls[ref.wallId]) return splitWall(tx, g, ref.wallId, ref.point, openings)
  return addNode(tx, ref.point)
}

/**
 * Add a straight wall from `start` to `end`, splitting any walls it crosses or touches so the
 * graph stays planar (T- and X-junctions join cleanly). Returns the end node id.
 */
export function addWall(
  tx: Tx,
  g: WallGraph,
  start: PointRef,
  end: PointRef,
  props: NewWallProps,
  openings: Record<Id, Opening>,
): Id | null {
  if (dist(start.point, end.point) < 1) return null
  // Crossings are computed before creating anything, so a start/end lying on a wall interior
  // splits that wall instead of creating a second, coincident node.
  const startPt = start.nodeId && g.nodes[start.nodeId] ? g.nodes[start.nodeId] : start.point
  const endPt = end.nodeId && g.nodes[end.nodeId] ? g.nodes[end.nodeId] : end.point
  const crossings = findCrossings(g, startPt, endPt)
  const chain: Id[] = []
  const push = (id: Id | undefined) => {
    if (id && id !== chain[chain.length - 1]) chain.push(id)
  }
  const atStart = crossings.length && crossings[0].t <= 1e-6 ? crossings.shift()! : null
  const atEnd = crossings.length && crossings[crossings.length - 1].t >= 1 - 1e-6 ? crossings.pop()! : null
  const resolveAt = (ref: PointRef, c: (typeof crossings)[number] | null): Id => {
    if (ref.nodeId && g.nodes[ref.nodeId]) return ref.nodeId
    if (c?.nodeId) return c.nodeId
    if (c?.wallId && g.walls[c.wallId]) return splitWall(tx, g, c.wallId, c.point, openings)
    return resolveNode(tx, g, ref, openings)
  }
  push(resolveAt(start, atStart))
  for (const c of crossings) {
    let id: Id | undefined = c.nodeId
    if (!id && c.wallId && g.walls[c.wallId]) id = splitWall(tx, g, c.wallId, c.point, openings)
    push(id)
  }
  const b = resolveAt(end, atEnd)
  push(b)
  for (let i = 0; i < chain.length - 1; i++) {
    const n1 = chain[i]
    const n2 = chain[i + 1]
    if (n1 === n2) continue
    // avoid duplicate walls between the same nodes
    let dup = false
    for (const k in g.walls) {
      const w = g.walls[k]
      if (((w.a === n1 && w.b === n2) || (w.a === n2 && w.b === n1)) && wallShapeKey(w) === wallShapeKey({ ...w, a: n1, b: n2, sagitta: undefined })) { dup = true; break }
    }
    if (dup) continue
    const id = newId('w')
    const w: Wall = { id, a: n1, b: n2, thickness: props.thickness, type: props.type }
    if (props.status && props.status !== 'existing') w.status = props.status
    if (props.material) w.material = props.material
    if (props.loadBearing) w.loadBearing = true
    if (props.height) w.height = props.height
    tx.set('walls', id, w)
  }
  return b
}

/** Properties a drawing tool gives new walls. */
export interface NewWallProps {
  thickness: number
  type: WallType
  status?: Wall['status']
  material?: WallMaterial
  loadBearing?: boolean
  /** Lower than the ceiling (half-height walls, bar counters). */
  height?: number
}

/**
 * Properties of walls drawn now: the wall tool options (thickness, type, material, load-bearing),
 * and the status the open sheet implies (new on Перегородки, existing on the base plan).
 */
export function newWallProps(doc: { settings: DocSettings; sheet: SheetId }, type?: WallType): NewWallProps {
  const s = doc.settings
  const t = type ?? s.defaultWallType
  const thickness = type === 'parapet' ? WALL_THICKNESS.parapet : s.defaultWallThickness || WALL_THICKNESS[t]
  const p: NewWallProps = { thickness, type: t, status: doc.sheet === 'partitions' ? 'new' : 'existing' }
  if (s.defaultWallMaterial) p.material = s.defaultWallMaterial
  if (s.defaultLoadBearing && type !== 'parapet') p.loadBearing = true
  return p
}

/** Delete a wall plus its openings; drop nodes left with no walls. */
export function deleteWall(tx: Tx, g: WallGraph, wallId: Id, openings: Record<Id, Opening>) {
  const w = g.walls[wallId]
  if (!w) return
  tx.remove('walls', wallId)
  for (const k in openings) if (openings[k].wallId === wallId) tx.remove('openings', k)
  for (const n of [w.a, w.b]) if (wallsAtNode(g, n).length === 0) tx.remove('nodes', n)
  for (const n of [w.a, w.b]) if (g.nodes[n]) healNode(tx, g, n, openings)
}

/**
 * If a node joins exactly two collinear walls of the same type/thickness, merge them back into
 * one wall (undo of an earlier split). Keeps the graph tidy after deletions.
 */
export function healNode(tx: Tx, g: WallGraph, nodeId: Id, openings: Record<Id, Opening>) {
  const ws = wallsAtNode(g, nodeId)
  if (ws.length !== 2) return
  const [w1, w2] = ws
  if (w1.thickness !== w2.thickness || w1.type !== w2.type || w1.status !== w2.status || w1.height !== w2.height) return
  if (w1.material !== w2.material || !!w1.loadBearing !== !!w2.loadBearing) return
  if (w1.sagitta !== undefined || w2.sagitta !== undefined) return
  const o1 = w1.a === nodeId ? w1.b : w1.a
  const o2 = w2.a === nodeId ? w2.b : w2.a
  const p = g.nodes[nodeId]
  const p1 = g.nodes[o1]
  const p2 = g.nodes[o2]
  const { point } = closestOnSegment(p, p1, p2)
  if (dist(point, p) > 0.01 || dist(p1, p) < 1 || dist(p2, p) < 1) return
  // keep w1, oriented o1 -> o2
  const l1 = dist(p1, p)
  const newW1: Wall = { ...w1, a: o1, b: o2 }
  for (const k in openings) {
    const o = openings[k]
    if (o.wallId === w1.id) {
      const along = w1.a === o1 ? o.offset : l1 - o.offset
      const flip = w1.a !== o1
      tx.set('openings', k, { ...o, offset: along, ...(flip ? { side: (-o.side) as 1 | -1, hinge: o.hinge === 'start' ? 'end' : 'start' } : {}) })
    } else if (o.wallId === w2.id) {
      const l2 = dist(p, p2)
      const along = w2.a === nodeId ? o.offset : l2 - o.offset
      const flip = w2.a !== nodeId
      tx.set('openings', k, {
        ...o,
        wallId: w1.id,
        offset: l1 + along,
        ...(flip ? { side: (-o.side) as 1 | -1, hinge: o.hinge === 'start' ? 'end' : 'start' } : {}),
      })
    }
  }
  tx.remove('walls', w2.id)
  tx.set('walls', w1.id, newW1)
  tx.remove('nodes', nodeId)
}

/** Merge node `from` into node `into` (rewire walls, drop degenerate/duplicate walls). */
export function mergeNodes(tx: Tx, g: WallGraph, from: Id, into: Id, openings: Record<Id, Opening>) {
  if (from === into) return
  for (const w of wallsAtNode(g, from)) {
    const nw: Wall = { ...w, a: w.a === from ? into : w.a, b: w.b === from ? into : w.b }
    if (nw.a === nw.b) {
      deleteWall(tx, g, w.id, openings)
      continue
    }
    const dup = Object.values(g.walls).some((o) => o.id !== w.id && wallShapeKey(o) === wallShapeKey(nw))
    if (dup) {
      tx.remove('walls', w.id)
      for (const k in openings) if (openings[k].wallId === w.id) tx.remove('openings', k)
    } else tx.set('walls', w.id, nw)
  }
  tx.remove('nodes', from)
}

/** Wall direction helpers */
export function wallPoints(g: WallGraph, w: Wall): [Vec2, Vec2] {
  return [g.nodes[w.a], g.nodes[w.b]]
}

/**
 * Restore planarity around walls edited in `tx` (moved, rotated, pasted...): walls must only meet
 * at shared nodes, or room detection and wall joins break. For every wall touched by the
 * transaction (directly or through one of its nodes):
 *  - nodes that coincide with another node are merged;
 *  - an endpoint lying on another wall's interior splits that wall and connects to it (T-junction);
 *  - a node of another wall lying on this wall's interior splits this wall;
 *  - two walls crossing in their interiors are both split at the crossing (X-junction);
 *  - duplicate walls (same two nodes, e.g. from collinear overlaps) are removed.
 * Call it right before `tx.commit()`. Cost is O(dirty walls × walls), paid once per edit.
 */
export function planarize(tx: Tx, g: WallGraph, openings: Record<Id, Opening>): void {
  const dirtyNodes = new Set<Id>(tx.touched('nodes').filter((id) => g.nodes[id]))
  const queue: Id[] = []
  const queued = new Set<Id>()
  const enqueue = (id: Id) => {
    if (g.walls[id] && !queued.has(id)) {
      queued.add(id)
      queue.push(id)
    }
  }
  for (const id of tx.touched('walls')) enqueue(id)
  if (dirtyNodes.size) for (const k in g.walls) if (dirtyNodes.has(g.walls[k].a) || dirtyNodes.has(g.walls[k].b)) enqueue(k)
  if (!queue.length) return
  for (const id of queue) {
    const w = g.walls[id]
    if (w) {
      dirtyNodes.add(w.a)
      dirtyNodes.add(w.b)
    }
  }

  // 1. merge coincident nodes
  for (const n of dirtyNodes) {
    const p = g.nodes[n]
    if (!p) continue
    for (const k in g.nodes) {
      if (k !== n && dist(g.nodes[k], p) <= MERGE_TOL) {
        mergeNodes(tx, g, n, k, openings)
        for (const w of wallsAtNode(g, k)) {
          queued.delete(w.id)
          enqueue(w.id)
        }
        break
      }
    }
  }

  // 2. split at touches and crossings until no dirty wall has any left
  let guard = 20 * (Object.keys(g.walls).length + 10)
  while (queue.length && guard-- > 0) {
    const id = queue.shift()!
    queued.delete(id)
    const w = g.walls[id]
    if (!w) continue
    const A = g.nodes[w.a]
    const B = g.nodes[w.b]
    if (!A || !B) continue
    const crossings = findCrossings(g, A, B, new Set([id]), w.sagitta)
    const c = crossings.find((x) => x.nodeId !== w.a && x.nodeId !== w.b && !(x.wallId && sharesNode(g, x.wallId, w)))
    if (!c) continue
    let at: Id
    if (c.nodeId) {
      // another wall's node lies on this wall: split this wall there
      const n = splitWall(tx, g, id, g.nodes[c.nodeId], openings)
      if (n !== c.nodeId) mergeNodes(tx, g, n, c.nodeId, openings)
      at = c.nodeId
    } else if (c.wallId && g.walls[c.wallId]) {
      const endNode = c.t <= 1e-6 ? w.a : c.t >= 1 - 1e-6 ? w.b : null
      const n1 = splitWall(tx, g, c.wallId, c.point, openings)
      if (endNode) {
        // this wall's endpoint touches the other wall's interior (T-junction)
        if (n1 !== endNode) mergeNodes(tx, g, n1, endNode, openings)
        at = endNode
      } else {
        const n2 = splitWall(tx, g, id, g.nodes[n1], openings)
        if (n2 !== n1) mergeNodes(tx, g, n2, n1, openings)
        at = n1
      }
    } else continue
    for (const x of wallsAtNode(g, at)) enqueue(x.id)
    enqueue(id)
  }

  // 3. drop duplicate walls between the same two nodes
  const seen = new Map<string, Id>()
  for (const k of Object.keys(g.walls)) {
    const w = g.walls[k]
    const key = wallShapeKey(w)
    const prev = seen.get(key)
    if (!prev) {
      seen.set(key, k)
      continue
    }
    // keep the thicker wall; move openings of the dropped one onto it
    const keep = g.walls[prev].thickness >= w.thickness ? prev : k
    const drop = keep === prev ? k : prev
    const kw = g.walls[keep]
    const dw = g.walls[drop]
    for (const o in openings) {
      const op = openings[o]
      if (op.wallId !== drop) continue
      const flip = kw.a !== dw.a
      tx.set('openings', o, flip ? { ...op, wallId: keep, offset: wallLength(g, kw) - op.offset, side: (-op.side) as 1 | -1 } : { ...op, wallId: keep })
    }
    tx.remove('walls', drop)
    seen.set(key, keep)
  }
}

function sharesNode(g: WallGraph, otherId: Id, w: Wall): boolean {
  const o = g.walls[otherId]
  return !!o && (o.a === w.a || o.a === w.b || o.b === w.a || o.b === w.b)
}
