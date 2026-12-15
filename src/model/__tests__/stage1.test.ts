import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDocumentStore, type DocumentStore } from '../../stores/document'
import { addWall, newWallProps } from '../ops'
import { offsetPolygon, polygonArea } from '../../geometry/polygon'
import { roomCentreLine } from '../../tools/room-walls'
import { findGaps, findOverlaps, findOpeningProblems } from '../problems'
import { closeGap, selectAllRefs } from '../edit'
import { canEditOn, refState, stepSheet, homeSheetOf } from '../sheets'
import { stairsCalc, blockSymbol, blockOutline } from '../blocks'
import { CATALOG } from '../catalog'
import { roomQuantities, planTotals } from '../quantities'
import { openingArea } from '../defaults'
import { dimensionGeometry } from '../dimensions'

function rect(doc: DocumentStore, pts: { x: number; y: number }[], thickness = 200) {
  const props = { ...newWallProps(doc), thickness }
  doc.transact('walls', (tx) => {
    for (let i = 0; i < pts.length; i++) addWall(tx, doc.graph, { point: pts[i] }, { point: pts[(i + 1) % pts.length] }, props, doc.openings)
  })
}

describe('room tools: inside and outside sizes (spec 6.6 acceptance)', () => {
  beforeEach(() => setActivePinia(createPinia()))
  const face = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }]

  it('a 4000 × 3000 room drawn by its outside with 200 mm walls is 3600 × 2600 inside, 9.36 m²', () => {
    const doc = useDocumentStore()
    rect(doc, roomCentreLine(face, 200, 'outside'))
    expect(doc.detectedRooms).toHaveLength(1)
    expect(doc.detectedRooms[0].area / 1e6).toBeCloseTo(9.36, 4)
  })
  it('drawn by its inside, the room keeps the drawn size', () => {
    const doc = useDocumentStore()
    rect(doc, roomCentreLine(face, 200, 'inside'))
    expect(doc.detectedRooms[0].area / 1e6).toBeCloseTo(12, 4)
  })
  it('offsetPolygon grows and shrinks either winding', () => {
    expect(polygonArea(offsetPolygon(face, 100))).toBeCloseTo(4200 * 3200)
    expect(polygonArea(offsetPolygon([...face].reverse(), -100))).toBeCloseTo(3800 * 2800)
  })
})

describe('sheets (spec 5.6)', () => {
  let doc: DocumentStore
  beforeEach(() => {
    setActivePinia(createPinia())
    doc = useDocumentStore()
    rect(doc, [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }])
    doc.transact('items', (tx) => {
      tx.set('blocks', 'bed', { id: 'bed', kind: 'bed', x: 2000, y: 1500, width: 1600, depth: 2000, rotation: 0, mirrored: false })
      tx.set('blocks', 'wc', { id: 'wc', kind: 'toilet', x: 500, y: 500, width: 380, depth: 650, rotation: 0, mirrored: false })
      tx.set('blocks', 'riser', { id: 'riser', kind: 'sewerRiser', x: 200, y: 200, width: 150, depth: 150, rotation: 0, mirrored: false })
    })
  })

  it('walls drawn on the partitions sheet are new and only edited there', () => {
    doc.sheet = 'partitions'
    rect(doc, [{ x: 1000, y: 1000 }, { x: 2000, y: 1000 }, { x: 2000, y: 2000 }, { x: 1000, y: 2000 }], 100)
    const fresh = Object.values(doc.walls).filter((w) => w.status === 'new')
    expect(fresh).toHaveLength(4)
    expect(canEditOn(doc, 'partitions', { kind: 'walls', id: fresh[0].id })).toBe(true)
    expect(refState(doc, 'base', { kind: 'walls', id: fresh[0].id })).toBe('hide')
    const old = Object.values(doc.walls).find((w) => !w.status)!
    expect(refState(doc, 'partitions', { kind: 'walls', id: old.id })).toBe('dim')
  })

  it('each sheet edits its own items; select all keeps to the sheet', () => {
    expect(refState(doc, 'furniture', { kind: 'blocks', id: 'bed' })).toBe('edit')
    expect(refState(doc, 'furniture', { kind: 'blocks', id: 'wc' })).toBe('dim')
    expect(refState(doc, 'plumbing', { kind: 'blocks', id: 'wc' })).toBe('edit')
    expect(refState(doc, 'plumbing', { kind: 'blocks', id: 'riser' })).toBe('edit')
    expect(refState(doc, 'base', { kind: 'blocks', id: 'bed' })).toBe('hide')
    doc.sheet = 'furniture'
    expect(selectAllRefs(doc)).toEqual([{ kind: 'blocks', id: 'bed' }])
    expect(homeSheetOf(doc, { kind: 'blocks', id: 'wc' })).toBe('plumbing')
  })

  it('[ and ] step through the open sheets, skipping ones not built yet', () => {
    expect(stepSheet('base', -1)).toBe('plumbing')
    expect(stepSheet('plumbing', 1)).toBe('base')
  })

  it('automatic dimensions follow the sheet: furniture sizes only where furniture is edited', () => {
    doc.sheet = 'furniture'
    const tags = doc.autoAnnotations.tags.map((t) => t.id)
    expect(tags.some((t) => t.endsWith(':bed'))).toBe(true)
    expect(tags.some((t) => t.endsWith(':wc'))).toBe(false)
    expect(doc.autoAnnotations.dims.length).toBe(0)
  })
})

