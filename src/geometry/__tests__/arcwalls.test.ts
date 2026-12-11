import { describe, expect, it } from 'vitest'
import { computeWallOutlines, findCrossings, hitWallSegment } from '../walls'
import { detectRooms } from '../rooms'
import { makeArc, arcPoint, intersectPaths, wallPath, subArcSagitta, sagittaToward, arcClosest } from '../arc'
import { polygonArea, pointInPolygon } from '../polygon'
import type { Wall, WallNode } from '../../model/types'

const N = (id: string, x: number, y: number): WallNode => ({ id, x, y })
const W = (id: string, a: string, b: string, extra: Partial<Wall> = {}): Wall => ({ id, a, b, thickness: 200, type: 'exterior', ...extra })

/** 4000 x 3000 box whose top wall (a -> b, +x) bows outwards (up, -y) by `s` mm. */
function box(s: number) {
  const nodes = { a: N('a', 0, 0), b: N('b', 4000, 0), c: N('c', 4000, 3000), d: N('d', 0, 3000) }
  // left of a -> b (+x) is +y (into the box), so outward is a negative sagitta
  const walls = { t: W('t', 'a', 'b', { sagitta: -s }), r: W('r', 'b', 'c'), bo: W('bo', 'c', 'd'), l: W('l', 'd', 'a') }
  return { nodes, walls }
}

describe('arc math', () => {
  it('arc through the sagitta point, radius and length', () => {
    const arc = makeArc({ x: 0, y: 0 }, { x: 4000, y: 0 }, -500)!
    // R = c²/(8s) + s/2
    expect(arc.radius).toBeCloseTo(4000 ** 2 / 4000 + 250)
    const mid = arcPoint(arc, 0.5)
    expect(mid.x).toBeCloseTo(2000)
    expect(mid.y).toBeCloseTo(-500)
    // semicircle cap
    const semi = makeArc({ x: 0, y: 0 }, { x: 4000, y: 0 }, 9999)!
    expect(semi.radius).toBeCloseTo(2000)
    expect(semi.length).toBeCloseTo(Math.PI * 2000)
  })
  it('sub-arc sagittas, sagitta toward a point, closest point', () => {
    const arc = makeArc({ x: 0, y: 0 }, { x: 4000, y: 0 }, 2000)!
    // half of a semicircle is a quarter circle: s = R(1 - cos 45°)
    expect(subArcSagitta(arc, 0, 0.5)).toBeCloseTo(2000 * (1 - Math.cos(Math.PI / 4)))
    expect(sagittaToward({ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 2000, y: 700 })).toBeCloseTo(700)
    const c = arcClosest(arc, { x: 2000, y: 2500 })
    expect(c.point.y).toBeCloseTo(2000)
    expect(c.along).toBeCloseTo(arc.length / 2)
  })
  it('segment / arc intersections', () => {
    const arc = wallPath({ x: 0, y: 0 }, { x: 4000, y: 0 }, -500)
    const hits = intersectPaths(wallPath({ x: 2000, y: -1000 }, { x: 2000, y: 1000 }), arc)
    expect(hits).toHaveLength(1)
    expect(hits[0].point.y).toBeCloseTo(-500)
  })
})

describe('curved walls', () => {
  it('outline follows the arc on both faces and joins its neighbours', () => {
    const g = box(500)
    const o = computeWallOutlines(g).get('t')!
    expect(o.arc).toBeTruthy()
    expect(o.polygon.length).toBeGreaterThan(10)
    // the outline covers the arc midpoint, not the chord
    expect(pointInPolygon({ x: 2000, y: -500 }, o.polygon)).toBe(true)
    expect(pointInPolygon({ x: 2000, y: 0 }, o.polygon)).toBe(false)
    // corners stay attached to the side walls
    const r = computeWallOutlines(g).get('r')!
    expect(Math.hypot(o.bLeft.x - r.aLeft.x, o.bLeft.y - r.aLeft.y) < 1 || Math.hypot(o.bLeft.x - r.aRight.x, o.bLeft.y - r.aRight.y) < 1).toBe(true)
  })

  it('the room includes the bulge, and keeps its key', () => {
    const straight = box(0)
    const curved = box(500)
    const r0 = detectRooms(straight, computeWallOutlines(straight))
    const r1 = detectRooms(curved, computeWallOutlines(curved))
    expect(r1).toHaveLength(1)
    expect(r1[0].key).toBe(r0[0].key)
    // circular segment area added on the inner face (radius of the inner face = R - 100... roughly)
    expect(r1[0].area).toBeGreaterThan(r0[0].area + 0.6 * (2 / 3) * 3800 * 500)
    expect(pointInPolygon({ x: 2000, y: -300 }, r1[0].innerPolygon)).toBe(true)
  })

  it('a straight and a curved wall between the same nodes make a room of their own', () => {
    const nodes = { a: N('a', 0, 0), b: N('b', 4000, 0) }
    const walls = { s: W('s', 'a', 'b'), c: W('c', 'a', 'b', { sagitta: 1500 }) }
    const g = { nodes, walls }
    const rooms = detectRooms(g, computeWallOutlines(g))
    expect(rooms).toHaveLength(1)
    // half-disc-ish: between 0 and the segment area of the centre line
    expect(rooms[0].area).toBeGreaterThan(3e6)
    expect(rooms[0].area).toBeLessThan(polygonArea(rooms[0].centerPolygon))
  })

  it('a circle split by a straight wall: two rooms with different keys', () => {
    const nodes = { a: N('a', 0, 0), b: N('b', 4000, 0) }
    const walls = { s: W('s', 'a', 'b'), u: W('u', 'a', 'b', { sagitta: 2000 }), v: W('v', 'b', 'a', { sagitta: 2000 }) }
    const g = { nodes, walls }
    const rooms = detectRooms(g, computeWallOutlines(g))
    expect(rooms).toHaveLength(2)
    expect(rooms[0].key).not.toBe(rooms[1].key)
  })

  it('crossings and hits along arcs', () => {
    const g = box(500)
    // a vertical line through the box crosses the curved top at y = -500 (and the bottom)
    const x = findCrossings(g, { x: 2000, y: -1500 }, { x: 2000, y: 1500 })
    expect(x.find((c) => c.wallId === 't')!.point.y).toBeCloseTo(-500)
    // an arc probe from (0, -1000) to (4000, -1000) sagging down to y = 0 crosses the curved top twice
    const y = findCrossings(g, { x: 0, y: -1000 }, { x: 4000, y: -1000 }, new Set(['l', 'r']), 1000)
    expect(y.filter((c) => c.wallId === 't')).toHaveLength(2)
    const h = hitWallSegment(g, { x: 2000, y: -480 }, 50)
    expect(h?.wallId).toBe('t')
    expect(h!.along).toBeGreaterThan(2000) // arc length to the middle > half the chord
  })
})
