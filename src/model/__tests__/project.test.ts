import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDocumentStore, type DocumentStore } from '../../stores/document'
import { useHistoryStore } from '../../stores/history'
import { createEmptyDoc } from '../defaults'
import { addWall } from '../ops'
import { clonePlanWithNewIds, projectFromDocument } from '../project'
import { parseProjectJson, ProjectFileError } from '../../persistence/schema'
import { packFplan, unpackFplan } from '../../persistence/fplan'

const props = { thickness: 200, type: 'exterior' as const }

function drawRect(doc: DocumentStore, w: number, h: number) {
  const pts = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }, { x: 0, y: 0 }]
  for (let i = 0; i < 4; i++) doc.transact('Draw wall', (tx) => addWall(tx, doc.graph, { point: pts[i] }, { point: pts[i + 1] }, props, doc.openings))
}

describe('project model', () => {
  let doc: DocumentStore
  beforeEach(() => {
    setActivePinia(createPinia())
    doc = useDocumentStore()
  })

  it('starts as one variant with one level', () => {
    const p = doc.projectSnapshot()
    expect(p.schemaVersion).toBe(2)
    expect(p.variants).toHaveLength(1)
    expect(p.variants[0].levels).toHaveLength(1)
    expect(p.activeLevelId).toBe(p.variants[0].levels[0].id)
    expect(p.settings.currency).toBe('TJS')
  })

  it('keeps each level separate and switches between them', () => {
    drawRect(doc, 4000, 3000)
    const first = doc.activeLevelId
    const second = doc.addLevel({ name: '2-й этаж' })
    expect(doc.activeLevelId).toBe(second.id)
    expect(Object.keys(doc.walls)).toHaveLength(0)
    expect(second.elevation).toBe(2700 + 300)
    drawRect(doc, 2000, 2000)
    doc.switchLevel(doc.activeVariantId, first)
    expect(doc.detectedRooms[0].area / 1e6).toBeCloseTo(3.8 * 2.8, 3)
    const p = doc.projectSnapshot()
    expect(Object.keys(p.variants[0].levels[1].plan.walls)).toHaveLength(4)
  })

  it('undo reopens the level an edit was made on', () => {
    const first = doc.activeLevelId
    drawRect(doc, 4000, 3000)
    doc.addLevel()
    expect(Object.keys(doc.walls)).toHaveLength(0)
    doc.undo()
    expect(doc.activeLevelId).toBe(first)
    expect(Object.keys(doc.walls)).toHaveLength(3)
    doc.redo()
    expect(Object.keys(doc.walls)).toHaveLength(4)
  })

  it('drops undo steps of a deleted level', () => {
    const first = doc.activeLevelId
    const lv = doc.addLevel()
    drawRect(doc, 1000, 1000)
    doc.switchLevel(doc.activeVariantId, first)
    doc.removeLevel(lv.id)
    doc.undo()
    expect(doc.activeLevelId).toBe(first)
    expect(useHistoryStore().canUndo).toBe(false)
  })

  it('a full level copy gets new ids and keeps room names', () => {
    drawRect(doc, 4000, 3000)
    const key = doc.detectedRooms[0].key
    doc.transact('Name', (tx) => tx.set('roomMeta', key, { name: 'Kitchen' }))
    const ids = new Set(Object.keys(doc.walls))
    doc.addLevel({ copy: 'full' })
    expect(Object.keys(doc.walls).some((id) => ids.has(id))).toBe(false)
    expect(Object.keys(doc.walls)).toHaveLength(4)
    expect(doc.roomMeta[doc.detectedRooms[0].key]?.name).toBe('Kitchen')
  })

  it('variants copy every level', () => {
    drawRect(doc, 4000, 3000)
    doc.addLevel({ copy: 'full' })
    const v = doc.addVariant({ copy: 'full' })
    expect(doc.activeVariantId).toBe(v.id)
    expect(v.levels).toHaveLength(2)
    expect(Object.keys(doc.walls)).toHaveLength(4)
  })

  it('clonePlanWithNewIds keeps openings on their walls', () => {
    drawRect(doc, 4000, 3000)
    const w = Object.values(doc.walls)[0]
    doc.transact('Door', (tx) => tx.set('openings', 'o1', { id: 'o1', kind: 'door', wallId: w.id, offset: 1000, width: 800, hinge: 'start', side: 1 }))
    const copy = clonePlanWithNewIds(doc.projectSnapshot().variants[0].levels[0].plan)
    const o = Object.values(copy.openings)[0]
    expect(copy.walls[o.wallId]).toBeDefined()
  })
})

describe('project files', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('migrates a FloorSketch document into a one-level project', () => {
    const d = createEmptyDoc('Flat')
    d.nodes.a = { id: 'a', x: 0, y: 0 }
    d.nodes.b = { id: 'b', x: 1000, y: 0 }
    d.walls.w = { id: 'w', a: 'a', b: 'b', thickness: 200, type: 'exterior' }
    ;(d as unknown as { underlay: unknown }).underlay = { src: 'data:image/png;base64,AAAA', pxWidth: 10, pxHeight: 10, x: 0, y: 0, scale: 1, rotation: 0, opacity: 0.5, visible: true }
    const p = parseProjectJson({ app: 'FloorSketch', format: 1, document: d })
    expect(p.name).toBe('Flat')
    const plan = p.variants[0].levels[0].plan
    expect(plan.walls.w.a).toBe('a')
    expect(plan.underlay?.assetId).toBeTruthy()
    expect(p.assets[plan.underlay!.assetId]).toBe('data:image/png;base64,AAAA')
  })

  it('round-trips through a .fplan zip with images as files', () => {
    const doc = useDocumentStore()
    drawRect(doc, 4000, 3000)
    const assetId = doc.addAsset('data:image/png;base64,iVBORw0KGgo=')
    doc.transact('u', (tx) => tx.setMeta('underlay', { assetId, pxWidth: 1, pxHeight: 1, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, visible: true }))
    const p = doc.projectSnapshot()
    const back = unpackFplan(packFplan(p))
    expect(back.assets[assetId]).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(Object.keys(back.variants[0].levels[0].plan.walls)).toHaveLength(4)
    doc.loadProject(back)
    expect(doc.detectedRooms).toHaveLength(1)
    expect(doc.underlay?.assetId).toBe(assetId)
  })

  it('names the problem in a damaged file and refuses it', () => {
    const p = projectFromDocument(createEmptyDoc())
    const bad = JSON.parse(JSON.stringify(p))
    bad.variants[0].levels[0].plan.walls.w = { id: 'w', a: 'x', b: 'y', thickness: 200, type: 'exterior' }
    expect(() => parseProjectJson(bad)).toThrow(/missing corner point/)
    bad.variants[0].levels[0].plan.walls.w.thickness = 'thick'
    expect(() => parseProjectJson(bad)).toThrow(ProjectFileError)
    expect(() => parseProjectJson({ hello: 1 })).toThrow(/Not a floor plan project/)
    expect(() => parseProjectJson({ ...p, schemaVersion: 99 })).toThrow(/newer version/)
  })
})
