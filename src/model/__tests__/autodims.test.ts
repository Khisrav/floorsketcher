import { describe, expect, it } from 'vitest'
import { computeAutoAnnotations, furnitureClearanceDims, readableAngle, visibleAutoAnnotations, wallStartClearance } from '../autodims'
import { dimensionGeometry } from '../dimensions'
import { createEmptyDoc } from '../defaults'
import { computeWallOutlines } from '../../geometry/walls'
import { detectRooms } from '../../geometry/rooms'
import type { Block, DocSettings, Opening, Wall, WallNode } from '../types'

/**
 * 6000 x 4000 (centre lines) box of 200 mm exterior walls, split at x = 3000 by a 100 mm partition.
 * A 1200 window sits in the middle of the bottom-left wall, a 900 door in the partition.
 */
function plan(settings: Partial<DocSettings> = {}) {
  const N = (id: string, x: number, y: number): WallNode => ({ id, x, y })
  const nodes: Record<string, WallNode> = {
    a: N('a', 0, 0), m: N('m', 3000, 0), b: N('b', 6000, 0),
    c: N('c', 6000, 4000), n: N('n', 3000, 4000), d: N('d', 0, 4000),
  }
  const W = (id: string, a: string, b: string, thickness = 200, type: Wall['type'] = 'exterior'): Wall => ({ id, a, b, thickness, type })
  const walls: Record<string, Wall> = {
    w1: W('w1', 'a', 'm'), w2: W('w2', 'm', 'b'), w3: W('w3', 'b', 'c'), w4: W('w4', 'c', 'n'),
    w5: W('w5', 'n', 'd'), w6: W('w6', 'd', 'a'), p: W('p', 'm', 'n', 100, 'partition'),
  }
  const openings: Record<string, Opening> = {
    // w5 runs n(3000,4000) -> d(0,4000): offset 1500 = x 1500
    win: { id: 'win', kind: 'window', wallId: 'w5', offset: 1500, width: 1200, hinge: 'start', side: 1, sill: 900, reveal: 80 },
    door: { id: 'door', kind: 'door', wallId: 'p', offset: 2000, width: 900, hinge: 'start', side: 1 },
  }
  const blocks: Record<string, Block> = {
    bed: { id: 'bed', kind: 'bed', x: 1500, y: 1500, width: 1600, depth: 2000, rotation: 0, mirrored: false },
  }
  const graph = { nodes, walls }
  const outlines = computeWallOutlines(graph)
  const detectedRooms = detectRooms(graph, outlines)
  const s = { ...createEmptyDoc().settings, ...settings }
  return { graph, outlines, detectedRooms, openings, blocks, settings: s }
}

const spans = (d: { points: { x: number; y: number }[]; kind: 'aligned' | 'horizontal' | 'vertical'; offset: number; id: string }) =>
  dimensionGeometry(d).labels.map((l) => Math.round(l.value))

