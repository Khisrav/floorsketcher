// Selection-level edit operations (delete, move, rotate, mirror, duplicate ...). Each public command
// runs as one undoable transaction. The pure geometry lives in ./transform.ts.
import { canEditOn } from './sheets'
import type { DocumentStore, Tx } from '../stores/document'
import type { Id, LayerId, SelRef, SelectableKind, Vec2 } from './types'
import { LAYER_OF } from './types'
import { deleteWall, healNode, mergeNodes, planarize, splitWall, wallsAtNode } from './ops'
import { offsetAlongWall, openingFrame } from './openings'
import { dimensionGeometry } from './dimensions'
import { blockCorners } from './blocks'
import { blockLayer } from './defaults'
import { add, rad, rotate } from '../geometry/vec'
import {
  type Affine,
  type Bounds,
  applyAffine,
  boundsCenter,
  boundsValid,
  emptyBounds,
  extendBounds,
  isReflection,
  isTranslation,
  mirror,
  rotation,
  textBoxSize,
  transformBlock,
  transformDimension,
  transformOpeningOnWall,
  transformRoom,
  transformText,
  translation,
} from './transform'
import { pasteClipboard, serializeSelection } from './clipboard'

export function deleteSelection(doc: DocumentStore, items: SelRef[]) {
  if (!items.length) return
  const onlyAuto = items.every((r) => r.kind === 'autoDim')
  doc.transact(onlyAuto ? 'Hide dimension' : 'Delete', (tx) => {
    const hide: string[] = []
    for (const r of items) {
      switch (r.kind) {
        case 'autoDim':
          // automatic dimensions are derived: "deleting" one hides it
          hide.push(r.id)
          break
        case 'walls':
          deleteWall(tx, doc.graph, r.id, doc.openings)
          break
        case 'nodes':
          for (const w of wallsAtNode(doc.graph, r.id)) deleteWall(tx, doc.graph, w.id, doc.openings)
          tx.remove('nodes', r.id)
          break
        case 'autoRoom':
          tx.remove('roomMeta', r.id)
          break
        default:
          tx.remove(r.kind, r.id)
      }
    }
    if (hide.length) {
      const set = new Set([...doc.settings.hiddenAutoDims, ...hide])
      tx.setMeta('settings', { ...doc.settings, hiddenAutoDims: [...set] })
    }
  })
}

// ---------------------------------------------------------------------------------------------
// Transform targets: what a selection actually moves. Computed once per drag (O(n)), then the
// per-frame transform only touches the selected entities.
// ---------------------------------------------------------------------------------------------

export interface TransformTargets {
  /** Wall nodes to transform (walls attached to them stretch to follow). */
  nodes: Id[]
  nodeSet: Set<Id>
  /** Walls with both nodes transformed (rigidly moved). */
  fullWalls: Set<Id>
  /** Walls with at least one transformed node (geometry changes during the edit). */
  touchedWalls: Set<Id>
  /** Openings riding on fully transformed walls (swing side flips under reflection). */
  wallOpenings: Id[]
  /** Selected openings whose wall is not moving: they slide along their wall on translation. */
  slideOpenings: Id[]
  blocks: Id[]
  texts: Id[]
  dimensions: Id[]
  rooms: Id[]
}

