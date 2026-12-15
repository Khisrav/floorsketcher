import { describe, expect, it } from 'vitest'
import { planTotals, roomQuantities } from '../quantities'
import { roomLabel, autoRoomName } from '../rooms'
import { computeWallOutlines } from '../../geometry/walls'
import { detectPlanRooms } from '../../geometry/rooms'
import { hatchSegments } from '../../geometry/polygon'
import type { Block, Opening, Wall, WallNode } from '../types'

/** 6000 x 4000 box of 200 mm walls split at x = 3000 by a 100 mm partition with a door; a window in the bottom-left wall. */
function plan(partition: Partial<Wall> = {}) {
  const N = (id: string, x: number, y: number): WallNode => ({ id, x, y })
  const nodes: Record<string, WallNode> = {
    a: N('a', 0, 0), m: N('m', 3000, 0), b: N('b', 6000, 0),
    c: N('c', 6000, 4000), n: N('n', 3000, 4000), d: N('d', 0, 4000),
  }
  const W = (id: string, a: string, b: string, thickness = 200, type: Wall['type'] = 'exterior'): Wall => ({ id, a, b, thickness, type })
  const walls: Record<string, Wall> = {
    w1: W('w1', 'a', 'm'), w2: W('w2', 'm', 'b'), w3: W('w3', 'b', 'c'), w4: W('w4', 'c', 'n'),
    w5: W('w5', 'n', 'd'), w6: W('w6', 'd', 'a'), p: { ...W('p', 'm', 'n', 100, 'partition'), ...partition },
  }
  const openings: Record<string, Opening> = {
    win: { id: 'win', kind: 'window', wallId: 'w5', offset: 1500, width: 1200, hinge: 'start', side: 1 },
    door: { id: 'door', kind: 'door', wallId: 'p', offset: 2000, width: 900, hinge: 'start', side: 1 },
    // niches do not change the wall area
    nic: { id: 'nic', kind: 'niche', wallId: 'w6', offset: 2000, width: 600, hinge: 'start', side: -1 },
  }
  const blocks: Record<string, Block> = {
    col: { id: 'col', kind: 'column', x: 500, y: 500, width: 400, depth: 400, rotation: 0, mirrored: false },
    box: { id: 'box', kind: 'box', x: 2700, y: 3700, width: 300, depth: 300, rotation: 0, mirrored: false },
    bed: { id: 'bed', kind: 'bed', x: 1500, y: 2000, width: 1600, depth: 2000, rotation: 0, mirrored: false },
  }
  const graph = { nodes, walls }
  const outlines = computeWallOutlines(graph)
  return { graph, outlines, rooms: detectPlanRooms(graph, outlines), openings, blocks }
}

describe('room quantities', () => {
  it('floor, ceiling and wall areas net of openings, skirting', () => {
    const p = plan()
    const left = p.rooms.find((r) => r.innerPolygon.every((q) => q.x < 3000))!
    const q = roomQuantities(left.innerPolygon, 2700, p.graph, p.openings, p.blocks)
    // clear 2850 x 3800
    expect(q.perimeter).toBeCloseTo(13300)
    // minus the column (0.16 m²); the 1 m box is not subtracted unless switched on (spec 7.2); the bed never
    expect(q.floor).toBeCloseTo(2850 * 3800 - 160000)
    const boxId = Object.keys(p.blocks).find((k) => p.blocks[k].kind === 'box')!
    const withBox = { ...p.blocks, [boxId]: { ...p.blocks[boxId], deduct: true } }
    expect(roomQuantities(left.innerPolygon, 2700, p.graph, p.openings, withBox).floor).toBeCloseTo(2850 * 3800 - 160000 - 90000)
    const noColumn = Object.fromEntries(Object.entries(p.blocks).map(([k, v]) => [k, v.kind === 'column' ? { ...v, deduct: false } : v]))
    expect(roomQuantities(left.innerPolygon, 2700, p.graph, p.openings, noColumn).floor).toBeCloseTo(2850 * 3800)
    // the 1 m box stops short of the ceiling
    expect(q.ceiling).toBeCloseTo(2850 * 3800 - 160000)
    expect(q.doors).toBe(1)
    expect(q.windows).toBe(1)
    expect(q.openings).toBeCloseTo(1200 * 1500 + 900 * 2100)
    expect(q.wallGross).toBeCloseTo(13300 * 2700)
    expect(q.wallNet).toBeCloseTo(13300 * 2700 - 1200 * 1500 - 900 * 2100)
    expect(q.skirting).toBeCloseTo(13300 - 900)
    // the right room only sees the door
    const right = p.rooms.find((r) => r.innerPolygon.every((q) => q.x > 3000))!
    const qr = roomQuantities(right.innerPolygon, 2700, p.graph, p.openings, p.blocks)
    expect([qr.doors, qr.windows]).toEqual([1, 0])
  })

  it('walls to demolish do not bound rooms', () => {
    expect(plan().rooms).toHaveLength(2)
    const merged = plan({ status: 'demolish' }).rooms
    expect(merged).toHaveLength(1)
    expect(merged[0].area).toBeCloseTo(5800 * 3800)
  })

  it('totals: balconies and loggias at reduced factors, zones left out', () => {
    const t = planTotals([
      { type: 'room', area: 20e6 },
      { type: 'balcony', area: 4e6 },
      { type: 'loggia', area: 6e6 },
      { type: 'zone', area: 5e6 },
    ])
    expect(t.rooms).toBe(20e6)
    expect(t.outdoor).toBe(10e6)
    expect(t.counted).toBeCloseTo(20e6 + 0.3 * 4e6 + 0.5 * 6e6)
  })

  it('room label: height and floor level; unnamed balconies use their type', () => {
    expect(roomLabel('Bath', 4e6, { value: 2700, units: 'mm' }, { value: -20, units: 'mm' }).height).toBe('H=2700  FL −20')
    expect(roomLabel('Podium', 4e6, undefined, { value: 150, units: 'mm' }).height).toBe('FL +150')
    expect(roomLabel('Room', 4e6, undefined, { value: 0, units: 'mm' }).height).toBe('')
    expect(autoRoomName('k', ['k'], { k: { name: '', type: 'loggia' } })).toBe('Loggia')
  })
})

describe('hatching', () => {
  it('clips parallel lines to the polygon', () => {
    const sq = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }]
    // angle 0 = vertical lines (x = const) every 100 mm; of the two lines on the edges only one counts
    const v = hatchSegments(sq, 100, 0)
    expect(v).toHaveLength(10)
    for (const l of v) expect(Math.abs(l.b.y - l.a.y)).toBeCloseTo(1000)
    // 45°: total hatched length = area / spacing
    const d = hatchSegments(sq, 50, 45)
    const len = d.reduce((s, l) => s + Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y), 0)
    expect(len).toBeGreaterThan(1e6 / 50 * 0.95)
    expect(len).toBeLessThan(1e6 / 50 * 1.05)
    // a U shape: lines crossing the notch are split in two
    const u = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }, { x: 200, y: 300 }, { x: 200, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 300 }, { x: 0, y: 300 }]
    const h2 = hatchSegments(u, 200, 90) // horizontal lines at y = 0 and 200
    expect(h2.filter((l) => Math.abs(l.a.y - 200) < 1e-6)).toHaveLength(2)
  })
})
