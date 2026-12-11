// Notes attached to plan items (walls, rooms, openings, furniture, dimensions). Auto-detected
// rooms keep theirs in RoomMeta, like their name.
import type { DocumentStore } from '../stores/document'
import type { LayerId, SelRef } from './types'
import { LAYER_OF } from './types'
import { autoRoomName } from './rooms'
import { blockName } from './catalog'
import { blockLayer } from './defaults'

/** Kinds of selection that can carry a note. */
export const NOTABLE_KINDS = ['walls', 'rooms', 'autoRoom', 'openings', 'blocks', 'dimensions'] as const
export const canHaveNote = (r: SelRef) => (NOTABLE_KINDS as readonly string[]).includes(r.kind)

export function noteOf(doc: DocumentStore, r: SelRef): string {
  switch (r.kind) {
    case 'walls': return doc.walls[r.id]?.note ?? ''
    case 'rooms': return doc.rooms[r.id]?.note ?? ''
    case 'autoRoom': return doc.roomMeta[r.id]?.note ?? ''
    case 'openings': return doc.openings[r.id]?.note ?? ''
    case 'blocks': return doc.blocks[r.id]?.note ?? ''
    case 'dimensions': return doc.dimensions[r.id]?.note ?? ''
    default: return ''
  }
}

/** Set (or with blank text, clear) the note of an item, as one undo step. */
export function setNote(doc: DocumentStore, r: SelRef, text: string) {
  const note = text.trim() ? text.replace(/\s+$/, '') : undefined
  if ((note ?? '') === noteOf(doc, r)) return
  doc.transact(note ? 'Edit note' : 'Remove note', (tx) => {
    if (r.kind === 'autoRoom') {
      const cur = doc.roomMeta[r.id] ?? { name: '' }
      const next = { ...cur, note }
      // drop empty metadata again rather than leaving `{ name: '' }` behind
      if (!note && !next.name && next.height === undefined && next.type === undefined && next.floorLevel === undefined) tx.remove('roomMeta', r.id)
      else tx.set('roomMeta', r.id, next)
    } else if (r.kind === 'walls' || r.kind === 'rooms' || r.kind === 'openings' || r.kind === 'blocks' || r.kind === 'dimensions') {
      tx.patch(r.kind, r.id, { note })
    }
  })
}

/** Short description of an item for note lists ("Wall", "Kitchen", "Door", "Queen bed"). */
export function itemLabel(doc: DocumentStore, r: SelRef): string {
  switch (r.kind) {
    case 'walls': return 'Wall'
    case 'rooms': return doc.rooms[r.id]?.name || 'Room'
    case 'autoRoom': return autoRoomName(r.id, doc.detectedRooms.map((d) => d.key), doc.roomMeta)
    case 'openings': {
      const k = doc.openings[r.id]?.kind
      return k === 'window' ? 'Window' : k === 'niche' ? 'Niche' : 'Door'
    }
    case 'blocks': {
      const b = doc.blocks[r.id]
      return b ? blockName(b) : 'Furniture'
    }
    case 'dimensions': return 'Dimension'
    default: return 'Item'
  }
}

export interface NotedItem {
  ref: SelRef
  note: string
  layer: LayerId
}

/** Every item that has a note, in a stable order (walls, rooms, openings, furniture, dimensions). */
export function notedItems(doc: DocumentStore): NotedItem[] {
  const out: NotedItem[] = []
  const push = (ref: SelRef, note: string | undefined, layer: LayerId = LAYER_OF[ref.kind]) => {
    if (note) out.push({ ref, note, layer })
  }
  for (const w of Object.values(doc.walls)) push({ kind: 'walls', id: w.id }, w.note)
  for (const r of Object.values(doc.rooms)) push({ kind: 'rooms', id: r.id }, r.note)
  for (const d of doc.detectedRooms) push({ kind: 'autoRoom', id: d.key }, doc.roomMeta[d.key]?.note)
  for (const o of Object.values(doc.openings)) push({ kind: 'openings', id: o.id }, o.note)
  for (const b of Object.values(doc.blocks)) push({ kind: 'blocks', id: b.id }, b.note, blockLayer(b))
  for (const d of Object.values(doc.dimensions)) push({ kind: 'dimensions', id: d.id }, d.note)
  return out
}
