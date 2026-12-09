import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../model/types'
import { polygonArea, signedArea } from '../polygon'
import {
  computeWallOutlines,
  findCrossings,
  getWallJoins,
  hitWallOutline,
  hitWallSegment,
  nodeIncidence,
  type WallOutline,
} from '../walls'
import { GB } from './helpers'

const close = (p: Vec2, x: number, y: number, digits = 6) => {
  expect(p.x).toBeCloseTo(x, digits)
  expect(p.y).toBeCloseTo(y, digits)
}
const allFinite = (o: Map<string, WallOutline>) => {
  for (const w of o.values()) for (const p of w.polygon) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
}
const total = (o: Map<string, WallOutline>) => [...o.values()].reduce((s, w) => s + polygonArea(w.polygon), 0)

describe('nodeIncidence', () => {
  it('sorts incident walls by outgoing angle and skips zero-length walls', () => {
    const g = new GB()
      .node('c', 0, 0)
      .node('e', 1000, 0)
      .node('s', 0, 1000)
      .node('w', -1000, 0)
      .node('dup', 0, 0)
      .wall('c', 'e', 200, 'we')
      .wall('s', 'c', 200, 'ws')
      .wall('c', 'w', 200, 'ww')
      .wall('c', 'dup', 200, 'wz').g
    const inc = nodeIncidence(g)
    expect(inc.get('c')!.map((e) => e.wallId)).toEqual(['we', 'ws', 'ww'])
    expect(inc.get('c')!.map((e) => e.other)).toEqual(['e', 's', 'w'])
    expect(inc.get('c')![1]!.angle).toBeCloseTo(Math.PI / 2)
    expect(inc.has('dup')).toBe(false)
  })
})