describe('dimensions attached to corners (spec MS-3)', () => {
  beforeEach(() => setActivePinia(createPinia()))
  it('follow the corner when it moves, and detach when moved off it', () => {
    const doc = useDocumentStore()
    rect(doc, [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }])
    const w = Object.values(doc.walls).find((x) => doc.nodes[x.a].y === 0 && doc.nodes[x.b].y === 0)!
    const [a, b] = [doc.nodes[w.a], doc.nodes[w.b]]
    doc.transact('dim', (tx) => tx.set('dimensions', 'd', { id: 'd', kind: 'aligned', points: [{ ...a }, { ...b }], offset: -500, anchors: [a.id, b.id] }))
    doc.transact('move', (tx) => tx.patch('nodes', b.id, { x: b.x + 500 }))
    expect(dimensionGeometry(doc.dimensions.d).labels[0].value).toBeCloseTo(4500)
    doc.undo()
    expect(doc.dimensions.d.points[1].x).toBe(b.x)
    doc.transact('drag dim', (tx) => tx.patch('dimensions', 'd', { points: [{ x: 0, y: -200 }, doc.dimensions.d.points[1]] }))
    expect(doc.dimensions.d.anchors).toEqual([null, b.id])
  })
  it('chains can show their total', () => {
    const g = dimensionGeometry({ id: 'c', kind: 'horizontal', points: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 2500, y: 0 }], offset: -400, showTotal: true })
    expect(g.labels.map((l) => l.value)).toEqual([1000, 1500, 2500])
  })
})

describe('problems (spec RM-2, RM-7)', () => {
  beforeEach(() => setActivePinia(createPinia()))
  it('finds a gap between open wall ends and closes it into a room', () => {
    const doc = useDocumentStore()
    const props = newWallProps(doc)
    doc.transact('w', (tx) => {
      addWall(tx, doc.graph, { point: { x: 0, y: 0 } }, { point: { x: 4000, y: 0 } }, props, doc.openings)
      addWall(tx, doc.graph, { point: { x: 4000, y: 0 } }, { point: { x: 4000, y: 3000 } }, props, doc.openings)
      addWall(tx, doc.graph, { point: { x: 4000, y: 3000 } }, { point: { x: 0, y: 3000 } }, props, doc.openings)
      addWall(tx, doc.graph, { point: { x: 0, y: 3000 } }, { point: { x: 0, y: 120 } }, props, doc.openings)
    })
    expect(doc.detectedRooms).toHaveLength(0)
    const gaps = findGaps(doc.graph)
    expect(gaps).toHaveLength(1)
    expect(gaps[0].gap!.size).toBeCloseTo(120)
    closeGap(doc, gaps[0].gap!)
    expect(findGaps(doc.graph)).toHaveLength(0)
    expect(doc.detectedRooms).toHaveLength(1)
  })
  it('a wall stopping short of another wall gets a gap onto that wall', () => {
    const doc = useDocumentStore()
    rect(doc, [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }])
    doc.transact('w', (tx) => addWall(tx, doc.graph, { point: { x: 2000, y: 0 } }, { point: { x: 2000, y: 2900 } }, newWallProps(doc), doc.openings))
    const gap = findGaps(doc.graph)[0]!
    expect(gap.gap!.toWallId).toBeTruthy()
    closeGap(doc, gap.gap!)
    expect(doc.detectedRooms).toHaveLength(2)
  })
  it('reports overlapping and duplicate walls and openings that do not fit', () => {
    const doc = useDocumentStore()
    doc.transact('w', (tx) => {
      tx.set('nodes', 'a', { id: 'a', x: 0, y: 0 })
      tx.set('nodes', 'b', { id: 'b', x: 3000, y: 0 })
      tx.set('nodes', 'c', { id: 'c', x: 1000, y: 50 })
      tx.set('nodes', 'd', { id: 'd', x: 2500, y: 50 })
      tx.set('walls', 'w1', { id: 'w1', a: 'a', b: 'b', thickness: 200, type: 'interior' })
      tx.set('walls', 'w2', { id: 'w2', a: 'c', b: 'd', thickness: 200, type: 'interior' })
      tx.set('walls', 'w3', { id: 'w3', a: 'b', b: 'a', thickness: 200, type: 'interior' })
      tx.set('openings', 'o', { id: 'o', kind: 'door', wallId: 'w2', offset: 200, width: 900, hinge: 'start', side: 1 })
    })
    const kinds = findOverlaps(doc.graph).map((p) => p.kind).sort()
    expect(kinds).toEqual(['duplicate', 'overlap', 'overlap'])
    expect(findOpeningProblems(doc.graph, doc.openings)[0]?.message).toMatch(/past the end/)
  })
})

