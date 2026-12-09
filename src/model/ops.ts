// High-level wall-graph edits, expressed on a transaction so they are undoable.
import type { Tx } from '../stores/document'
import type { Id, Opening, Vec2, Wall, WallNode, WallType } from './types'
import { newId } from './ids'
import { closestOnSegment, dist, eq } from '../geometry/vec'
import { findCrossings, type WallGraph } from '../geometry/walls'

export type PointRef = { point: Vec2; nodeId?: Id; wallId?: Id }

const MERGE_TOL = 0.5 // mm

export function wallLength(g: WallGraph, w: Wall): number {
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  return a && b ? dist(a, b) : 0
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
  const { point } = closestOnSegment(p, a, b)
  if (eq(point, a, MERGE_TOL)) return w.a
  if (eq(point, b, MERGE_TOL)) return w.b
  const n = addNode(tx, point)
  const splitAt = dist(a, point)
  const w2: Wall = { ...w, id: newId('w'), a: n, b: w.b }
  tx.set('walls', wallId, { ...w, b: n })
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
  props: { thickness: number; type: WallType },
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
      if ((w.a === n1 && w.b === n2) || (w.a === n2 && w.b === n1)) { dup = true; break }
    }
    if (dup) continue
    const id = newId('w')
    tx.set('walls', id, { id, a: n1, b: n2, thickness: props.thickness, type: props.type })
  }
  return b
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
  if (w1.thickness !== w2.thickness || w1.type !== w2.type) return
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
    const dup = Object.values(g.walls).some(
      (o) => o.id !== w.id && ((o.a === nw.a && o.b === nw.b) || (o.a === nw.b && o.b === nw.a)),
    )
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
