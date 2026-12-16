import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDocumentStore, type DocumentStore } from '../../stores/document'
import { addWall, newWallProps, wallLength } from '../ops'
import { demolishSection, demolitionCount, restoreAll, toggleBlockDemolish, toggleOpeningDemolish, toggleWallDemolish } from '../demolish'
import { mergeWall, splitWallAt } from '../edit'
import { openingCategory, refState, viewKey } from '../sheets'
import { wallGroup } from '../defaults'
import { roomQuantities } from '../quantities'

function walls(doc: DocumentStore, pts: [number, number][], props = newWallProps(doc)) {
  doc.transact('walls', (tx) => {
    for (let i = 0; i < pts.length - 1; i++) addWall(tx, doc.graph, { point: { x: pts[i][0], y: pts[i][1] } }, { point: { x: pts[i + 1][0], y: pts[i + 1][1] } }, props, doc.openings)
  })
}

/** Two rooms side by side: 8000 × 4000 outside, split by a wall at x = 4000. */
function twoRooms(doc: DocumentStore) {
  walls(doc, [[0, 0], [8000, 0], [8000, 4000], [0, 4000], [0, 0]], { ...newWallProps(doc), thickness: 200 })
  walls(doc, [[4000, 0], [4000, 4000]], { ...newWallProps(doc), thickness: 100 })
}
const middleWall = (doc: DocumentStore) => Object.values(doc.walls).find((w) => doc.nodes[w.a].x === 4000 && doc.nodes[w.b].x === 4000)!

/** Rooms and wall outlines of the base plan, comparable across edits. */
function basePlan(doc: DocumentStore) {
  const prev = doc.sheet
  doc.sheet = 'base'
  // room keys follow wall corners (a split wall renames them), so compare areas and names
  const rooms = doc.detectedRooms.map((r) => `${Math.round(r.area)} ${doc.roomMeta[r.key]?.name ?? ''}`).sort()
  const outlines = [...doc.outlines].map(([id, o]) => [id, o.polygon.map((p) => [Math.round(p.x), Math.round(p.y)])]).sort()
  const openings = Object.values(doc.openings).filter((o) => refState(doc, 'base', { kind: 'openings', id: o.id }) !== 'hide').map((o) => o.id).sort()
  doc.sheet = prev
  return { rooms, outlines, openings }
}

