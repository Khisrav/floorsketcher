import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useDocumentStore, type DocumentStore } from '../../stores/document'
import { addWall, planarize, splitWall, wallLength } from '../ops'
import { mirrorSelection } from '../edit'
import { openingFrame, openingSymbol, offsetAlongWall, sideOfWall } from '../openings'
import { computeAutoAnnotations } from '../autodims'
import { makeArc, arcPoint } from '../../geometry/arc'
import { pointInPolygon } from '../../geometry/polygon'
import type { SelRef, Vec2 } from '../types'

const props = { thickness: 200, type: 'exterior' as const }

function wall(doc: DocumentStore, a: Vec2, b: Vec2): string {
  const before = new Set(Object.keys(doc.walls))
  doc.transact('w', (tx) => addWall(tx, doc.graph, { point: a }, { point: b }, props, doc.openings))
  return Object.keys(doc.walls).find((k) => !before.has(k))!
}

/** 6000 x 4000 box; the top wall bows outwards (up) by 1000. Returns the top wall id. */
function box(doc: DocumentStore): string {
  const p = [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 4000 }, { x: 0, y: 4000 }]
  const ids = p.map((q, i) => wall(doc, q, p[(i + 1) % 4]))
  const top = ids[0]
  // a -> b runs +x, its left is +y (inside): bowing up (out) is a negative sagitta
  doc.transact('bend', (tx) => tx.patch('walls', top, { sagitta: -1000 }))
  return top
}

let doc: DocumentStore
beforeEach(() => {
  setActivePinia(createPinia())
  doc = useDocumentStore()
})

