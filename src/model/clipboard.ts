// In-app clipboard: copy / cut / paste of selections. Copied walls bring their nodes (new ids on
// paste, internal connectivity kept) and the openings on them; openings are only copied with
// their wall. Auto-room names travel with the walls that bound the room.
import type { DocumentStore } from '../stores/document'
import type { Block, Dimension, Id, Opening, Room, RoomMeta, SelRef, TextNote, Vec2, Wall, WallNode } from './types'
import { newId } from './ids'
import { faceKey } from '../geometry/rooms'
import { type Bounds, boundsCenter, boundsValid, emptyBounds, extendBounds, transformBlock, transformDimension, transformRoom, transformText, translation } from './transform'
import { deleteSelection, textCorners } from './edit'
import { blockCorners } from './blocks'
import { planarize } from './ops'

export interface ClipboardData {
  nodes: WallNode[]
  walls: Wall[]
  openings: Opening[]
  blocks: Block[]
  texts: TextNote[]
  dimensions: Dimension[]
  rooms: Room[]
  roomMeta: { nodeIds: Id[]; meta: RoomMeta }[]
  bounds: Bounds
}

let clip: ClipboardData | null = null
let pasteCount = 0

export function hasClipboard(): boolean {
  return !!clip
}

/** Snapshot the selection into a self-contained, id-independent structure (null if nothing copyable). */
export function serializeSelection(doc: DocumentStore, items: SelRef[]): ClipboardData | null {
  const wallIds = new Set<Id>()
  const blocks: Block[] = []
  const texts: TextNote[] = []
  const dimensions: Dimension[] = []
  const rooms: Room[] = []
  const roomMeta: ClipboardData['roomMeta'] = []
  const autoKeys = new Set<string>()
  for (const r of items) {
    switch (r.kind) {
      case 'walls':
        if (doc.walls[r.id]) wallIds.add(r.id)
        break
      case 'autoRoom':
        autoKeys.add(r.id)
        break
      case 'blocks':
        if (doc.blocks[r.id]) blocks.push(doc.blocks[r.id])
        break
      case 'texts':
        if (doc.texts[r.id]) texts.push(doc.texts[r.id])
        break
      case 'dimensions':
        if (doc.dimensions[r.id]) dimensions.push(doc.dimensions[r.id])
        break
      case 'rooms':
        if (doc.rooms[r.id]) rooms.push(doc.rooms[r.id])
        break
      // openings travel with their wall; bare nodes are not copyable
    }
  }
  if (autoKeys.size) {
    for (const d of doc.detectedRooms) {
      if (!autoKeys.has(d.key)) continue
      for (const w of d.wallIds) if (doc.walls[w]) wallIds.add(w)
    }
  }
  // Auto-room names whose whole boundary is copied.
  if (wallIds.size) {
    for (const d of doc.detectedRooms) {
      const meta = doc.roomMeta[d.key]
      if (meta && d.wallIds.every((w) => wallIds.has(w))) roomMeta.push({ nodeIds: d.nodeIds.slice(), meta })
    }
  }
  const walls: Wall[] = []
  const nodeIds = new Set<Id>()
  for (const id of wallIds) {
    const w = doc.walls[id]
    if (!doc.nodes[w.a] || !doc.nodes[w.b]) continue
    walls.push(w)
    nodeIds.add(w.a)
    nodeIds.add(w.b)
  }
  const nodes = [...nodeIds].map((id) => doc.nodes[id])
  const openings: Opening[] = []
  if (walls.length) for (const k in doc.openings) if (wallIds.has(doc.openings[k].wallId)) openings.push(doc.openings[k])

  if (!walls.length && !blocks.length && !texts.length && !dimensions.length && !rooms.length) return null

  const b = emptyBounds()
  for (const n of nodes) extendBounds(b, n)
  for (const x of blocks) for (const p of blockCorners(x)) extendBounds(b, p)
  for (const x of texts) for (const p of textCorners(x)) extendBounds(b, p)
  for (const x of dimensions) for (const p of x.points) extendBounds(b, p)
  for (const x of rooms) for (const p of x.points) extendBounds(b, p)
  if (!boundsValid(b)) return null
  // Entities are frozen immutable objects, so sharing references is safe.
  return { nodes, walls, openings, blocks, texts, dimensions, rooms, roomMeta, bounds: b }
}

