import { describe, expect, it } from 'vitest'
import { constrainAngle, snapPoint, type SnapInput, type SnapOptions } from '../snap'
import { GB, gridGraph } from './helpers'

const all: SnapOptions = { grid: true, endpoints: true, midpoints: true, intersections: true, perpendicular: true, onWall: true }

// Square room plus a diagonal wall crossing the top-right area (non-planar on purpose for intersection snap).
const g = new GB()
  .node('A', 0, 0)
  .node('B', 4000, 0)
  .node('C', 4000, 4000)
  .node('D', 0, 4000)
  .loop(['A', 'B', 'C', 'D'], 200)
  .node('P', 3000, -1000)
  .node('Q', 5000, 1000)
  .wall('P', 'Q', 100, 'diag').g

const snap = (p: { x: number; y: number }, extra: Partial<SnapInput> = {}) =>
  snapPoint({ p, graph: g, tolerance: 100, gridStep: 250, options: all, ...extra })

describe('snapPoint', () => {
  it('endpoint wins over everything', () => {
    const r = snap({ x: 40, y: -30 })
    expect(r.kind).toBe('endpoint')
    expect(r.nodeId).toBe('A')
    expect(r.point).toEqual({ x: 0, y: 0 })
  })

  it('intersection of wall centre lines', () => {
    // two walls crossing without a shared node
    const g2 = new GB().node('a', 0, 0).node('b', 2000, 2000).node('c', 0, 2000).node('d', 2000, 0).wall('a', 'b', 100, 'w1').wall('c', 'd', 100, 'w2').g
    const r = snapPoint({ p: { x: 1050, y: 980 }, graph: g2, tolerance: 100, gridStep: 250, options: all })
    expect(r.kind).toBe('intersection')
    expect(r.point.x).toBeCloseTo(1000)
    expect(r.point.y).toBeCloseTo(1000)
  })

  it('midpoint beats onwall', () => {
    const r = snap({ x: 2060, y: 40 })
    expect(r.kind).toBe('midpoint')
    expect(r.point).toEqual({ x: 2000, y: 0 })
    expect(r.wallId).toBe('w1')
    expect(r.along).toBe(2000)
  })

  it('onwall when away from special points', () => {
    const r = snap({ x: 1234, y: 60 })
    expect(r.kind).toBe('onwall')
    expect(r.point).toEqual({ x: 1234, y: 0 })
    expect(r.along).toBeCloseTo(1234)
  })

  it('perpendicular foot from `from` beats onwall', () => {
    const r = snap({ x: 1270, y: 40 }, { from: { x: 1300, y: 2000 } })
    expect(r.kind).toBe('perpendicular')
    expect(r.point).toEqual({ x: 1300, y: 0 })
    expect(r.guide).toEqual({ a: { x: 1300, y: 2000 }, b: { x: 1300, y: 0 } })
  })

  it('grid when nothing else is near, none when grid is off', () => {
    const r = snap({ x: 1080, y: 1890 })
    expect(r.kind).toBe('grid')
    expect(r.point).toEqual({ x: 1000, y: 2000 })
    const n = snap({ x: 1080, y: 1890 }, { options: { ...all, grid: false } })
    expect(n.kind).toBe('none')
    expect(n.point).toEqual({ x: 1080, y: 1890 })
  })

  it('respects disabled options', () => {
    // without endpoints the corner is still found as the crossing of the two walls' centre lines
    const r = snap({ x: 40, y: -30 }, { options: { ...all, endpoints: false } })
    expect(r.kind).toBe('intersection')
    expect(r.point.x).toBeCloseTo(0)
    expect(r.point.y).toBeCloseTo(0)
    const r2 = snap({ x: 40, y: -30 }, { options: { ...all, endpoints: false, intersections: false, midpoints: false } })
    expect(r2.kind).toBe('onwall')
    const m = snap({ x: 2060, y: 40 }, { options: { ...all, midpoints: false } })
    expect(m.kind).toBe('onwall')
  })

  it('exclusions: excluded nodes and their walls are ignored', () => {
    const r = snap({ x: 40, y: -30 }, { excludeNodes: new Set(['A']) })
    // walls w1 (A-B) and w4 (D-A) are ignored too -> grid
    expect(r.kind).toBe('grid')
    const w = snap({ x: 1234, y: 60 }, { excludeWalls: new Set(['w1']) })
    expect(w.kind).toBe('grid')
  })

  it('angle lock at 45° projects onto the ray and grid-snaps the length', () => {
    const from = { x: 1000, y: 1000 }
    const r = snap({ x: 1000 + 700, y: 1000 + 650 }, { from, angleLock: true, options: { ...all, grid: true } })
    expect(r.kind).toBe('angle')
    // projected length = (700+650)/√2 ≈ 954.6 → 1000
    expect(r.point.x).toBeCloseTo(1000 + 1000 / Math.SQRT2, 6)
    expect(r.point.y).toBeCloseTo(1000 + 1000 / Math.SQRT2, 6)
    expect(r.guide!.a).toEqual(from)
    const nogrid = snap({ x: 1700, y: 1650 }, { from, angleLock: true, options: { ...all, grid: false } })
    expect(nogrid.point.x).toBeCloseTo(1000 + 675, 6)
    expect(nogrid.point.y).toBeCloseTo(1000 + 675, 6)
  })

  it('angle lock: horizontal ray stays exactly horizontal', () => {
    const r = snap({ x: 2111, y: 1100 }, { from: { x: 1000, y: 1000 }, angleLock: true, options: { ...all, grid: false } })
    expect(r.kind).toBe('angle')
    expect(r.point).toEqual({ x: 2111, y: 1000 })
  })

  it('angle lock: object snaps on the ray still win (onwall = ray ∩ wall)', () => {
    const from = { x: 1000, y: 1000 }
    // ray towards 45° up-right (y-down: -45°) hits wall A-B (y=0) at x=2000 → that is the midpoint
    const r = snap({ x: 1990, y: 30 }, { from, angleLock: true })
    expect(r.kind).toBe('midpoint')
    expect(r.point).toEqual({ x: 2000, y: 0 })
    // 45° ray from (500,1000) hits y=0 at x=1500 → onwall exactly on the ray
    const r2 = snap({ x: 1490, y: 30 }, { from: { x: 500, y: 1000 }, angleLock: true })
    expect(r2.kind).toBe('onwall')
    expect(r2.point.x).toBeCloseTo(1500, 9)
    expect(r2.point.y).toBeCloseTo(0, 9)
    // straight up ray: the wall crossing is also the perpendicular foot (higher priority)
    const r2b = snap({ x: 1040, y: 60 }, { from, angleLock: true })
    expect(r2b.kind).toBe('perpendicular')
    expect(r2b.point).toEqual({ x: 1000, y: 0 })
    // endpoint on the ray
    const r3 = snap({ x: 20, y: 10 }, { from, angleLock: true })
    expect(r3.kind).toBe('endpoint')
    expect(r3.nodeId).toBe('A')
  })

  it('is fast with many walls', () => {
    const big = gridGraph(25)
    const t0 = performance.now()
    for (let i = 0; i < 200; i++) snapPoint({ p: { x: 1234 + i, y: 5678 }, graph: big, tolerance: 100, gridStep: 100, options: all, from: { x: 0, y: 0 } })
    expect((performance.now() - t0) / 200).toBeLessThan(2)
  })
})

describe('constrainAngle', () => {
  it('snaps direction to multiples of 45° by default', () => {
    const p = constrainAngle({ x: 0, y: 0 }, { x: 1000, y: 100 })
    expect(p).toEqual({ x: 1000, y: 0 })
    const q = constrainAngle({ x: 0, y: 0 }, { x: 1000, y: 900 })
    expect(q.x).toBeCloseTo(950)
    expect(q.y).toBeCloseTo(950)
    const r = constrainAngle({ x: 10, y: 10 }, { x: 0, y: 500 }, 90)
    expect(r).toEqual({ x: 10, y: 500 })
    expect(constrainAngle({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual({ x: 5, y: 5 })
  })
})
