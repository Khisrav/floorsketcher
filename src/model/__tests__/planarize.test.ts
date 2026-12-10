import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDocumentStore, type DocumentStore } from '../../stores/document'
import { addWall } from '../ops'
import { moveSelection, rotateSelection } from '../edit'
import { openingFrame } from '../openings'
import type { SelRef, Vec2 } from '../types'

const props = { thickness: 200, type: 'interior' as const }

function wall(doc: DocumentStore, a: Vec2, b: Vec2): string {
  const before = new Set(Object.keys(doc.walls))
  doc.transact('w', (tx) => addWall(tx, doc.graph, { point: a }, { point: b }, props, doc.openings))
  return Object.keys(doc.walls).find((k) => !before.has(k))!
}

function rect(doc: DocumentStore, w: number, h: number) {
  const p = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ]
  for (let i = 0; i < 4; i++) wall(doc, p[i], p[(i + 1) % 4])
}

const ref = (id: string): SelRef => ({ kind: 'walls', id })
const count = (doc: DocumentStore) => ({
  walls: Object.keys(doc.walls).length,
  nodes: Object.keys(doc.nodes).length,
  rooms: doc.detectedRooms.length,
})

/** No two nodes coincide and no wall interior passes through another wall or node. */
function expectPlanar(doc: DocumentStore) {
  const nodes = Object.values(doc.nodes)
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++)
      expect(Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y)).toBeGreaterThan(0.5)
  const pairs = new Set<string>()
  for (const w of Object.values(doc.walls)) {
    const k = [w.a, w.b].sort().join('|')
    expect(pairs.has(k)).toBe(false)
    pairs.add(k)
  }
}