describe('Перегородки acceptance (spec 7.4)', () => {
  let doc: DocumentStore
  beforeEach(() => {
    setActivePinia(createPinia())
    doc = useDocumentStore()
    twoRooms(doc)
  })

  it('the base plan stays exactly the same after any work on this sheet', () => {
    const w = middleWall(doc)
    doc.transact('door', (tx) => tx.set('openings', 'd1', { id: 'd1', kind: 'door', wallId: w.id, offset: 2000, width: 800, hinge: 'start', side: 1 }))
    doc.transact('names', (tx) => doc.detectedRooms.forEach((r, i) => tx.set('roomMeta', r.key, { name: `Room ${i + 10}` })))
    const before = basePlan(doc)
    doc.sheet = 'partitions'
    // new partition, zone, demolition of a wall section and of the door, a new opening in an existing wall
    walls(doc, [[1000, 1000], [3000, 1000]], { thickness: 80, type: 'partition', status: 'new', material: 'gypsumBlock' })
    walls(doc, [[6000, 0], [6000, 4000]], { thickness: 1, type: 'zone', status: 'new' })
    toggleOpeningDemolish(doc, 'd1')
    const outer = Object.values(doc.walls).find((x) => doc.nodes[x.a].y === 0 && doc.nodes[x.b].y === 0 && Math.min(doc.nodes[x.a].x, doc.nodes[x.b].x) === 0)!
    demolishSection(doc, outer.id, 1000, 2000)
    doc.transact('new door', (tx) => tx.set('openings', 'd2', { id: 'd2', kind: 'door', wallId: outer.id, offset: 500, width: 700, hinge: 'start', side: 1, status: 'new' }))
    expect(basePlan(doc).rooms).toEqual(before.rooms)
    expect(basePlan(doc).openings).toEqual([...before.openings])
    // the wall drawing covers the same ground: same total outline area
    const area = (p: ReturnType<typeof basePlan>) =>
      p.outlines.reduce((s, [, poly]) => {
        const pts = poly as number[][]
        let a = 0
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]
        return s + Math.abs(a / 2)
      }, 0)
    expect(area(basePlan(doc))).toBeCloseTo(area(before), -2)
  })

  it('demolishing a wall between two rooms gives one merged room here and still two on the base plan', () => {
    const keys = doc.detectedRooms.map((r) => r.key)
    doc.transact('names', (tx) => {
      tx.set('roomMeta', keys[0], { name: 'Kitchen' })
      tx.set('roomMeta', keys[1], { name: 'Living room' })
    })
    doc.sheet = 'partitions'
    toggleWallDemolish(doc, middleWall(doc).id)
    expect(doc.detectedRooms).toHaveLength(1)
    expect(doc.roomMeta[doc.detectedRooms[0].key]?.name).toMatch(/Kitchen|Living room/)
    doc.sheet = 'base'
    expect(doc.detectedRooms).toHaveLength(2)
    expect(doc.detectedRooms.map((r) => doc.roomMeta[r.key]?.name).sort()).toEqual(['Kitchen', 'Living room'])
  })

  it('removing a 900 mm section from the middle of a 4000 mm wall leaves two segments adding up to 3100 mm', () => {
    const w = middleWall(doc)
    const L = wallLength(doc.graph, w)
    expect(L).toBe(4000)
    const piece = demolishSection(doc, w.id, 1550, 2450)!
    expect(wallLength(doc.graph, doc.walls[piece])).toBeCloseTo(900)
    const left = Object.values(doc.walls).filter((x) => doc.nodes[x.a].x === 4000 && doc.nodes[x.b].x === 4000 && x.status !== 'demolish')
    expect(left).toHaveLength(2)
    expect(left.reduce((s, x) => s + wallLength(doc.graph, x), 0)).toBeCloseTo(3100)
  })
})

describe('demolition (spec 7.3)', () => {
  let doc: DocumentStore
  beforeEach(() => {
    setActivePinia(createPinia())
    doc = useDocumentStore()
    twoRooms(doc)
  })

  it('restoring a demolished section joins the wall back up; restore all clears every mark', () => {
    const w = middleWall(doc)
    const piece = demolishSection(doc, w.id, 1000, 2000)!
    expect(Object.values(doc.walls).filter((x) => doc.nodes[x.a].x === 4000 && doc.nodes[x.b].x === 4000)).toHaveLength(3)
    toggleWallDemolish(doc, piece)
    const parts = Object.values(doc.walls).filter((x) => doc.nodes[x.a].x === 4000 && doc.nodes[x.b].x === 4000)
    expect(parts).toHaveLength(1)
    expect(wallLength(doc.graph, parts[0])).toBeCloseTo(4000)
    demolishSection(doc, parts[0].id, 0, 500)
    doc.transact('radiator', (tx) => tx.set('blocks', 'r', { id: 'r', kind: 'radiator', x: 2000, y: 200, width: 800, depth: 120, rotation: 0, mirrored: false }))
    toggleBlockDemolish(doc, 'r')
    expect(demolitionCount(doc)).toBe(2)
    restoreAll(doc)
    expect(demolitionCount(doc)).toBe(0)
    expect(Object.values(doc.walls).filter((x) => doc.nodes[x.a].x === 4000 && doc.nodes[x.b].x === 4000)).toHaveLength(1)
  })

  it('a load-bearing wall is marked with a warning, never blocked', () => {
    const w = middleWall(doc)
    doc.transact('lb', (tx) => tx.patch('walls', w.id, { loadBearing: true }))
    expect(toggleWallDemolish(doc, w.id)).toBe(true)
    expect(doc.walls[w.id].status).toBe('demolish')
  })

  it('a demolished door keeps its hole; new walls and new openings are not demolished but deleted', () => {
    const w = middleWall(doc)
    doc.transact('door', (tx) => tx.set('openings', 'd', { id: 'd', kind: 'door', wallId: w.id, offset: 2000, width: 800, hinge: 'start', side: 1 }))
    toggleOpeningDemolish(doc, 'd')
    expect(doc.openings.d.demolish).toBe(true)
    doc.transact('new', (tx) => tx.patch('openings', 'd', { demolish: undefined, status: 'new' }))
    toggleOpeningDemolish(doc, 'd')
    expect(doc.openings.d.demolish).toBeUndefined()
    expect(openingCategory(doc, doc.openings.d)).toBe('wallsNew')
  })

  it('walls to demolish look like existing walls before the works, red after', () => {
    const w = { type: 'interior' as const, status: 'demolish' as const }
    expect(wallGroup(w, true)).toBe('interior')
    expect(wallGroup(w)).toBe('demolish')
    expect(wallGroup({ type: 'partition', status: 'new', material: 'brick' })).toBe('new-brick')
  })
})