describe('structure and utilities (spec 6.1, 6.4, 6.5, RM-6)', () => {
  it('stairs: riser and tread from rise and steps, with comfort warnings', () => {
    const ok = stairsCalc({ width: 900, depth: 3900, params: { shape: 'straight', treads: 17 } }, 2900)
    expect(ok.riser).toBeCloseTo(2900 / 17)
    expect(ok.going).toBeCloseTo(3900 / 16)
    const steep = stairsCalc({ width: 900, depth: 2000, params: { shape: 'straight', treads: 10 } }, 2900)
    expect(steep.warnings.length).toBeGreaterThan(0)
  })
  it('every stair shape and utility symbol is drawable', () => {
    for (const it of CATALOG.filter((i) => i.category === 'structure' || i.category === 'utilities' || i.category === 'boxes')) {
      for (const p of blockSymbol(it.kind, it.width, it.depth, it.params)) expect(p.d).not.toMatch(/NaN|Infinity/)
    }
  })
  it('toolbar tools point at real catalogue items', () => {
    for (const id of ['structure/column-200', 'structure/ceiling-beam-200', 'structure/stairs-straight-900', 'structure/floor-opening', 'boxes/plasterboard-box'])
      expect(CATALOG.find((i) => i.id === id), id).toBeTruthy()
  })
  it('floor openings, ducts and round columns are subtracted; risers and radiators are not', () => {
    const room = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }]
    const g = { nodes: {}, walls: {} }
    const base = { rotation: 0, mirrored: false }
    const blocks = {
      hole: { id: 'hole', kind: 'floorHole' as const, x: 1000, y: 1000, width: 1000, depth: 1000, ...base },
      duct: { id: 'duct', kind: 'ventDuct' as const, x: 3000, y: 500, width: 300, depth: 300, ...base },
      col: { id: 'col', kind: 'column' as const, x: 3000, y: 2000, width: 400, depth: 400, params: { shape: 'round' }, ...base },
      rad: { id: 'rad', kind: 'radiator' as const, x: 2000, y: 2900, width: 800, depth: 120, ...base },
    }
    const q = roomQuantities(room, 2700, g, {}, blocks)
    const round = polygonArea(blockOutline(blocks.col))
    expect(round / (Math.PI * 200 * 200)).toBeCloseTo(1, 1)
    expect(q.floor).toBeCloseTo(12e6 - 1e6 - 90000 - round, 0)
    // a floor opening has no ceiling to subtract from
    expect(q.ceiling).toBeCloseTo(12e6 - 90000 - round, 0)
  })
  it('balcony and loggia factors can be changed per project (RM-5)', () => {
    const t = planTotals([{ type: 'room', area: 10e6 }, { type: 'balcony', area: 4e6 }, { type: 'loggia', area: 2e6 }], { balconyAreaFactor: 0.5, loggiaAreaFactor: 1 })
    expect(t.counted).toBeCloseTo(10e6 + 2e6 + 2e6)
  })
  it('a balcony block counts its door down to the floor', () => {
    expect(openingArea({ kind: 'window', width: 2600, height: 1500, sill: 750, windowStyle: 'balconyBlock', doorWidth: 800 }, 2700)).toBeCloseTo(1800 * 1500 + 800 * 2250)
  })
})