export function collectTargets(doc: DocumentStore, items: SelRef[]): TransformTargets {
  const nodeSet = new Set<Id>()
  const blocks: Id[] = []
  const texts: Id[] = []
  const dimensions: Id[] = []
  const rooms: Id[] = []
  const selOpenings: Id[] = []
  let autoRooms: Set<string> | null = null
  for (const r of items) {
    switch (r.kind) {
      case 'walls': {
        const w = doc.walls[r.id]
        if (w) {
          nodeSet.add(w.a)
          nodeSet.add(w.b)
        }
        break
      }
      case 'nodes':
        if (doc.nodes[r.id]) nodeSet.add(r.id)
        break
      case 'autoRoom':
        ;(autoRooms ??= new Set()).add(r.id)
        break
      case 'openings':
        if (doc.openings[r.id]) selOpenings.push(r.id)
        break
      case 'blocks':
        if (doc.blocks[r.id]) blocks.push(r.id)
        break
      case 'texts':
        if (doc.texts[r.id]) texts.push(r.id)
        break
      case 'dimensions':
        if (doc.dimensions[r.id]) dimensions.push(r.id)
        break
      case 'rooms':
        if (doc.rooms[r.id]) rooms.push(r.id)
        break
    }
  }
  if (autoRooms) for (const d of doc.detectedRooms) if (autoRooms.has(d.key)) for (const n of d.nodeIds) nodeSet.add(n)

  const fullWalls = new Set<Id>()
  const touchedWalls = new Set<Id>()
  if (nodeSet.size) {
    for (const k in doc.graph.walls) {
      const w = doc.graph.walls[k]
      const ia = nodeSet.has(w.a)
      const ib = nodeSet.has(w.b)
      if (ia || ib) touchedWalls.add(k)
      if (ia && ib) fullWalls.add(k)
    }
  }
  const wallOpenings: Id[] = []
  if (fullWalls.size) for (const k in doc.openings) if (fullWalls.has(doc.openings[k].wallId)) wallOpenings.push(k)
  const slideOpenings = selOpenings.filter((id) => !fullWalls.has(doc.openings[id].wallId))
  return { nodes: [...nodeSet], nodeSet, fullWalls, touchedWalls, wallOpenings, slideOpenings, blocks, texts, dimensions, rooms }
}

export function targetsEmpty(t: TransformTargets): boolean {
  return !t.nodes.length && !t.slideOpenings.length && !t.blocks.length && !t.texts.length && !t.dimensions.length && !t.rooms.length
}

/**
 * Write the transformed entities into `tx`, reading the current document values. For live drags
 * call `tx.rollback()` first so the transform is applied to the original geometry.
 */
export function applyTransform(tx: Tx, doc: DocumentStore, t: TransformTargets, m: Affine) {
  const g = doc.graph
  // Sliding openings: target centre computed on the original wall geometry.
  if (t.slideOpenings.length && isTranslation(m)) {
    for (const id of t.slideOpenings) {
      const o = doc.openings[id]
      const f = o && openingFrame(g, o)
      if (!f) continue
      const off = offsetAlongWall(g, o.wallId, applyAffine(m, f.center), o.width)
      if (off !== null && off !== o.offset) tx.set('openings', id, { ...o, offset: off })
    }
  }
  for (const id of t.nodes) {
    const n = g.nodes[id]
    if (!n) continue
    const p = applyAffine(m, n)
    tx.set('nodes', id, { id, x: p.x, y: p.y })
  }
  if (isReflection(m)) {
    // a mirrored arc bows to the other side of its (mirrored) chord
    for (const id of t.fullWalls) {
      const w = g.walls[id]
      if (w && w.sagitta !== undefined) tx.set('walls', id, { ...w, sagitta: -w.sagitta })
    }
  }
  if (!isTranslation(m)) {
    for (const id of t.wallOpenings) {
      const o = doc.openings[id]
      if (!o) continue
      const no = transformOpeningOnWall(o, m)
      if (no !== o) tx.set('openings', id, no)
    }
  }
  for (const id of t.blocks) {
    const b = doc.blocks[id]
    if (b) tx.set('blocks', id, transformBlock(b, m))
  }
  for (const id of t.texts) {
    const x = doc.texts[id]
    if (x) tx.set('texts', id, transformText(x, m))
  }
  for (const id of t.dimensions) {
    const d = doc.dimensions[id]
    if (d) tx.set('dimensions', id, transformDimension(d, m))
  }
  for (const id of t.rooms) {
    const r = doc.rooms[id]
    if (r) tx.set('rooms', id, transformRoom(r, m))
  }
}

/** Apply an affine transform to the selection as one undoable step. */
export function transformSelection(doc: DocumentStore, items: SelRef[], m: Affine, label: string) {
  const t = collectTargets(doc, items)
  if (targetsEmpty(t)) return
  doc.transact(label, (tx) => {
    applyTransform(tx, doc, t, m)
    planarize(tx, doc.graph, doc.openings)
  })
}

