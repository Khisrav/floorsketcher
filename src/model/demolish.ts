// Demolition (spec 7.3): marks on existing walls, sections of walls, doors and windows, and risers,
// radiators and panels. A mark is a flag, never a deletion: the base plan keeps every object.
import type { DocumentStore } from '../stores/document'
import type { Id } from './types'
import { healNode, splitWall, wallLength } from './ops'
import { dist } from '../geometry/vec'
import { UTILITY_KINDS } from './sheets'

/** Pieces shorter than this are not split off: the whole end of the wall is taken (mm). */
const MIN_PIECE = 5

export const canDemolishWall = (doc: DocumentStore, id: Id) => {
  const w = doc.walls[id]
  return !!w && w.status !== 'new' && w.type !== 'zone'
}

/** Merge a restored wall with neighbours it was split from (same line, same properties). */
function heal(doc: DocumentStore, tx: Parameters<Parameters<DocumentStore['transact']>[1]>[0], nodeIds: Id[]) {
  for (const n of nodeIds) if (doc.nodes[n]) healNode(tx, doc.graph, n, doc.openings)
}

/**
 * Mark a whole existing wall for demolition, or restore it when it is already marked (spec DM-1, DM-5).
 * Returns true when the wall is load-bearing and is now marked (the caller warns, spec DM-6).
 */
export function toggleWallDemolish(doc: DocumentStore, wallId: Id): boolean {
  const w = doc.walls[wallId]
  if (!w || !canDemolishWall(doc, wallId)) return false
  const restore = w.status === 'demolish'
  doc.transact(restore ? 'Restore wall' : 'Demolish wall', (tx) => {
    tx.patch('walls', wallId, { status: restore ? undefined : 'demolish' })
    if (restore) heal(doc, tx, [w.a, w.b])
  })
  return !restore && !!w.loadBearing
}

/**
 * Demolish the part of a straight wall between `s0` and `s1` (mm from its start node `a`), splitting
 * the wall there (spec DM-2). Returns the id of the demolished piece, or null.
 */
export function demolishSection(doc: DocumentStore, wallId: Id, s0: number, s1: number): Id | null {
  const w = doc.walls[wallId]
  if (!w || !canDemolishWall(doc, wallId)) return null
  const L = wallLength(doc.graph, w)
  let lo = Math.max(0, Math.min(s0, s1))
  let hi = Math.min(L, Math.max(s0, s1))
  if (hi - lo < MIN_PIECE) return null
  if (lo < MIN_PIECE) lo = 0
  if (L - hi < MIN_PIECE) hi = L
  if (lo === 0 && hi === L) {
    if (w.status !== 'demolish') toggleWallDemolish(doc, wallId)
    return wallId
  }
  if (w.sagitta) return null // curved walls are demolished whole
  const a = doc.nodes[w.a]
  const b = doc.nodes[w.b]
  const at = (s: number) => ({ x: a.x + ((b.x - a.x) * s) / L, y: a.y + ((b.y - a.y) * s) / L })
  let piece: Id | null = null
  doc.transact('Demolish part of wall', (tx) => {
    const g = doc.graph
    // split at the far end first: the original wall keeps the part from `a`
    const n1 = hi < L ? splitWall(tx, g, wallId, at(hi), doc.openings) : w.b
    const n0 = lo > 0 ? splitWall(tx, g, wallId, at(lo), doc.openings) : w.a
    for (const id in g.walls) {
      const x = g.walls[id]
      if ((x.a === n0 && x.b === n1) || (x.a === n1 && x.b === n0)) {
        piece = id
        tx.patch('walls', id, { status: 'demolish' })
        break
      }
    }
  })
  return piece
}

/** Mark a door or window for removal (the hole stays), or restore it (spec DM-3). */
export function toggleOpeningDemolish(doc: DocumentStore, id: Id) {
  const o = doc.openings[id]
  if (!o || o.status === 'new' || o.kind === 'niche') return
  doc.transact(o.demolish ? 'Keep opening' : 'Demolish opening', (tx) => tx.patch('openings', id, { demolish: o.demolish ? undefined : true }))
}

/** Mark a riser, duct, radiator or panel for removal, or restore it (spec 6.5, DM-3). */
export function toggleBlockDemolish(doc: DocumentStore, id: Id) {
  const b = doc.blocks[id]
  if (!b || !UTILITY_KINDS.has(b.kind)) return
  doc.transact(b.demolish ? 'Keep item' : 'Demolish item', (tx) => tx.patch('blocks', id, { demolish: b.demolish ? undefined : true }))
}

/** How much is marked for demolition. */
export function demolitionCount(doc: Pick<DocumentStore, 'walls' | 'openings' | 'blocks'>): number {
  let n = 0
  for (const id in doc.walls) if (doc.walls[id].status === 'demolish') n++
  for (const id in doc.openings) if (doc.openings[id].demolish) n++
  for (const id in doc.blocks) if (doc.blocks[id].demolish) n++
  return n
}

/** Undo every demolition mark at once (spec DM-5); split walls join back up. */
export function restoreAll(doc: DocumentStore) {
  if (!demolitionCount(doc)) return
  doc.transact('Restore all demolition', (tx) => {
    const ends: Id[] = []
    for (const id in doc.walls) {
      const w = doc.walls[id]
      if (w.status !== 'demolish') continue
      tx.patch('walls', id, { status: undefined })
      ends.push(w.a, w.b)
    }
    for (const id in doc.openings) if (doc.openings[id].demolish) tx.patch('openings', id, { demolish: undefined })
    for (const id in doc.blocks) if (doc.blocks[id].demolish) tx.patch('blocks', id, { demolish: undefined })
    heal(doc, tx, [...new Set(ends)])
  })
}

/** Distance along a straight wall from its start node to the point nearest `p` (mm). */
export function alongWall(doc: DocumentStore, wallId: Id, p: { x: number; y: number }): number {
  const w = doc.walls[wallId]
  const a = doc.nodes[w.a]
  const b = doc.nodes[w.b]
  const L = dist(a, b) || 1
  const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (L * L)
  return Math.max(0, Math.min(1, t)) * L
}