describe('computeWallOutlines', () => {
  it('free wall has square ends with left = +perp(dir)', () => {
    const g = new GB().node('a', 0, 0).node('b', 1000, 0).wall('a', 'b', 200, 'w').g
    const o = computeWallOutlines(g).get('w')!
    close(o.aLeft, 0, 100)
    close(o.aRight, 0, -100)
    close(o.bLeft, 1000, 100)
    close(o.bRight, 1000, -100)
    expect(o.polygon).toHaveLength(4)
    expect(o.polygon[0]).toBe(o.aLeft)
    expect(polygonArea(o.polygon)).toBeCloseTo(200000)
  })

  it('rectangle corners miter cleanly (no overlap, no gaps)', () => {
    const g = new GB().node('A', 0, 0).node('B', 5000, 0).node('C', 5000, 4000).node('D', 0, 4000).loop(['A', 'B', 'C', 'D'], 300).g
    const out = computeWallOutlines(g)
    allFinite(out)
    // outer 5300×4300 minus inner 4700×3700
    expect(total(out)).toBeCloseTo(5300 * 4300 - 4700 * 3700, 3)
    const ab = out.get('w1')!
    close(ab.aLeft, 150, 150)
    close(ab.aRight, -150, -150)
    close(ab.bLeft, 4850, 150)
    close(ab.bRight, 5150, -150)
  })

  it('L corner with mixed thickness shares miter corners', () => {
    const g = new GB().node('a', 0, 0).node('n', 3000, 0).node('b', 3000, 2000).wall('a', 'n', 300, 'w1').wall('n', 'b', 100, 'w2').g
    const out = computeWallOutlines(g)
    const w1 = out.get('w1')!
    const w2 = out.get('w2')!
    // inner corner: w1 left face (y=150) meets w2 left face (w2 dir (0,1): left = -x, x=2950)
    close(w1.bLeft, 2950, 150)
    close(w1.bRight, 3050, -150)
    expect(w2.aLeft).toEqual(w1.bLeft)
    expect(w2.aRight).toEqual(w1.bRight)
    expect(total(out)).toBeCloseTo(3050 * 300 + 100 * 1850, 3)
  })

  it('collinear split wall: no seam, corners exactly collinear', () => {
    const g = new GB().node('a', 0, 0).node('m', 2000, 0).node('b', 5000, 0).wall('a', 'm', 200, 'w1').wall('m', 'b', 200, 'w2').g
    const out = computeWallOutlines(g)
    const w1 = out.get('w1')!
    const w2 = out.get('w2')!
    expect(w1.polygon).toHaveLength(4)
    expect(w2.polygon).toHaveLength(4)
    expect(w1.bLeft).toEqual({ x: 2000, y: 100 })
    expect(w1.bRight).toEqual({ x: 2000, y: -100 })
    expect(w2.aLeft).toEqual(w1.bLeft)
    expect(w2.aRight).toEqual(w1.bRight)
    for (const p of [w1.aLeft, w1.bLeft, w2.aLeft, w2.bLeft]) expect(p.y).toBe(100)
    for (const p of [w1.aRight, w1.bRight, w2.aRight, w2.bRight]) expect(p.y).toBe(-100)
  })

  it('collinear split with reversed direction and diagonal orientation stays collinear', () => {
    const g = new GB().node('a', 0, 0).node('m', 1000, 1000).node('b', 3000, 3000).wall('a', 'm', 200, 'w1').wall('b', 'm', 200, 'w2').g
    const out = computeWallOutlines(g)
    const w1 = out.get('w1')!
    const w2 = out.get('w2')!
    // w2 runs b->m, so its right side is w1's left side.
    const pts = [w1.aLeft, w1.bLeft, w2.bRight, w2.aRight]
    for (const p of pts) expect(Math.abs(p.y - p.x - 100 * Math.SQRT2)).toBeLessThan(1e-9)
    expect(w2.polygon).toHaveLength(4)
  })

  it('T-junction with mixed thickness: through faces continuous, stem flush on the face', () => {
    const g = new GB()
      .node('l', 0, 0)
      .node('t', 3000, 0)
      .node('r', 6000, 0)
      .node('s', 3000, 2000)
      .wall('l', 't', 300, 'w1')
      .wall('t', 'r', 300, 'w2')
      .wall('t', 's', 100, 'st').g
    const out = computeWallOutlines(g)
    const w1 = out.get('w1')!
    const w2 = out.get('w2')!
    const st = out.get('st')!
    // far face (no stem): continuous
    expect(w1.bRight).toEqual({ x: 3000, y: -150 })
    expect(w2.aRight).toEqual({ x: 3000, y: -150 })
    // stem-side face continuous too (square cut at node)
    expect(w1.bLeft).toEqual({ x: 3000, y: 150 })
    expect(w2.aLeft).toEqual({ x: 3000, y: 150 })
    // stem corners on the through wall face y = 150
    close(st.aLeft, 2950, 150)
    close(st.aRight, 3050, 150)
    expect(st.polygon).toHaveLength(4)
    expect(w1.polygon).toHaveLength(4)
    // exact tiling: no overlap
    expect(total(out)).toBeCloseTo(6000 * 300 + 100 * 1850, 3)
    expect(getWallJoins(out)!.nodes.get('t')!.tee).toBe(true)
  })

  it('X-junction of 4 walls tiles the centre with spokes', () => {
    const g = new GB()
      .node('c', 0, 0)
      .node('e', 2000, 0)
      .node('s', 0, 2000)
      .node('w', -2000, 0)
      .node('n', 0, -2000)
      .wall('c', 'e', 200, 'we')
      .wall('c', 's', 200, 'ws')
      .wall('w', 'c', 200, 'ww')
      .wall('n', 'c', 200, 'wn').g
    const out = computeWallOutlines(g)
    allFinite(out)
    const we = out.get('we')!
    close(we.aLeft, 100, 100)
    close(we.aRight, 100, -100)
    expect(we.polygon).toHaveLength(5) // includes the centre node
    expect(we.polygon).toContainEqual({ x: 0, y: 0 })
    expect(total(out)).toBeCloseTo(4 * 1900 * 200 + 200 * 200, 3)
    for (const o of out.values()) expect(signedArea(o.polygon)).toBeLessThan(0)
  })

  it('Y-junction of 3 walls at 120° has no overlap', () => {
    const b = new GB().node('c', 0, 0)
    const ids = ['p', 'q', 'r']
    ids.forEach((id, k) => {
      const a = (k * 2 * Math.PI) / 3
      b.node(id, Math.cos(a) * 2000, Math.sin(a) * 2000).wall('c', id, 200, `w${id}`)
    })
    const out = computeWallOutlines(b.g)
    allFinite(out)
    // centre: equilateral triangle of the three miter corners (each wall owns node + 2 corners)
    const h = 100
    const xc = h / Math.tan(Math.PI / 3) // corner position along each wall
    expect(total(out)).toBeCloseTo(3 * (200 * (2000 - xc) + h * xc), 3)
  })

  it('sharp angle falls back to a bevel (miter clamped)', () => {
    const g = new GB().node('n', 0, 0).node('a', 3000, 0).node('b', 3000, 300).wall('n', 'a', 200, 'w1').wall('n', 'b', 200, 'w2').g
    const out = computeWallOutlines(g)
    allFinite(out)
    const pts = [...out.get('w1')!.polygon, ...out.get('w2')!.polygon]
    // A miter would put the outer tip ~2000 mm behind the node.
    for (const p of pts) expect(p.x).toBeGreaterThan(-101)
    for (const p of pts) expect(Math.hypot(p.x, p.y) < 4 * 100 + 1e-6 || p.x > 400).toBe(true)
    // w1's outer (right) corner is its square end point
    close(out.get('w1')!.aRight, 0, -100)
  })

  it('sharp V with short walls: inner corner past the wall ends is beveled too', () => {
    const g = new GB().node('n', 0, 0).node('a', 1500, 0).node('b', 1500, 150).wall('n', 'a', 200, 'w1').wall('n', 'b', 200, 'w2').g
    const out = computeWallOutlines(g)
    allFinite(out)
    for (const o of out.values()) for (const p of o.polygon) {
      expect(p.x).toBeGreaterThan(-101)
      expect(p.x).toBeLessThan(1500 + 101)
    }
    // long walls at the same angle keep the true inner corner (~2000 mm along)
    const g2 = new GB().node('n', 0, 0).node('a', 3000, 0).node('b', 3000, 300).wall('n', 'a', 200, 'w1').wall('n', 'b', 200, 'w2').g
    const o2 = computeWallOutlines(g2)
    expect(o2.get('w1')!.aLeft.x).toBeCloseTo(100 / Math.tan(Math.atan2(300, 3000) / 2), 6)
    expect(o2.get('w1')!.aLeft.y).toBeCloseTo(100, 9)
  })

  it('moderate reflex angles still miter', () => {
    const g = new GB().node('n', 0, 0).node('a', 3000, 0).node('b', 0, 3000).wall('n', 'a', 200, 'w1').wall('n', 'b', 200, 'w2').g
    const out = computeWallOutlines(g)
    close(out.get('w1')!.aRight, -100, -100)
  })

  it('robust to zero-length walls, missing nodes, duplicates and overlaps', () => {
    const g = new GB()
      .node('a', 0, 0)
      .node('a2', 0, 0)
      .node('b', 1000, 0)
      .wall('a', 'a2', 200, 'z')
      .wall('a', 'a', 200, 'self')
      .wall('a', 'missing', 200, 'm')
      .wall('a', 'b', 200, 'd1')
      .wall('b', 'a', 200, 'd2')
      .wall('a', 'b', 0, 'thin').g
    const out = computeWallOutlines(g)
    allFinite(out)
    expect(out.has('m')).toBe(false)
    expect(out.get('z')!.polygon).toHaveLength(4)
    expect(out.has('d1') && out.has('d2')).toBe(true)
  })
})