export function moveSelection(doc: DocumentStore, items: SelRef[], dx: number, dy: number, label = 'Move') {
  if (!dx && !dy) return
  transformSelection(doc, items, translation(dx, dy), label)
}

/** Arrow-key nudge (world mm; y down). */
export function nudgeSelection(doc: DocumentStore, items: SelRef[], dx: number, dy: number) {
  moveSelection(doc, items, dx, dy, 'Nudge')
}

/**
 * Rotate the selection by `deg` degrees, math-style (counter-clockwise on screen, as shown in the UI),
 * about `center` (default: centre of the selection bounds).
 */
export function rotateSelection(doc: DocumentStore, items: SelRef[], deg: number, center?: Vec2) {
  if (!deg) return
  const c = center ?? selectionCenter(doc, items)
  if (!c) return
  transformSelection(doc, items, rotation(-rad(deg), c), 'Rotate')
}

/** Mirror the selection: 'horizontal' flips left↔right, 'vertical' flips top↔bottom, about the bounds centre. */
export function mirrorSelection(doc: DocumentStore, items: SelRef[], axis: 'horizontal' | 'vertical', center?: Vec2) {
  const c = center ?? selectionCenter(doc, items)
  if (!c) return
  transformSelection(doc, items, mirror(axis, c), axis === 'horizontal' ? 'Mirror horizontally' : 'Mirror vertically')
}

/** Copy the selection in place offset by `offset` (default +500 mm, +500 mm). Returns the new selection. */
export function duplicateSelection(doc: DocumentStore, items: SelRef[], offset: Vec2 = { x: 500, y: 500 }): SelRef[] {
  const data = serializeSelection(doc, items)
  if (!data) return []
  return pasteClipboard(doc, data, { offset, label: 'Duplicate' })
}

// ---------------------------------------------------------------------------------------------
// Shapes / bounds of selectable entities (used by box selection, handles and rotation centres)
// ---------------------------------------------------------------------------------------------

export interface Shape {
  pts: Vec2[]
  closed: boolean
}

export function textCorners(t: { x: number; y: number; text: string; size: number; rotation: number }): Vec2[] {
  const { w, top, bottom } = textBoxSize(t)
  return [
    { x: 0, y: top },
    { x: w, y: top },
    { x: w, y: bottom },
    { x: 0, y: bottom },
  ].map((p) => add(rotate(p, rad(t.rotation)), t))
}

/** World-space geometry of one selectable entity (polygons and polylines). */
export function refShapes(doc: DocumentStore, r: SelRef): Shape[] {
  switch (r.kind) {
    case 'walls': {
      const o = doc.outlines.get(r.id)
      if (o && o.polygon.length >= 3) return [{ pts: o.polygon, closed: true }]
      const w = doc.walls[r.id]
      const a = w && doc.nodes[w.a]
      const b = w && doc.nodes[w.b]
      return a && b ? [{ pts: [a, b], closed: false }] : []
    }
    case 'nodes': {
      const n = doc.nodes[r.id]
      return n ? [{ pts: [n], closed: false }] : []
    }
    case 'openings': {
      const o = doc.openings[r.id]
      const f = o && openingFrame(doc.graph, o)
      return f ? [{ pts: f.rect, closed: true }] : []
    }
    case 'blocks': {
      const b = doc.blocks[r.id]
      return b ? [{ pts: blockCorners(b), closed: true }] : []
    }
    case 'texts': {
      const t = doc.texts[r.id]
      return t ? [{ pts: textCorners(t), closed: true }] : []
    }
    case 'dimensions': {
      const d = doc.dimensions[r.id]
      if (!d || d.points.length < 2) return []
      return dimensionGeometry(d).segments.map((s) => ({ pts: [s.a, s.b], closed: false }))
    }
    case 'autoDim': {
      const d = doc.autoAnnotations.dims.find((x) => x.id === r.id)
      return d ? dimensionGeometry(d).segments.map((s) => ({ pts: [s.a, s.b], closed: false })) : []
    }
    case 'rooms': {
      const room = doc.rooms[r.id]
      return room ? [{ pts: room.points, closed: true }] : []
    }
    case 'autoRoom': {
      const room = doc.detectedRooms.find((d) => d.key === r.id)
      return room ? [{ pts: room.innerPolygon, closed: true }] : []
    }
  }
}

