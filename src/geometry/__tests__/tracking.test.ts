import { describe, expect, it } from 'vitest'
import { snapPoint, type SnapInput, type SnapOptions } from '../snap'
import type { WallGraph } from '../walls'

// Rectangle of walls: corners (0,0) (6000,0) (6000,4000) (0,4000)
function rectGraph(): WallGraph {
  const nodes = {
    a: { id: 'a', x: 0, y: 0 },
    b: { id: 'b', x: 6000, y: 0 },
    c: { id: 'c', x: 6000, y: 4000 },
    d: { id: 'd', x: 0, y: 4000 },
  }
  const w = (id: string, a: string, b: string) => ({ id, a, b, thickness: 200, type: 'interior' as const })
  return { nodes, walls: { ab: w('ab', 'a', 'b'), bc: w('bc', 'b', 'c'), cd: w('cd', 'c', 'd'), da: w('da', 'd', 'a') } }
}

const ALL: SnapOptions = { grid: true, endpoints: true, midpoints: true, intersections: true, perpendicular: true, onWall: true, tracking: true }

function snap(p: { x: number; y: number }, extra: Partial<SnapInput> = {}) {
  return snapPoint({ p, graph: rectGraph(), tolerance: 50, gridStep: 100, options: ALL, ...extra })
}

describe('tracking guides', () => {
  it('aligns vertically with a wall endpoint (x locked, y grid-snapped)', () => {
    const r = snap({ x: 6030, y: 7012 })
    expect(r.kind).toBe('tracking')
    expect(r.point).toEqual({ x: 6000, y: 7000 })
    expect(r.tracks).toHaveLength(1)
    expect(r.tracks![0].axis).toBe('v')
    // source is the nearest endpoint on that line (c at y=4000, not b at y=0)
    expect(r.tracks![0].from).toEqual({ x: 6000, y: 4000 })
  })

  it('aligns horizontally', () => {
    const r = snap({ x: 9013, y: -40 })
    expect(r.kind).toBe('tracking')
    expect(r.point).toEqual({ x: 9000, y: 0 })
    expect(r.tracks![0].axis).toBe('h')
  })

  it('snaps to the crossing of a horizontal and a vertical guide', () => {
    // lines x=6000 (from b/c) and y=... — add a lone point to provide y=5500
    const r = snap({ x: 6020, y: 5530 }, { trackPoints: [{ x: 9000, y: 5500 }] })
    expect(r.kind).toBe('tracking')
    expect(r.point).toEqual({ x: 6000, y: 5500 })
    expect(r.tracks).toHaveLength(2)
  })

  it('a tracking line crossing a wall snaps onto that wall', () => {
    // extra point at x=2500 above the room; cursor near the top wall at x≈2520
    const r = snap({ x: 2520, y: 30 }, { trackPoints: [{ x: 2500, y: -3000 }] })
    expect(r.kind).toBe('tracking')
    expect(r.point).toEqual({ x: 2500, y: 0 })
    expect(r.wallId).toBe('ab')
  })

  it('object snaps keep priority over tracking', () => {
    expect(snap({ x: 6010, y: 10 }).kind).toBe('endpoint')
    expect(snap({ x: 3010, y: 20 }).kind).toBe('midpoint')
  })

  it('tracks from the segment start point', () => {
    const r = snap({ x: 9020, y: 8000 }, { from: { x: 9000, y: 6000 }, graph: { nodes: {}, walls: {} } })
    expect(r.kind).toBe('tracking')
    expect(r.point.x).toBe(9000)
  })

  it('angle lock stops where the ray meets a tracking line', () => {
    // from (0,6000) drawing right (Shift), stop when aligned with x=6000 corner
    const r = snap({ x: 6040, y: 6100 }, { from: { x: 0, y: 6000 }, angleLock: true })
    expect(r.kind).toBe('tracking')
    expect(r.point).toEqual({ x: 6000, y: 6000 })
  })

  it('ignores excluded nodes and endpoints outside the tracking radius', () => {
    expect(snap({ x: 6030, y: 7012 }, { excludeNodes: new Set(['b', 'c']) }).kind).toBe('grid')
    expect(snap({ x: 6030, y: 7012 }, { trackRadius: 1000 }).kind).toBe('grid')
  })

  it('does nothing when tracking is off', () => {
    expect(snap({ x: 6030, y: 7012 }, { options: { ...ALL, tracking: false } }).kind).toBe('grid')
  })

  it('stays fast with many endpoints', () => {
    const nodes: WallGraph['nodes'] = {}
    for (let i = 0; i < 2000; i++) nodes['n' + i] = { id: 'n' + i, x: (i % 50) * 4000, y: Math.floor(i / 50) * 4000 }
    const g: WallGraph = { nodes, walls: {} }
    const t0 = performance.now()
    for (let k = 0; k < 200; k++) snapPoint({ p: { x: 81234 + k, y: 77777 }, graph: g, tolerance: 50, gridStep: 100, options: ALL })
    expect((performance.now() - t0) / 200).toBeLessThan(1) // ms per snap
  })
})