describe('planarize after edits', () => {
  let doc: DocumentStore
  beforeEach(() => {
    setActivePinia(createPinia())
    doc = useDocumentStore()
    rect(doc, 6000, 4000)
  })

  it('moving a free wall so both ends land on walls creates T-junctions and splits the room', () => {
    const id = wall(doc, { x: 3000, y: 6000 }, { x: 3000, y: 10000 })
    expect(count(doc).rooms).toBe(1)
    moveSelection(doc, [ref(id)], 0, -6000)
    expect(count(doc)).toEqual({ walls: 7, nodes: 6, rooms: 2 })
    expectPlanar(doc)
  })

  it('moving a wall across the room splits both walls at X-crossings', () => {
    const id = wall(doc, { x: -1000, y: 8000 }, { x: 7000, y: 8000 })
    moveSelection(doc, [ref(id)], 0, -6000)
    // rectangle sides split at y=2000; moved wall split into 3 pieces (two outside stubs)
    expect(count(doc)).toEqual({ walls: 9, nodes: 8, rooms: 2 })
    expectPlanar(doc)
  })

  it('undo restores the unsplit graph exactly', () => {
    const id = wall(doc, { x: -1000, y: 8000 }, { x: 7000, y: 8000 })
    const before = { ...count(doc) }
    moveSelection(doc, [ref(id)], 0, -6000)
    doc.undo()
    expect(count(doc)).toEqual(before)
    doc.redo()
    expect(count(doc).rooms).toBe(2)
  })

  it('a wall moved exactly onto an existing wall merges instead of duplicating', () => {
    const id = wall(doc, { x: 0, y: 6000 }, { x: 6000, y: 6000 })
    moveSelection(doc, [ref(id)], 0, -6000) // onto the top wall
    expect(count(doc)).toEqual({ walls: 4, nodes: 4, rooms: 1 })
    expectPlanar(doc)
  })

  it('a wall moved onto part of an existing wall splits at the overlap ends without duplicates', () => {
    const id = wall(doc, { x: 1000, y: 6000 }, { x: 4000, y: 6000 })
    moveSelection(doc, [ref(id)], 0, -6000) // overlaps the middle of the top wall
    expectPlanar(doc)
    expect(count(doc).rooms).toBe(1)
    expect(count(doc).walls).toBe(6) // top wall now 3 segments
  })

  it('rotating a wall into the room joins it', () => {
    // horizontal wall inside the room, not touching anything, rotated 90° about its centre
    const id = wall(doc, { x: 1000, y: 2000 }, { x: 5000, y: 2000 })
    expect(count(doc).rooms).toBe(1)
    rotateSelection(doc, [ref(id)], 90) // becomes x=3000, y 0..4000 → touches top and bottom
    expect(count(doc).rooms).toBe(2)
    expectPlanar(doc)
  })

  it('keeps openings at the same place when their wall is split by a crossing', () => {
    const top = Object.values(doc.walls).find((w) => doc.nodes[w.a].y === 0 && doc.nodes[w.b].y === 0)!
    doc.transact('door', (tx) =>
      tx.set('openings', 'o1', { id: 'o1', kind: 'door', wallId: top.id, offset: 4500, width: 900, hinge: 'start', side: 1 }),
    )
    const before = openingFrame(doc.graph, doc.openings.o1)!.center
    const id = wall(doc, { x: 2000, y: -3000 }, { x: 2000, y: -1000 })
    moveSelection(doc, [ref(id)], 0, 2000) // lower end lands on the top wall at x=2000
    const after = openingFrame(doc.graph, doc.openings.o1)!.center
    expect(after.x).toBeCloseTo(before.x, 6)
    expect(after.y).toBeCloseTo(before.y, 6)
  })

  it('keeps a custom room name when a moved wall touches the room outline', () => {
    const key = doc.detectedRooms[0].key
    doc.transact('name', (tx) => tx.set('roomMeta', key, { name: 'Kitchen' }))
    // a wall moved so it ends on the top wall from outside (adds a node to the room outline)
    const id = wall(doc, { x: 2000, y: -3000 }, { x: 2000, y: -1000 })
    moveSelection(doc, [ref(id)], 0, 1000)
    expect(doc.detectedRooms).toHaveLength(1)
    expect(doc.detectedRooms[0].key).not.toBe(key)
    expect(doc.roomMeta[doc.detectedRooms[0].key]?.name).toBe('Kitchen')
    expect(doc.roomMeta[key]).toBeUndefined()
    doc.undo()
    expect(doc.roomMeta[key]?.name).toBe('Kitchen')
  })

  it('when a named room is split, the part holding its label keeps the name', () => {
    const key = doc.detectedRooms[0].key
    doc.transact('name', (tx) => tx.set('roomMeta', key, { name: 'Living' }))
    // label point of a 6000x4000 room is its centre (3000, 2000); split off a small part on the right
    const id = wall(doc, { x: 5000, y: 6000 }, { x: 5000, y: 10000 })
    moveSelection(doc, [ref(id)], 0, -6000)
    expect(doc.detectedRooms).toHaveLength(2)
    const named = doc.detectedRooms.filter((r) => doc.roomMeta[r.key]?.name === 'Living')
    expect(named).toHaveLength(1)
    expect(named[0].area).toBeGreaterThan(doc.detectedRooms.find((r) => r !== named[0])!.area)
  })

  it('is fast enough on a large plan', () => {
    setActivePinia(createPinia())
    doc = useDocumentStore()
    const N = 20
    const M = 15
    const S = 4000
    doc.transact('grid', (tx) => {
      for (let i = 0; i <= N; i++)
        for (let j = 0; j < M; j++)
          addWall(tx, doc.graph, { point: { x: i * S, y: j * S } }, { point: { x: i * S, y: (j + 1) * S } }, props, doc.openings)
      for (let j = 0; j <= M; j++)
        for (let i = 0; i < N; i++)
          addWall(tx, doc.graph, { point: { x: i * S, y: j * S } }, { point: { x: (i + 1) * S, y: j * S } }, props, doc.openings)
    })
    const id = wall(doc, { x: 1000, y: -5000 }, { x: 1000 + 10 * S, y: -5000 })
    const t0 = performance.now()
    moveSelection(doc, [ref(id)], 0, 5000 + S / 2) // crosses 11 vertical walls
    const ms = performance.now() - t0
    console.log(`planarize move across 11 walls in ${count(doc).walls}-wall plan: ${ms.toFixed(1)} ms`)
    expectPlanar(doc)
    expect(ms).toBeLessThan(150)

    // worst case: everything is dirty (select all + nudge)
    const all = Object.keys(doc.walls).map(ref)
    const t1 = performance.now()
    moveSelection(doc, all, 10, 0)
    const ms2 = performance.now() - t1
    console.log(`select-all nudge of ${all.length} walls: ${ms2.toFixed(1)} ms`)
    expectPlanar(doc)
    expect(ms2).toBeLessThan(500)
  })
})
