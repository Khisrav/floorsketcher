import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDocumentStore, type DocumentStore } from '../../stores/document'
import { createEmptyDoc } from '../defaults'
import type { FloorDocument, SelRef, Wall } from '../types'
import {
  applyTransform,
  collectTargets,
  dropNode,
  duplicateSelection,
  mirrorSelection,
  moveSelection,
  nudgeSelection,
  renameRoom,
  rotateSelection,
  selectAllRefs,
} from '../edit'
import { copySelection, paste } from '../clipboard'
import { translation } from '../transform'
import { queryRect } from '../../tools/hittest'

/** Two rooms side by side: A-B-C on top, D-E-F at the bottom, shared wall B-E. Door on wall AB. */
function plan(): FloorDocument {
  const d = createEmptyDoc()
  const N = (id: string, x: number, y: number) => (d.nodes[id] = { id, x, y })
  N('A', 0, 0)
  N('B', 4000, 0)
  N('C', 8000, 0)
  N('D', 0, 3000)
  N('E', 4000, 3000)
  N('F', 8000, 3000)
  const W = (id: string, a: string, b: string) => (d.walls[id] = { id, a, b, thickness: 200, type: 'interior' } as Wall)
  W('AB', 'A', 'B')
  W('BC', 'B', 'C')
  W('CF', 'C', 'F')
  W('FE', 'F', 'E')
  W('ED', 'E', 'D')
  W('DA', 'D', 'A')
  W('BE', 'B', 'E')
  d.openings.o1 = { id: 'o1', kind: 'door', wallId: 'AB', offset: 1000, width: 800, hinge: 'start', side: 1 }
  d.blocks.b1 = { id: 'b1', kind: 'bed', x: 2000, y: 1500, width: 1400, depth: 2000, rotation: 0, mirrored: false }
  d.texts.t1 = { id: 't1', x: 6000, y: 1500, text: 'Hi', size: 200, rotation: 0 }
  return d
}

let doc: DocumentStore
beforeEach(() => {
  setActivePinia(createPinia())
  doc = useDocumentStore()
  doc.load(plan())
})

const W = (id: string): SelRef => ({ kind: 'walls', id })

describe('move', () => {
  it('moving a wall moves its nodes and stretches connected walls', () => {
    moveSelection(doc, [W('BE')], 500, 0)
    expect(doc.nodes.B).toMatchObject({ x: 4500, y: 0 })
    expect(doc.nodes.E).toMatchObject({ x: 4500, y: 3000 })
    expect(doc.nodes.A).toMatchObject({ x: 0, y: 0 })
    doc.undo()
    expect(doc.nodes.B).toMatchObject({ x: 4000, y: 0 })
  })

  it('selected openings slide along their wall', () => {
    moveSelection(doc, [{ kind: 'openings', id: 'o1' }], 700, 900)
    expect(doc.openings.o1.offset).toBe(1700)
    expect(doc.openings.o1.wallId).toBe('AB')
  })

  it('openings on moved walls are not slid twice', () => {
    moveSelection(doc, [W('AB'), { kind: 'openings', id: 'o1' }], 300, 0)
    expect(doc.openings.o1.offset).toBe(1000)
  })

  it('live drag: rollback + reapply keeps one undo step', () => {
    const items = [W('AB'), { kind: 'blocks', id: 'b1' } as SelRef]
    const t = collectTargets(doc, items)
    const tx = doc.begin('Move')
    for (let i = 1; i <= 5; i++) {
      tx.rollback()
      applyTransform(tx, doc, t, translation(i * 100, 0))
    }
    tx.commit()
    expect(doc.nodes.A.x).toBe(500)
    expect(doc.blocks.b1.x).toBe(2500)
    doc.undo()
    expect(doc.nodes.A.x).toBe(0)
    expect(doc.blocks.b1.x).toBe(2000)
  })

  it('nudge', () => {
    nudgeSelection(doc, [{ kind: 'texts', id: 't1' }], 0, -10)
    expect(doc.texts.t1.y).toBe(1490)
  })
})

