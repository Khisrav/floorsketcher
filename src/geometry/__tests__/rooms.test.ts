import { describe, expect, it } from 'vitest'
import { polygonArea, signedArea } from '../polygon'
import { detectRooms, faceKey } from '../rooms'
import { computeWallOutlines } from '../walls'
import type { WallGraph } from '../walls'
import { GB, gridGraph } from './helpers'

const rooms = (g: WallGraph) => detectRooms(g, computeWallOutlines(g))
const sortedAreas = (g: WallGraph) => rooms(g).map((r) => r.area).sort((a, b) => a - b)

describe('detectRooms', () => {
  it('rectangle of 4 walls: one room with clear area 4700×3700', () => {
    const g = new GB().node('A', 0, 0).node('B', 5000, 0).node('C', 5000, 4000).node('D', 0, 4000).loop(['A', 'B', 'C', 'D'], 300).g
    const r = rooms(g)
    expect(r).toHaveLength(1)
    const room = r[0]!
    expect(room.area).toBeCloseTo(4700 * 3700, 3)
    expect(room.area / 1e6).toBeCloseTo(17.39, 6)
    expect(room.key).toBe('A,B,C,D')
    expect(room.nodeIds).toHaveLength(4)
    expect(polygonArea(room.centerPolygon)).toBeCloseTo(20e6)
    expect(room.innerPolygon).toHaveLength(4)
    for (const p of room.innerPolygon) {
      expect([150, 4850]).toContain(Math.round(p.x))
      expect([150, 3850]).toContain(Math.round(p.y))
    }
    expect(signedArea(room.innerPolygon)).toBeGreaterThan(0)
    expect(room.wallIds.sort()).toEqual(['w1', 'w2', 'w3', 'w4'])
  })

  it('works regardless of wall directions; key is stable', () => {
    const g = new GB()
      .node('A', 0, 0)
      .node('B', 5000, 0)
      .node('C', 5000, 4000)
      .node('D', 0, 4000)
      .wall('B', 'A')
      .wall('B', 'C')
      .wall('D', 'C')
      .wall('A', 'D').g
    const r = rooms(g)
    expect(r).toHaveLength(1)
    expect(r[0]!.key).toBe('A,B,C,D')
    expect(r[0]!.area).toBeCloseTo(4700 * 3700, 3)
  })

  it('faceKey is independent of start and direction', () => {
    const k = faceKey(['c', 'd', 'a', 'b'])
    expect(k).toBe('a,b,c,d')
    expect(faceKey(['b', 'a', 'd', 'c'])).toBe(k)
    expect(faceKey(['d', 'c', 'b', 'a'])).toBe(k)
    // repeated smallest id (dangling walls)
    expect(faceKey(['a', 'x', 'a', 'b', 'c'])).toBe(faceKey(['c', 'b', 'a', 'x', 'a']))
  })

  it('L-shaped room', () => {
    const g = new GB()
      .node('1', 0, 0)
      .node('2', 6000, 0)
      .node('3', 6000, 3000)
      .node('4', 3000, 3000)
      .node('5', 3000, 5000)
      .node('6', 0, 5000)
      .loop(['1', '2', '3', '4', '5', '6'], 300).g
    const r = rooms(g)
    expect(r).toHaveLength(1)
    expect(r[0]!.area).toBeCloseTo(5700 * 2700 + 2700 * 2000, 3)
    expect(r[0]!.innerPolygon).toContainEqual({ x: 2850, y: 2850 })
  })

  it('two rooms sharing a wall (T-junctions)', () => {
    const g = new GB()
      .node('a', 0, 0)
      .node('m', 5000, 0)
      .node('b', 10000, 0)
      .node('c', 10000, 4000)
      .node('n', 5000, 4000)
      .node('d', 0, 4000)
      .loop(['a', 'm', 'b', 'c', 'n', 'd'], 300)
      .wall('m', 'n', 300).g
    const r = rooms(g)
    expect(r).toHaveLength(2)
    for (const room of r) expect(room.area).toBeCloseTo(4700 * 3700, 3)
    expect(r.map((x) => x.key).sort()).toEqual(['a,d,n,m', 'b,c,n,m'])
  })

  it('two rooms sharing a thinner partition', () => {
    const g = new GB()
      .node('a', 0, 0)
      .node('m', 5000, 0)
      .node('b', 10000, 0)
      .node('c', 10000, 4000)
      .node('n', 5000, 4000)
      .node('d', 0, 4000)
      .loop(['a', 'm', 'b', 'c', 'n', 'd'], 300)
      .wall('m', 'n', 100).g
    expect(sortedAreas(g)).toEqual([expect.closeTo(4800 * 3700, 3), expect.closeTo(4800 * 3700, 3)])
  })

  it('X-junction in a box: four rooms', () => {
    const b = new GB()
    const P: Record<string, [number, number]> = {
      a: [0, 0], b: [4000, 0], c: [8000, 0], d: [8000, 4000], e: [8000, 8000], f: [4000, 8000], g: [0, 8000], h: [0, 4000], x: [4000, 4000],
    }
    for (const [id, [x, y]] of Object.entries(P)) b.node(id, x, y)
    b.loop(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 200)
    b.wall('x', 'b', 200).wall('x', 'd', 200).wall('x', 'f', 200).wall('x', 'h', 200)
    const r = rooms(b.g)
    expect(r).toHaveLength(4)
    for (const room of r) expect(room.area).toBeCloseTo(3800 * 3800, 3)
  })

  it('dangling wall attached to a room wall: still one room, footprint subtracted', () => {
    const g = new GB()
      .node('A', 0, 0)
      .node('T', 2500, 0)
      .node('B', 5000, 0)
      .node('C', 5000, 4000)
      .node('D', 0, 4000)
      .node('X', 2500, 2000)
      .loop(['A', 'T', 'B', 'C', 'D'], 300)
      .wall('T', 'X', 100).g
    const r = rooms(g)
    expect(r).toHaveLength(1)
    expect(r[0]!.area).toBeCloseTo(4700 * 3700 - 100 * 1850, 3)
    expect(r[0]!.nodeIds).toContain('X')
  })

  it('dangling chain and free-floating island walls do not break detection', () => {
    const g = new GB()
      .node('A', 0, 0)
      .node('B', 5000, 0)
      .node('C', 5000, 4000)
      .node('D', 0, 4000)
      .loop(['A', 'B', 'C', 'D'], 300)
      // free floating 2-segment wall inside (not connected)
      .node('p', 1000, 1000)
      .node('q', 2000, 1000)
      .node('s', 2000, 2000)
      .wall('p', 'q', 100)
      .wall('q', 's', 100)
      // external dangling wall
      .node('o', 8000, 0)
      .wall('B', 'o', 300).g
    const r = rooms(g)
    expect(r).toHaveLength(1)
    expect(r[0]!.area).toBeCloseTo(4700 * 3700, 3)
  })

  it('island component inside a room is reported as its own room', () => {
    const g = new GB()
      .node('A', 0, 0)
      .node('B', 10000, 0)
      .node('C', 10000, 10000)
      .node('D', 0, 10000)
      .loop(['A', 'B', 'C', 'D'], 200)
      .node('p', 3000, 3000)
      .node('q', 6000, 3000)
      .node('r', 6000, 6000)
      .node('s', 3000, 6000)
      .loop(['p', 'q', 'r', 's'], 200).g
    expect(sortedAreas(g)).toEqual([expect.closeTo(2800 * 2800, 3), expect.closeTo(9800 * 9800, 3)])
  })

  it('discards tiny faces and works with no walls', () => {
    const g = new GB().node('A', 0, 0).node('B', 400, 0).node('C', 400, 400).node('D', 0, 400).loop(['A', 'B', 'C', 'D'], 100).g
    expect(rooms(g)).toHaveLength(0) // 300×300 = 0.09 m²
    expect(rooms({ nodes: {}, walls: {} })).toEqual([])
  })

  it('works without cached join data', () => {
    const g = new GB().node('A', 0, 0).node('B', 5000, 0).node('C', 5000, 4000).node('D', 0, 4000).loop(['A', 'B', 'C', 'D'], 300).g
    expect(detectRooms(g, new Map())).toHaveLength(1)
  })

  it('grid of rooms', () => {
    const g = gridGraph(3, 4000, 200)
    const r = rooms(g)
    expect(r).toHaveLength(9)
    for (const room of r) expect(room.area).toBeCloseTo(3800 * 3800, 3)
    expect(new Set(r.map((x) => x.key)).size).toBe(9)
  })

  it('perf: 25×25 grid (1300 walls) outlines + rooms well under 50 ms', () => {
    const g = gridGraph(25)
    expect(Object.keys(g.walls)).toHaveLength(1300)
    // warm up JIT
    for (let i = 0; i < 3; i++) detectRooms(g, computeWallOutlines(g))
    const runs = 5
    const times: number[] = []
    let r = rooms(g)
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now()
      const out = computeWallOutlines(g)
      r = detectRooms(g, out)
      times.push(performance.now() - t0)
    }
    times.sort((a, b) => a - b)
    expect(r).toHaveLength(625)
    expect(times[Math.floor(runs / 2)]!).toBeLessThan(50)
  })
})
