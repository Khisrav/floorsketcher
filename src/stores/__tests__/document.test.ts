import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDocumentStore } from '../document'
import { useHistoryStore } from '../history'
import { addWall, deleteWall } from '../../model/ops'

const props = { thickness: 300, type: 'exterior' as const }

function drawRect(doc: ReturnType<typeof useDocumentStore>, w: number, h: number) {
  const pts = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
    { x: 0, y: 0 },
  ]
  for (let i = 0; i < 4; i++) {
    doc.transact('Draw wall', (tx) => addWall(tx, doc.graph, { point: pts[i] }, { point: pts[i + 1] }, props, doc.openings))
  }
}

describe('document store', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('records each transaction as one undo step and restores exactly', () => {
    const doc = useDocumentStore()
    const hist = useHistoryStore()
    drawRect(doc, 5000, 4000)
    expect(Object.keys(doc.walls)).toHaveLength(4)
    expect(Object.keys(doc.nodes)).toHaveLength(4) // closing segment reuses the first node
    expect(hist.undoStack).toHaveLength(4)
    expect(doc.detectedRooms).toHaveLength(1)
    expect(doc.detectedRooms[0].area / 1e6).toBeCloseTo(17.39, 2)

    doc.undo()
    expect(Object.keys(doc.walls)).toHaveLength(3)
    expect(doc.detectedRooms).toHaveLength(0)
    doc.redo()
    expect(doc.detectedRooms).toHaveLength(1)
  })

  it('splits a wall at a T-junction so two rooms are detected', () => {
    const doc = useDocumentStore()
    drawRect(doc, 6000, 4000)
    doc.transact('Draw wall', (tx) =>
      addWall(tx, doc.graph, { point: { x: 3000, y: 0 } }, { point: { x: 3000, y: 4000 } }, props, doc.openings),
    )
    expect(Object.keys(doc.walls)).toHaveLength(7)
    expect(doc.detectedRooms).toHaveLength(2)
    // undo removes the partition and heals nothing else
    doc.undo()
    expect(Object.keys(doc.walls)).toHaveLength(4)
  })

  it('splits both walls at an X-crossing', () => {
    const doc = useDocumentStore()
    doc.transact('a', (tx) => addWall(tx, doc.graph, { point: { x: 0, y: 0 } }, { point: { x: 4000, y: 0 } }, props, doc.openings))
    doc.transact('b', (tx) =>
      addWall(tx, doc.graph, { point: { x: 2000, y: -2000 } }, { point: { x: 2000, y: 2000 } }, props, doc.openings),
    )
    expect(Object.keys(doc.walls)).toHaveLength(4)
    const centre = Object.values(doc.nodes).find((n) => n.x === 2000 && Math.abs(n.y) < 1e-6)
    expect(centre).toBeTruthy()
  })

  it('drag-style transactions roll back and cancel cleanly', () => {
    const doc = useDocumentStore()
    drawRect(doc, 5000, 4000)
    const n = Object.values(doc.nodes)[0]
    const tx = doc.begin('Move')
    tx.patch('nodes', n.id, { x: n.x + 100 })
    tx.rollback()
    tx.patch('nodes', n.id, { x: n.x + 200 })
    tx.cancel()
    expect(doc.nodes[n.id].x).toBe(n.x)
    const hist = useHistoryStore()
    expect(hist.undoStack).toHaveLength(4)
  })

  it('deleting a wall heals the split and drops orphan nodes', () => {
    const doc = useDocumentStore()
    drawRect(doc, 6000, 4000)
    doc.transact('t', (tx) =>
      addWall(tx, doc.graph, { point: { x: 3000, y: 0 } }, { point: { x: 3000, y: 4000 } }, props, doc.openings),
    )
    const stem = Object.values(doc.walls).find((w) => doc.nodes[w.a].x === 3000 && doc.nodes[w.b].x === 3000)!
    doc.transact('Delete', (tx) => deleteWall(tx, doc.graph, stem.id, doc.openings))
    expect(Object.keys(doc.walls)).toHaveLength(4)
    expect(Object.keys(doc.nodes)).toHaveLength(4)
    expect(doc.detectedRooms).toHaveLength(1)
  })

  it('snapshot/load round-trips', () => {
    const doc = useDocumentStore()
    drawRect(doc, 5000, 4000)
    const snap = JSON.parse(JSON.stringify(doc.snapshot()))
    doc.load(snap, 'x')
    expect(Object.keys(doc.walls)).toHaveLength(4)
    expect(useHistoryStore().undoStack).toHaveLength(0)
    expect(doc.detectedRooms).toHaveLength(1)
  })
})