export function selectionBounds(doc: DocumentStore, items: SelRef[]): Bounds | null {
  const b = emptyBounds()
  for (const r of items) for (const s of refShapes(doc, r)) for (const p of s.pts) extendBounds(b, p)
  return boundsValid(b) ? b : null
}

/**
 * Pivot for rotate / mirror: centre of the bounds of the selection's defining points (wall centre-line
 * nodes rather than mitered outlines), so rotating a plan drawn on round coordinates stays on them.
 */
export function selectionCenter(doc: DocumentStore, items: SelRef[]): Vec2 | null {
  const b = emptyBounds()
  for (const r of items) {
    if (r.kind === 'walls') {
      const w = doc.walls[r.id]
      for (const n of w ? [doc.nodes[w.a], doc.nodes[w.b]] : []) if (n) extendBounds(b, n)
    } else if (r.kind === 'autoRoom') {
      const room = doc.detectedRooms.find((d) => d.key === r.id)
      if (room) for (const p of room.centerPolygon) extendBounds(b, p)
    } else if (r.kind === 'dimensions') {
      const d = doc.dimensions[r.id]
      if (d) for (const p of d.points) extendBounds(b, p)
    } else for (const s of refShapes(doc, r)) for (const p of s.pts) extendBounds(b, p)
  }
  return boundsValid(b) ? boundsCenter(b) : null
}

function layerEditable(doc: DocumentStore, layer: LayerId) {
  const l = doc.layers[layer]
  return l.visible && !l.locked
}

/** Every entity editable on the open sheet and on visible, unlocked layers (auto rooms excluded: their walls are included). */
export function selectAllRefs(doc: DocumentStore): SelRef[] {
  const out: SelRef[] = []
  const kinds: SelectableKind[] = ['walls', 'rooms', 'openings', 'texts', 'dimensions']
  for (const k of kinds) {
    if (!layerEditable(doc, LAYER_OF[k])) continue
    for (const id in doc[k as 'walls']) out.push({ kind: k, id })
  }
  for (const id in doc.blocks) if (layerEditable(doc, blockLayer(doc.blocks[id]))) out.push({ kind: 'blocks', id })
  // only what the open sheet edits (spec: Ctrl+A selects all on this sheet)
  return out.filter((r) => canEditOn(doc, doc.view, r))
}

// ---------------------------------------------------------------------------------------------
// Node editing helpers (used by the select tool's endpoint handles)
// ---------------------------------------------------------------------------------------------

export interface DropTarget {
  point: Vec2
  kind: string
  nodeId?: Id
  wallId?: Id
}

/**
 * After a node was moved onto `target`: merge it into the node it landed on, or split the wall it
 * landed on and connect. Returns the id of the surviving node.
 */
export function dropNode(tx: Tx, doc: DocumentStore, nodeId: Id, target: DropTarget | null): Id {
  const g = doc.graph
  const me = g.nodes[nodeId]
  if (!me) return nodeId
  let into: Id | null = null
  if (target?.kind === 'endpoint' && target.nodeId && target.nodeId !== nodeId && g.nodes[target.nodeId]) {
    into = target.nodeId
  } else {
    // exact coincidence (e.g. snapping disabled)
    for (const k in g.nodes) {
      if (k === nodeId) continue
      const n = g.nodes[k]
      if (Math.abs(n.x - me.x) < 0.5 && Math.abs(n.y - me.y) < 0.5) {
        into = k
        break
      }
    }
  }
  if (!into && target?.wallId && target.kind !== 'endpoint' && target.kind !== 'grid') {
    const w = g.walls[target.wallId]
    if (w && w.a !== nodeId && w.b !== nodeId) into = splitWall(tx, g, w.id, me, doc.openings)
  }
  if (!into || into === nodeId) return nodeId
  mergeNodes(tx, g, nodeId, into, doc.openings)
  return into
}

