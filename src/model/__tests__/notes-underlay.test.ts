import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDocumentStore, type DocumentStore } from '../../stores/document'
import { createEmptyDoc } from '../defaults'
import { calibrateUnderlay, placeUnderlay, underlayCorners, underlayToWorld } from '../underlay'
import { itemLabel, noteOf, notedItems, setNote } from '../notes'
import { parseProjectJson } from '../../persistence/schema'
import type { FloorDocument } from '../types'

function square(): FloorDocument {
  const d = createEmptyDoc()
  const pts = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]]
  pts.forEach(([x, y], i) => (d.nodes['n' + i] = { id: 'n' + i, x: x!, y: y! }))
  for (let i = 0; i < 4; i++) d.walls['w' + i] = { id: 'w' + i, a: 'n' + i, b: 'n' + ((i + 1) % 4), thickness: 200, type: 'exterior' }
  d.blocks.b1 = { id: 'b1', kind: 'bed', name: 'Queen bed', x: 2000, y: 1500, width: 1600, depth: 2000, rotation: 0, mirrored: false }
  return d
}

describe('underlay geometry', () => {
  const u = placeUnderlay('data:,', 1000, 500, { x: 0, y: 0 }, 10000)
  it('places the image centred and scaled to the given width', () => {
    expect(u.scale).toBe(10)
    expect(underlayCorners(u)[0]).toEqual({ x: -5000, y: -2500 })
    expect(underlayCorners(u)[2]).toEqual({ x: 5000, y: 2500 })
  })
  it('calibrates about the first point', () => {
    const a = underlayToWorld(u, { x: 100, y: 100 })
    const b = underlayToWorld(u, { x: 400, y: 100 }) // 300 px = 3000 mm now
    const c = calibrateUnderlay(u, a, b, 3600)
    expect(c.scale).toBeCloseTo(12)
    const a2 = underlayToWorld(c, { x: 100, y: 100 })
    const b2 = underlayToWorld(c, { x: 400, y: 100 })
    expect(a2.x).toBeCloseTo(a.x)
    expect(a2.y).toBeCloseTo(a.y)
    expect(b2.x - a2.x).toBeCloseTo(3600)
  })
  it('works on a rotated image and ignores degenerate input', () => {
    const r = { ...u, rotation: 90 }
    const p = underlayToWorld(r, { x: 10, y: 0 })
    expect(p.x).toBeCloseTo(-5000)
    expect(p.y).toBeCloseTo(-2500 + 100)
    expect(calibrateUnderlay(u, { x: 0, y: 0 }, { x: 0, y: 0 }, 100)).toBe(u)
    expect(calibrateUnderlay(u, { x: 0, y: 0 }, { x: 10, y: 0 }, 0)).toBe(u)
  })
})

describe('notes and underlay in the document', () => {
  let doc: DocumentStore
  beforeEach(() => {
    setActivePinia(createPinia())
    doc = useDocumentStore()
    doc.load(square())
  })

  it('sets, lists and clears item notes with undo', () => {
    setNote(doc, { kind: 'walls', id: 'w0' }, 'Load-bearing, check with BTI  ')
    setNote(doc, { kind: 'blocks', id: 'b1' }, 'Client wants it here')
    expect(noteOf(doc, { kind: 'walls', id: 'w0' })).toBe('Load-bearing, check with BTI')
    expect(notedItems(doc).map((n) => [n.ref.kind, n.layer, itemLabel(doc, n.ref)])).toEqual([
      ['walls', 'walls', 'Wall'],
      ['blocks', 'furniture', 'Queen bed'],
    ])
    setNote(doc, { kind: 'walls', id: 'w0' }, '   ')
    expect(doc.walls.w0!.note).toBeUndefined()
    doc.undo()
    expect(doc.walls.w0!.note).toBe('Load-bearing, check with BTI')
  })

  it('stores auto-room notes in room metadata and drops empty metadata again', () => {
    const key = doc.detectedRooms[0]!.key
    setNote(doc, { kind: 'autoRoom', id: key }, 'Warm floor')
    expect(doc.roomMeta[key]).toEqual({ name: '', note: 'Warm floor' })
    setNote(doc, { kind: 'autoRoom', id: key }, '')
    expect(doc.roomMeta[key]).toBeUndefined()
  })

  it('keeps project notes and the underlay through save / load and undo', () => {
    const assetId = doc.addAsset('data:image/png;base64,AAAA')
    const u = placeUnderlay(assetId, 100, 50, { x: 0, y: 0 }, 5000)
    doc.transact('notes', (tx) => tx.setMeta('notes', 'Budget 1.2M'))
    doc.transact('underlay', (tx) => tx.setMeta('underlay', u))
    const again = parseProjectJson(JSON.parse(JSON.stringify(doc.projectSnapshot())))
    expect(again.notes).toBe('Budget 1.2M')
    expect(again.variants[0].levels[0].plan.underlay).toEqual(u)
    expect(again.assets[assetId]).toBe('data:image/png;base64,AAAA')
    doc.undo()
    expect(doc.underlay).toBeNull()
    expect(doc.snapshot().underlay).toBeUndefined()
    doc.loadProject(again)
    expect(doc.underlay).toEqual(u)
    expect(doc.notes).toBe('Budget 1.2M')
    doc.load(createEmptyDoc())
    expect(doc.underlay).toBeNull()
    expect(doc.notes).toBe('')
  })
})