describe('curved walls in the document', () => {
  it('the room grows by the bulge', () => {
    box(doc)
    expect(doc.detectedRooms).toHaveLength(1)
    const r = doc.detectedRooms[0]
    expect(pointInPolygon({ x: 3000, y: -700 }, r.innerPolygon)).toBe(true)
    expect(r.area).toBeGreaterThan(5800 * 3800 + 0.6 * 3e6)
  })

  it('splitting keeps the circle', () => {
    const top = box(doc)
    const w = doc.walls[top]
    const arc = makeArc(doc.nodes[w.a], doc.nodes[w.b], w.sagitta)!
    const mid = arcPoint(arc, 0.5)
    let n = ''
    doc.transact('split', (tx) => (n = splitWall(tx, doc.graph, top, mid, doc.openings)))
    expect(doc.nodes[n].x).toBeCloseTo(3000)
    expect(doc.nodes[n].y).toBeCloseTo(-1000)
    const parts = Object.values(doc.walls).filter((x) => x.a === n || x.b === n)
    expect(parts).toHaveLength(2)
    for (const p of parts) {
      const a2 = makeArc(doc.nodes[p.a], doc.nodes[p.b], p.sagitta)!
      expect(a2.radius).toBeCloseTo(arc.radius, 3)
      expect(a2.center.x).toBeCloseTo(arc.center.x, 3)
    }
    expect(wallLength(doc.graph, parts[0]) + wallLength(doc.graph, parts[1])).toBeCloseTo(arc.length, 3)
    expect(doc.detectedRooms).toHaveLength(1)
  })

  it('a wall drawn across the bulge splits the curved wall where it crosses', () => {
    box(doc)
    wall(doc, { x: 3000, y: -2000 }, { x: 3000, y: 4000 })
    // the vertical wall now meets the arc at its top: two rooms
    expect(doc.detectedRooms).toHaveLength(2)
    expect(Object.values(doc.nodes).some((n) => Math.abs(n.x - 3000) < 1e-6 && Math.abs(n.y + 1000) < 1e-3)).toBe(true)
  })

  it('bending a wall across another one joins them (planarize)', () => {
    box(doc)
    // a free straight wall below the box's bottom, then bend the bottom wall down through it
    wall(doc, { x: 1000, y: 4800 }, { x: 5000, y: 4800 })
    const bottom = Object.values(doc.walls).find((w) => doc.nodes[w.a].y === 4000 && doc.nodes[w.b].y === 4000)!
    doc.transact('bend', (tx) => {
      // bottom runs c(6000,4000) -> d(0,4000) (-x): its left is -y, so bowing down is negative
      tx.patch('walls', bottom.id, { sagitta: -1500 })
      planarize(tx, doc.graph, doc.openings)
    })
    const crossings = Object.values(doc.nodes).filter((n) => Math.abs(n.y - 4800) < 1e-3)
    expect(crossings.length).toBeGreaterThanOrEqual(2)
  })

  it('openings follow the arc', () => {
    const top = box(doc)
    doc.transact('o', (tx) => tx.set('openings', 'win', { id: 'win', kind: 'window', wallId: top, offset: 1, width: 1200, hinge: 'start', side: 1 }))
    const L = wallLength(doc.graph, doc.walls[top])
    // half way along the arc
    const off = offsetAlongWall(doc.graph, top, { x: 3000, y: -1500 }, 1200)!
    expect(off).toBeCloseTo(L / 2)
    doc.transact('o', (tx) => tx.patch('openings', 'win', { offset: off }))
    const f = openingFrame(doc.graph, doc.openings.win)!
    expect(f.center.y).toBeCloseTo(-1000)
    expect(f.rect.length).toBeGreaterThan(4)
    expect(pointInPolygon({ x: 3000, y: -1000 }, f.rect)).toBe(true)
    const sym = openingSymbol(doc.graph, doc.openings.win)!
    // the frame runs along the arc in several chords
    expect(sym.lines.length).toBeGreaterThan(9)
    // inside the box is the wall's left (towards the arc centre)
    expect(sideOfWall(doc.graph, top, { x: 3000, y: 1000 })).toBe(1)
    expect(sideOfWall(doc.graph, top, { x: 3000, y: -2000 })).toBe(-1)
    // a door on the arc: its quarter swing closes onto the chord between its jambs
    doc.transact('d', (tx) => tx.set('openings', 'door', { id: 'door', kind: 'door', wallId: top, offset: 1500, width: 900, hinge: 'start', side: 1 }))
    const ds = openingSymbol(doc.graph, doc.openings.door)!
    expect(Math.abs(ds.arcs[0].end - ds.arcs[0].start)).toBeCloseTo(Math.PI / 2)
    expect(ds.arcs[0].radius).toBeLessThan(900)
  })

  it('mirroring flips the bulge with the plan', () => {
    const top = box(doc)
    const all: SelRef[] = Object.keys(doc.walls).map((id) => ({ kind: 'walls', id }))
    mirrorSelection(doc, all, 'vertical', { x: 3000, y: 2000 })
    // mirrored top-bottom: the curved wall is now at the bottom and still bows outwards (down)
    const w = doc.walls[top]
    const arc = makeArc(doc.nodes[w.a], doc.nodes[w.b], w.sagitta)!
    expect(arcPoint(arc, 0.5).y).toBeCloseTo(5000)
    expect(doc.detectedRooms).toHaveLength(1)
    expect(doc.detectedRooms[0].area).toBeGreaterThan(5800 * 3800)
  })

  it('auto dims: a radius / length tag, no chord dims along the curved face', () => {
    const top = box(doc)
    const a = computeAutoAnnotations({ ...doc, settings: doc.settings })
    const tag = a.tags.find((t) => t.id === `auto-arc:${top}`)!
    const arc = makeArc(doc.nodes[doc.walls[top].a], doc.nodes[doc.walls[top].b], -1000)!
    expect(tag.text).toBe(`R ${Math.round(arc.radius)}  L ${Math.round(arc.length)}`)
    // outside the bulge
    expect(tag.center.y).toBeLessThan(-1100)
    // the room's face dims: the straight faces only (the left and right one repeat each other -> one)
    expect(a.dims.filter((d) => d.id.startsWith('auto-room:'))).toHaveLength(2)
    // no outer-face chain along the curved wall
    expect(a.dims.filter((d) => d.id.startsWith(`auto-ext:${top}:`))).toHaveLength(0)
  })
})