describe('partitions, zones, views (spec 7.1, 7.4)', () => {
  let doc: DocumentStore
  beforeEach(() => {
    setActivePinia(createPinia())
    doc = useDocumentStore()
    twoRooms(doc)
  })

  it('views: Before is read-only, After hides demolition, Changes edits it', () => {
    toggleWallDemolish(doc, middleWall(doc).id)
    const ref = { kind: 'walls' as const, id: middleWall(doc).id }
    expect(refState(doc, viewKey('partitions', 'changes'), ref)).toBe('edit')
    expect(refState(doc, viewKey('partitions', 'before'), ref)).toBe('show')
    expect(refState(doc, viewKey('partitions', 'after'), ref)).toBe('hide')
    doc.sheet = 'partitions'
    doc.planView = 'before'
    expect(doc.detectedRooms).toHaveLength(2)
    doc.planView = 'after'
    expect(doc.detectedRooms).toHaveLength(1)
  })

  it('a zone line divides a room into two areas without becoming wall area or skirting', () => {
    doc.sheet = 'partitions'
    const area = doc.detectedRooms.reduce((s, r) => s + r.area, 0)
    walls(doc, [[6000, 0], [6000, 4000]], { thickness: 1, type: 'zone', status: 'new' })
    expect(doc.detectedRooms).toHaveLength(3)
    expect(doc.detectedRooms.reduce((s, r) => s + r.area, 0)).toBeCloseTo(area - 3800, -1)
    const right = doc.detectedRooms.find((r) => r.innerPolygon.every((p) => p.x > 5999))!
    const q = roomQuantities(right.innerPolygon, 2700, doc.graph, doc.openings, doc.blocks)
    // the zone side (3800 mm) is neither wall nor skirting: only the three walls count
    expect(q.perimeter).toBeCloseTo(1900 * 2 + 3800 - 0.5 * 2, -1)
    doc.sheet = 'base'
    expect(doc.detectedRooms).toHaveLength(2)
  })

  it('walls split into segments and merge back', () => {
    const w = middleWall(doc)
    splitWallAt(doc, w.id, 1500)
    const parts = () => Object.values(doc.walls).filter((x) => doc.nodes[x.a].x === 4000 && doc.nodes[x.b].x === 4000)
    expect(parts()).toHaveLength(2)
    mergeWall(doc, parts()[0].id)
    expect(parts()).toHaveLength(1)
  })

  it('walls of different materials are not merged', () => {
    const w = middleWall(doc)
    splitWallAt(doc, w.id, 1500)
    const [p1] = Object.values(doc.walls).filter((x) => doc.nodes[x.a].x === 4000 && doc.nodes[x.b].x === 4000)
    doc.transact('mat', (tx) => tx.patch('walls', p1.id, { material: 'brick' }))
    mergeWall(doc, p1.id)
    expect(Object.values(doc.walls).filter((x) => doc.nodes[x.a].x === 4000 && doc.nodes[x.b].x === 4000)).toHaveLength(2)
  })
})