/** Copy the selection to the in-app clipboard. Returns false if nothing copyable was selected. */
export function copySelection(doc: DocumentStore, items: SelRef[]): boolean {
  const data = serializeSelection(doc, items)
  if (!data) return false
  clip = data
  pasteCount = 0
  return true
}

/** Cut = copy + delete. */
export function cutSelection(doc: DocumentStore, items: SelRef[]): boolean {
  if (!copySelection(doc, items)) return false
  deleteSelection(doc, items)
  return true
}

/**
 * Paste the in-app clipboard. With `at`, the content is centred on that world point; otherwise each
 * successive paste is offset by a further +500 mm. Returns the pasted entities (for selection).
 */
export function paste(doc: DocumentStore, at?: Vec2 | null): SelRef[] {
  if (!clip) return []
  if (at) return pasteClipboard(doc, clip, { at, label: 'Paste' })
  pasteCount++
  return pasteClipboard(doc, clip, { offset: { x: 500 * pasteCount, y: 500 * pasteCount }, label: 'Paste' })
}

/** Paste the in-app clipboard exactly where it was copied (spec: Ctrl+Shift+V). */
export function pasteInPlace(doc: DocumentStore): SelRef[] {
  if (!clip) return []
  return pasteClipboard(doc, clip, { offset: { x: 0, y: 0 }, label: 'Paste in place' })
}

/** Insert clipboard data as new entities (fresh ids) in one transaction. */
export function pasteClipboard(
  doc: DocumentStore,
  data: ClipboardData,
  opts: { offset?: Vec2; at?: Vec2; label?: string },
): SelRef[] {
  let off = opts.offset ?? { x: 0, y: 0 }
  if (opts.at) {
    const c = boundsCenter(data.bounds)
    off = { x: Math.round(opts.at.x - c.x), y: Math.round(opts.at.y - c.y) }
  }
  const m = translation(off.x, off.y)
  const out: SelRef[] = []
  doc.transact(opts.label ?? 'Paste', (tx) => {
    const nodeMap = new Map<Id, Id>()
    for (const n of data.nodes) {
      const id = newId('n')
      nodeMap.set(n.id, id)
      tx.set('nodes', id, { id, x: n.x + off.x, y: n.y + off.y })
    }
    const wallMap = new Map<Id, Id>()
    for (const w of data.walls) {
      const id = newId('w')
      wallMap.set(w.id, id)
      tx.set('walls', id, { ...w, id, a: nodeMap.get(w.a)!, b: nodeMap.get(w.b)! })
      out.push({ kind: 'walls', id })
    }
    for (const o of data.openings) {
      const wallId = wallMap.get(o.wallId)
      if (!wallId) continue
      const id = newId('o')
      tx.set('openings', id, { ...o, id, wallId })
    }
    // Paste-at-cursor is a deliberate placement: join it to the walls it touches. Offset pastes and
    // duplicates are staging copies that usually overlap the original, so they join on their first move.
    if (opts.at) planarize(tx, doc.graph, doc.openings)
    for (const rm of data.roomMeta) {
      const ids = rm.nodeIds.map((n) => nodeMap.get(n))
      if (ids.some((x) => !x)) continue
      tx.set('roomMeta', faceKey(ids as Id[]), { ...rm.meta })
    }
    for (const b of data.blocks) {
      const id = newId('b')
      tx.set('blocks', id, { ...transformBlock(b, m), id })
      out.push({ kind: 'blocks', id })
    }
    for (const t of data.texts) {
      const id = newId('t')
      tx.set('texts', id, { ...transformText(t, m), id })
      out.push({ kind: 'texts', id })
    }
    for (const d of data.dimensions) {
      const id = newId('d')
      tx.set('dimensions', id, { ...transformDimension(d, m), id })
      out.push({ kind: 'dimensions', id })
    }
    for (const r of data.rooms) {
      const id = newId('r')
      tx.set('rooms', id, { ...transformRoom(r, m), id })
      out.push({ kind: 'rooms', id })
    }
  })
  return out
}