describe('automatic annotations', () => {
  it('is empty when switched off', () => {
    const r = computeAutoAnnotations(plan({ autoDimensions: false }))
    expect(r.dims).toEqual([])
    expect(r.tags).toEqual([])
  })

  it('overall dims once per direction (bottom and right)', () => {
    const ids = computeAutoAnnotations(plan()).dims.map((d) => d.id)
    for (const id of ['auto-h', 'auto-v', 'auto-h-chain']) expect(ids).toContain(id)
    // the top / left rows would repeat exactly the same numbers
    for (const id of ['auto-ht', 'auto-vl', 'auto-ht-chain', 'auto-vl-chain']) expect(ids).not.toContain(id)
  })

  it('outer faces: one chain per side, split at the window', () => {
    const ext = computeAutoAnnotations(plan()).dims.filter((d) => d.id.startsWith('auto-ext:'))
    // sides without openings would only repeat the overall size, so only the bottom side keeps a chain
    expect(ext).toHaveLength(1)
    const all = computeAutoAnnotations(plan({ autoDimLayers: { ...plan().settings.autoDimLayers, overall: false } }))
    // without overall dims: top and bottom differ (window), left and right repeat each other -> 3
    expect(all.dims.filter((d) => d.id.startsWith('auto-ext:'))).toHaveLength(3)
    const bottom = ext.find((d) => d.points.every((p) => Math.abs(p.y - 4100) < 1))!
    expect(bottom).toBeTruthy()
    // outer face x -100..6100, window x 900..2100: 1000 | 1200 | 4000
    expect(spans(bottom).sort((a, b) => a - b)).toEqual([1000, 1200, 4000])
    // dimension line sits outside the building
    const g = dimensionGeometry(bottom)
    const dimLine = g.segments.find((s) => s.kind === 'dim')!
    expect(dimLine.a.y).toBeGreaterThan(4100)
  })

  it('room faces: inner wall faces split at openings, opposite repeats left out', () => {
    const r = computeAutoAnnotations(plan())
    const room = r.dims.filter((d) => d.id.startsWith('auto-room:'))
    // left room: all 4 differ (window bottom, door on the right); right room: top = bottom -> 3
    expect(room).toHaveLength(7)
    // of the right room's equal top / bottom faces, the bottom one is kept
    const right = room.filter((d) => d.points.every((p) => p.x > 3000))
    expect(right.some((d) => d.points.every((p) => Math.abs(p.y - 3900) < 1))).toBe(true)
    expect(right.some((d) => d.points.every((p) => Math.abs(p.y - 100) < 1))).toBe(false)
    const all = room.map(spans)
    // left room: x 100..2950 clear (2850); the bottom face is split by the window: 800 | 1200 | 850
    expect(all).toContainEqual(expect.arrayContaining([1200]))
    const bottomLeft = room.find((d) => d.points.every((p) => Math.abs(p.y - 3900) < 1) && d.points.some((p) => p.x < 1000))!
    expect(spans(bottomLeft).sort((a, b) => a - b)).toEqual([800, 850, 1200])
    // the partition face in each room is split by the door
    const doorSplit = room.filter((d) => spans(d).includes(900))
    expect(doorSplit).toHaveLength(2)
  })

  it('tags: opening heights, wall thickness, furniture size', () => {
    const r = computeAutoAnnotations(plan())
    const texts = r.tags.map((t) => t.text)
    expect(texts).toContain('H=2100')
    expect(texts).toContain('H=1500  sill 900')
    expect(texts).toContain('100')
    expect(texts).toContain('1600×2000')
    // the window tag sits on the room side (inside, above the bottom wall)
    const win = r.tags.find((t) => t.id === 'auto-otag:win')!
    expect(win.center.y).toBeLessThan(3900)
  })

  it('niche tag, column and drywall box sizes', () => {
    const p = plan({ autoDimLayers: { ...plan().settings.autoDimLayers, overall: false } })
    // w1 runs +x along the top; side 1 (+y in y-down) is the room face
    p.openings.nic = { id: 'nic', kind: 'niche', wallId: 'w1', offset: 1500, width: 600, hinge: 'start', side: 1, depth: 120 }
    p.blocks.col = { id: 'col', kind: 'column', x: 500, y: 500, width: 400, depth: 400, rotation: 0, mirrored: false }
    p.blocks.box = { id: 'box', kind: 'box', x: 2800, y: 3700, width: 300, depth: 300, rotation: 0, mirrored: false }
    const r = computeAutoAnnotations(p)
    expect(r.tags.find((t) => t.id === 'auto-otag:nic')?.text).toBe('niche 120  H=2100')
    expect(r.tags.find((t) => t.id === 'auto-ssize:col')?.text).toBe('400×400')
    expect(r.tags.find((t) => t.id === 'auto-ssize:box')?.text).toBe('300×300 H=1000')
    // a niche on the room face does not split the outer face chain of its wall
    const top = r.dims.filter((d) => d.id.startsWith('auto-ext:') && d.points.every((q) => Math.abs(q.y + 100) < 1))
    expect(top).toHaveLength(1)
    expect(top[0].points).toHaveLength(2)
    // ...but it does split the room face it is cut into
    expect(r.dims.some((d) => d.id.startsWith('auto-room:') && spans(d).includes(600))).toBe(true)
    // structural sizes go with the walls layer
    expect(visibleAutoAnnotations(r, (l) => l !== 'walls').tags.some((t) => t.id.startsWith('auto-ssize:'))).toBe(false)
  })

  it('window reveal dims on both jambs', () => {
    const rev = computeAutoAnnotations(plan()).dims.filter((d) => d.id.startsWith('auto-reveal:'))
    expect(rev).toHaveLength(2)
    for (const d of rev) expect(spans(d)).toEqual([80])
  })

  it('categories and hidden ids', () => {
    const base = plan().settings
    const r = computeAutoAnnotations(plan({ autoDimLayers: { ...base.autoDimLayers, interior: false, thickness: false } }))
    expect(r.dims.some((d) => d.id.startsWith('auto-room:'))).toBe(false)
    expect(r.tags.some((t) => t.id.startsWith('auto-thk:'))).toBe(false)
    const hidden = computeAutoAnnotations(plan({ hiddenAutoDims: ['auto-h'] }))
    expect(hidden.dims.some((d) => d.id === 'auto-h')).toBe(false)
    expect(hidden.dims.some((d) => d.id === 'auto-v')).toBe(true)
  })

  it('drops annotations of hidden layers', () => {
    const r = visibleAutoAnnotations(computeAutoAnnotations(plan()), (l) => l !== 'furniture')
    expect(r.tags.some((t) => t.id.startsWith('auto-fsize:'))).toBe(false)
    expect(r.tags.some((t) => t.id.startsWith('auto-otag:'))).toBe(true)
  })

  it('furniture clearance to the nearest walls', () => {
    const p = plan()
    const d = furnitureClearanceDims(p.blocks.bed, p.outlines)
    const len = Object.fromEntries(d.map((x) => [x.id.split(':')[2], Math.round(spans(x)[0])]))
    // bed spans x 700..2300, y 500..2500; left room clear x 100..2950, y 100..3900
    expect(len).toEqual({ l: 600, r: 650, t: 400, b: 1400 })
  })

  it('a plain rectangle is dimensioned on two sides only', () => {
    const N = (id: string, x: number, y: number): WallNode => ({ id, x, y })
    const nodes = { a: N('a', 0, 0), b: N('b', 2000, 0), c: N('c', 2000, 1000), d: N('d', 0, 1000) }
    const W = (id: string, a: string, b: string): Wall => ({ id, a, b, thickness: 200, type: 'exterior' })
    const walls = { w1: W('w1', 'a', 'b'), w2: W('w2', 'b', 'c'), w3: W('w3', 'c', 'd'), w4: W('w4', 'd', 'a') }
    const graph = { nodes, walls }
    const outlines = computeWallOutlines(graph)
    const src = { graph, outlines, detectedRooms: detectRooms(graph, outlines), openings: {}, blocks: {}, settings: createEmptyDoc().settings }
    const dims = computeAutoAnnotations(src).dims
    expect(dims.filter((d) => d.id.startsWith('auto-room:')).map(spans).sort()).toEqual([[1800], [800]].sort())
    expect(dims.filter((d) => d.id.startsWith('auto-ext:'))).toHaveLength(0)
    expect(dims.map((d) => d.id).sort()).toEqual(['auto-h', 'auto-h-chain', 'auto-v', 'auto-v-chain', ...dims.filter((d) => d.id.startsWith('auto-room:')).map((d) => d.id)].sort())
  })

  it('wall start: distances to the nearest walls', () => {
    const p = plan()
    const len = (cs: { from: { x: number; y: number }; to: { x: number; y: number } }[]) =>
      cs.map((c) => Math.round(Math.hypot(c.to.x - c.from.x, c.to.y - c.from.y))).sort((a, b) => a - b)
    // free space in the left room (clear x 100..2950, y 100..3900): nearest face left (900) and top (700)
    expect(len(wallStartClearance({ x: 1000, y: 800 }, { x: 1000, y: 800 }, p.graph, p.outlines))).toEqual([700, 900])
    // on the top wall at x 1000, cursor on the room side: along its inner face to the left wall and the partition
    const on = wallStartClearance({ x: 1000, y: 0 }, { x: 1000, y: 40 }, p.graph, p.outlines)
    expect(len(on)).toEqual([900, 1950])
    for (const c of on) expect(c.from.y).toBeCloseTo(100.5, 3)
  })

  it('readable angles', () => {
    expect(readableAngle({ x: -1, y: 0 })).toBeCloseTo(0)
    expect(readableAngle({ x: 0, y: 1 })).toBeCloseTo(90)
    expect(readableAngle({ x: 0, y: -1 })).toBeCloseTo(90)
  })
})