describe('hit testing', () => {
  const g = new GB().node('a', 0, 0).node('b', 4000, 0).node('c', 4000, 3000).wall('a', 'b', 200, 'w1').wall('b', 'c', 200, 'w2').g

  it('hitWallSegment ignores the end portions', () => {
    const h = hitWallSegment(g, { x: 1000, y: 30 }, 50)!
    expect(h.wallId).toBe('w1')
    close(h.point, 1000, 0)
    expect(h.along).toBeCloseTo(1000)
    expect(hitWallSegment(g, { x: 20, y: 0 }, 50)).toBeNull()
    expect(hitWallSegment(g, { x: 1000, y: 80 }, 50)).toBeNull()
  })

  it('hitWallOutline', () => {
    const out = computeWallOutlines(g)
    expect(hitWallOutline(out, { x: 1000, y: 90 })).toBe('w1')
    expect(hitWallOutline(out, { x: 4050, y: 1000 })).toBe('w2')
    expect(hitWallOutline(out, { x: 1000, y: 110 })).toBeNull()
  })
})

describe('findCrossings', () => {
  const g = new GB().node('a', 0, 0).node('b', 4000, 0).node('c', 4000, 3000).wall('a', 'b', 200, 'w1').wall('b', 'c', 200, 'w2').g

  it('X crossing', () => {
    const r = findCrossings(g, { x: 2000, y: -1000 }, { x: 2000, y: 1000 })
    expect(r).toHaveLength(1)
    expect(r[0]!.wallId).toBe('w1')
    expect(r[0]!.t).toBeCloseTo(0.5)
    expect(r[0]!.along).toBeCloseTo(2000)
    close(r[0]!.point, 2000, 0)
  })

  it('T touch at the end point (also with a small numerical gap)', () => {
    const r = findCrossings(g, { x: 2000, y: 2000 }, { x: 2000, y: 0 })
    expect(r).toHaveLength(1)
    expect(r[0]!.t).toBe(1)
    expect(r[0]!.wallId).toBe('w1')
    const r2 = findCrossings(g, { x: 2000, y: 2000 }, { x: 2000, y: 0.4 })
    expect(r2).toHaveLength(1)
    close(r2[0]!.point, 2000, 0)
    // start point on a wall interior is reported too (t = 0)
    const r3 = findCrossings(g, { x: 1000, y: 0 }, { x: 1000, y: 2000 })
    expect(r3.map((h) => [h.wallId, h.t])).toEqual([['w1', 0]])
  })

  it('touching an existing node reports the node id', () => {
    const r = findCrossings(g, { x: 3000, y: -1000 }, { x: 5000, y: 1000 })
    expect(r).toHaveLength(1)
    expect(r[0]!.nodeId).toBe('b')
    expect(r[0]!.wallId).toBeUndefined()
    expect(r[0]!.t).toBeCloseTo(0.5)
  })

  it('ignores nodes at a / b, sorts by t, honours exclusions', () => {
    // starts at node a: ignored; crosses w2
    const r = findCrossings(g, { x: 0, y: 0 }, { x: 5000, y: 1000 })
    expect(r.map((h) => h.wallId ?? h.nodeId)).toEqual(['w2'])
    const r2 = findCrossings(g, { x: 1000, y: -500 }, { x: 5000, y: 1500 })
    expect(r2.map((h) => h.wallId)).toEqual(['w1', 'w2'])
    expect(r2[0]!.t).toBeLessThan(r2[1]!.t)
    expect(findCrossings(g, { x: 1000, y: -500 }, { x: 5000, y: 1500 }, new Set(['w1'])).map((h) => h.wallId)).toEqual(['w2'])
  })

  it('collinear overlap reports covered nodes and endpoints on the wall', () => {
    const r = findCrossings(g, { x: 3000, y: 0 }, { x: 4000, y: 0 })
    expect(r.map((h) => [h.wallId ?? h.nodeId, h.t])).toEqual([['w1', 0]])
    // ends on the far end of w2 (interior point of nothing) after running along it
    const r1 = findCrossings(g, { x: 4000, y: 1000 }, { x: 4000, y: 3000 })
    expect(r1.map((h) => [h.wallId ?? h.nodeId, h.t])).toEqual([['w2', 0]])
    const r2 = findCrossings(g, { x: 2000, y: 0 }, { x: 6000, y: 0 })
    expect(r2.map((h) => h.wallId ?? h.nodeId)).toEqual(['w1', 'b'])
  })
})