describe('rotate / mirror', () => {
  it('rotates walls about the selection centre (math-style degrees)', () => {
    // wall AB: centre of its bounds is (2000, 0); +90° (CCW on screen, y-down world) sends A up
    rotateSelection(doc, [W('AB')], 90)
    expect(doc.nodes.A.x).toBeCloseTo(2000)
    expect(doc.nodes.A.y).toBeCloseTo(2000)
    expect(doc.nodes.B.x).toBeCloseTo(2000)
    expect(doc.nodes.B.y).toBeCloseTo(-2000)
  })

  it('rotates blocks (rotation field) and texts', () => {
    rotateSelection(doc, [{ kind: 'blocks', id: 'b1' }], -15)
    expect(doc.blocks.b1.rotation).toBeCloseTo(15)
    expect(doc.blocks.b1.x).toBeCloseTo(2000)
  })

  it('mirror flips door swing side on mirrored walls and toggles blocks', () => {
    // walls are edited on the base plan, the bed on the furniture sheet: select both explicitly
    const items = [...selectAllRefs(doc), { kind: 'blocks' as const, id: 'b1' }]
    mirrorSelection(doc, items, 'vertical')
    expect(doc.openings.o1.side).toBe(-1)
    expect(doc.openings.o1.hinge).toBe('start')
    expect(doc.blocks.b1.mirrored).toBe(true)
    // all of the plan mirrored top<->bottom: A ends up at the bottom
    expect(doc.nodes.A.y).toBeGreaterThan(doc.nodes.D.y)
    doc.undo()
    expect(doc.openings.o1.side).toBe(1)
  })
})

describe('node editing', () => {
  it('dropping a node onto another merges them', () => {
    const tx = doc.begin('Move point')
    tx.set('nodes', 'C', { id: 'C', x: 4000, y: 0 })
    dropNode(tx, doc, 'C', { point: { x: 4000, y: 0 }, kind: 'endpoint', nodeId: 'B' })
    tx.commit()
    expect(doc.nodes.C).toBeUndefined()
    // BC collapsed and removed, CF now starts at B
    expect(doc.walls.BC).toBeUndefined()
    expect(doc.walls.CF.a).toBe('B')
  })

  it('dropping a node onto a wall splits it and connects', () => {
    const tx = doc.begin('Move point')
    tx.set('nodes', 'F', { id: 'F', x: 4000, y: 1500 })
    const id = dropNode(tx, doc, 'F', { point: { x: 4000, y: 1500 }, kind: 'onwall', wallId: 'BE' })
    tx.commit()
    expect(doc.nodes.F).toBeUndefined()
    expect(doc.nodes[id]).toMatchObject({ x: 4000, y: 1500 })
    const deg = Object.values(doc.walls).filter((w) => w.a === id || w.b === id).length
    expect(deg).toBe(3) // two halves of BE + CF (FE became a duplicate of BE's lower half and was dropped)
  })
})

describe('clipboard / duplicate', () => {
  it('duplicate copies walls with new nodes, keeps connectivity and their openings', () => {
    const before = Object.keys(doc.walls).length
    const out = duplicateSelection(doc, [W('AB'), W('BC'), { kind: 'blocks', id: 'b1' }])
    expect(out.filter((r) => r.kind === 'walls')).toHaveLength(2)
    expect(Object.keys(doc.walls).length).toBe(before + 2)
    const [w1, w2] = out.filter((r) => r.kind === 'walls').map((r) => doc.walls[r.id])
    // shared node between the two copies
    const shared = [w1.a, w1.b].filter((n) => n === w2.a || n === w2.b)
    expect(shared).toHaveLength(1)
    expect(['A', 'B', 'C']).not.toContain(shared[0])
    expect(doc.nodes[shared[0]]).toMatchObject({ x: 4500, y: 500 })
    const ops = Object.values(doc.openings)
    expect(ops).toHaveLength(2)
    expect(ops.some((o) => o.wallId === w1.id || o.wallId === w2.id)).toBe(true)
    const nb = out.find((r) => r.kind === 'blocks')!
    expect(doc.blocks[nb.id]).toMatchObject({ x: 2500, y: 2000 })
  })

  it('openings alone are not copied; paste offsets cumulatively', () => {
    expect(copySelection(doc, [{ kind: 'openings', id: 'o1' }])).toBe(false)
    expect(copySelection(doc, [{ kind: 'texts', id: 't1' }])).toBe(true)
    const p1 = paste(doc)
    const p2 = paste(doc)
    expect(doc.texts[p1[0].id]).toMatchObject({ x: 6500, y: 2000 })
    expect(doc.texts[p2[0].id]).toMatchObject({ x: 7000, y: 2500 })
    const p3 = paste(doc, { x: 0, y: 0 })
    expect(doc.texts[p3[0].id].x).toBeLessThan(0)
  })

  it('auto-room names travel with their walls', () => {
    const room = doc.detectedRooms.find((r) => r.nodeIds.includes('A'))!
    doc.transact('Name', (tx) => tx.set('roomMeta', room.key, { name: 'Kitchen' }))
    duplicateSelection(doc, [{ kind: 'autoRoom', id: room.key }], { x: 20000, y: 0 })
    const names = doc.detectedRooms.map((r) => doc.roomMeta[r.key]?.name).filter(Boolean)
    expect(names).toEqual(['Kitchen', 'Kitchen'])
  })
})