/**
 * Name a room (drawn or detected). An empty name gives a detected room its automatic "Room N" back;
 * a drawn room falls back to "Room".
 */
export function renameRoom(doc: DocumentStore, ref: SelRef, name: string) {
  const n = name.trim()
  if (ref.kind === 'rooms') {
    const r = doc.rooms[ref.id]
    if (r && r.name !== (n || 'Room')) doc.transact('Rename room', (tx) => tx.patch('rooms', ref.id, { name: n || 'Room' }))
  } else if (ref.kind === 'autoRoom') {
    if (!doc.detectedRooms.some((r) => r.key === ref.id)) return
    const cur = doc.roomMeta[ref.id] ?? { name: '' }
    if ((cur.name ?? '') !== n) doc.transact('Rename room', (tx) => tx.set('roomMeta', ref.id, { ...cur, name: n }))
  }
}

/** Close a gap between an open wall end and another wall (spec RM-2): move the end there and join. */
export function closeGap(doc: DocumentStore, gap: NonNullable<import('./problems').Problem['gap']>) {
  if (!doc.nodes[gap.nodeId]) return
  doc.transact('Close gap', (tx) => {
    tx.patch('nodes', gap.nodeId, { x: gap.to.x, y: gap.to.y })
    if (gap.toNodeId) dropNode(tx, doc, gap.nodeId, { point: gap.to, kind: 'endpoint', nodeId: gap.toNodeId })
    else if (gap.toWallId) dropNode(tx, doc, gap.nodeId, { point: gap.to, kind: 'onwall', wallId: gap.toWallId })
  })
}

/** Split a straight wall in two at `s` mm from its start (spec 7.1). Returns the new node id. */
export function splitWallAt(doc: DocumentStore, wallId: Id, s: number): Id | null {
  const w = doc.walls[wallId]
  if (!w) return null
  const a = doc.nodes[w.a]
  const b = doc.nodes[w.b]
  const L = Math.hypot(b.x - a.x, b.y - a.y)
  if (s <= 1 || s >= L - 1) return null
  let n: Id | null = null
  doc.transact('Split wall', (tx) => {
    n = splitWall(tx, doc.graph, wallId, { x: a.x + ((b.x - a.x) * s) / L, y: a.y + ((b.y - a.y) * s) / L }, doc.openings)
  })
  return n
}

/** End nodes of a wall where it can be merged with the next wall (same line and properties). */
export function mergeableEnds(doc: DocumentStore, wallId: Id): Id[] {
  const w = doc.walls[wallId]
  if (!w || w.sagitta) return []
  const out: Id[] = []
  for (const n of [w.a, w.b]) {
    const ws = Object.values(doc.walls).filter((x) => x.a === n || x.b === n)
    if (ws.length !== 2) continue
    const other = ws.find((x) => x.id !== wallId)!
    const same = other.thickness === w.thickness && other.type === w.type && other.status === w.status && other.height === w.height && other.material === w.material && !!other.loadBearing === !!w.loadBearing && !other.sagitta
    if (!same) continue
    const p = doc.nodes[n]
    const p1 = doc.nodes[w.a === n ? w.b : w.a]
    const p2 = doc.nodes[other.a === n ? other.b : other.a]
    const cross = (p1.x - p.x) * (p2.y - p.y) - (p1.y - p.y) * (p2.x - p.x)
    if (Math.abs(cross) / (Math.hypot(p1.x - p.x, p1.y - p.y) * Math.hypot(p2.x - p.x, p2.y - p.y) || 1) < 1e-6) out.push(n)
  }
  return out
}

/** Merge a wall with the walls it was split from at either end (spec 7.1). */
export function mergeWall(doc: DocumentStore, wallId: Id) {
  const ends = mergeableEnds(doc, wallId)
  if (!ends.length) return
  doc.transact('Merge walls', (tx) => {
    for (const n of ends) if (doc.nodes[n]) healNode(tx, doc.graph, n, doc.openings)
  })
}