describe('box selection', () => {
  it('window selects fully-inside entities, crossing selects touched ones', () => {
    const win = queryRect(doc, { x: -500, y: -500 }, { x: 4050, y: 3500 }, 'window')
    const kinds = (rs: SelRef[], k: string) => rs.filter((r) => r.kind === k).map((r) => r.id).sort()
    expect(kinds(win, 'walls')).toEqual(['AB', 'DA', 'ED'])
    expect(kinds(win, 'openings')).toEqual(['o1'])
    // furniture is not selectable on the base plan: only on its own sheet
    expect(kinds(win, 'blocks')).toEqual([])
    doc.sheet = 'furniture'
    expect(kinds(queryRect(doc, { x: -500, y: -500 }, { x: 4050, y: 3500 }, 'window'), 'blocks')).toEqual(['b1'])
    expect(kinds(queryRect(doc, { x: -500, y: -500 }, { x: 4050, y: 3500 }, 'window'), 'walls')).toEqual([])
    doc.sheet = 'base'
    expect(kinds(win, 'autoRoom')).toHaveLength(1)
    const cross = queryRect(doc, { x: 4200, y: 1000 }, { x: 3900, y: 1200 }, 'crossing')
    expect(kinds(cross, 'walls')).toEqual(['BE'])
    expect(kinds(cross, 'autoRoom')).toEqual([])
  })

  it('respects locked layers', () => {
    doc.transact('Lock', (tx) => tx.setMeta('layers', { ...doc.layers, furniture: { visible: true, locked: true } }))
    const win = queryRect(doc, { x: -500, y: -500 }, { x: 9000, y: 3500 }, 'window')
    expect(win.some((r) => r.kind === 'blocks')).toBe(false)
    expect(selectAllRefs(doc).some((r) => r.kind === 'blocks')).toBe(false)
  })
})

describe('renameRoom', () => {
  let doc: DocumentStore
  beforeEach(() => {
    setActivePinia(createPinia())
    doc = useDocumentStore()
    doc.load(plan(), 'p')
  })

  it('names a detected room, keeps its other settings, and clears back to automatic', () => {
    const key = doc.detectedRooms[0].key
    doc.transact('h', (tx) => tx.set('roomMeta', key, { name: '', height: 3000 }))
    renameRoom(doc, { kind: 'autoRoom', id: key }, '  Kitchen ')
    expect(doc.roomMeta[key]).toEqual({ name: 'Kitchen', height: 3000 })
    renameRoom(doc, { kind: 'autoRoom', id: key }, '')
    expect(doc.roomMeta[key].name).toBe('')
  })

  it('names a drawn room ("Room" when emptied); an unchanged name adds no undo step', () => {
    doc.transact('r', (tx) => tx.set('rooms', 'r1', { id: 'r1', name: 'Room', points: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }] }))
    renameRoom(doc, { kind: 'rooms', id: 'r1' }, 'Bathroom')
    expect(doc.rooms.r1.name).toBe('Bathroom')
    const rev = doc.revision
    renameRoom(doc, { kind: 'rooms', id: 'r1' }, 'Bathroom')
    expect(doc.revision).toBe(rev)
    renameRoom(doc, { kind: 'rooms', id: 'r1' }, ' ')
    expect(doc.rooms.r1.name).toBe('Room')
  })
})
