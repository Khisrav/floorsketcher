import { describe, expect, it } from 'vitest'
import { labelPoint, pointInPolygon, polygonArea, polygonBounds, polygonCentroid, signedArea } from '../polygon'

const sq = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
]

describe('polygon', () => {
  it('signedArea is positive for screen-clockwise (y-down) order', () => {
    expect(signedArea(sq)).toBe(100)
    expect(signedArea([...sq].reverse())).toBe(-100)
    expect(polygonArea([...sq].reverse())).toBe(100)
    expect(signedArea(sq.slice(0, 2))).toBe(0)
  })

  it('centroid of rectangle and L shape', () => {
    expect(polygonCentroid(sq)).toEqual({ x: 5, y: 5 })
    const L = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ]
    expect(polygonArea(L)).toBe(300)
    const c = polygonCentroid(L)
    // (200*(10,5) + 100*(5,15)) / 300
    expect(c.x).toBeCloseTo(25 / 3, 9)
    expect(c.y).toBeCloseTo(25 / 3, 9)
  })

  it('centroid falls back to vertex average for degenerate polygons', () => {
    expect(polygonCentroid([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 8, y: 0 }])).toEqual({ x: 4, y: 0 })
    expect(polygonCentroid([])).toEqual({ x: 0, y: 0 })
  })

  it('large coordinates keep centroid precise', () => {
    const off = sq.map((p) => ({ x: p.x * 1000 + 1e7, y: p.y * 1000 + 1e7 }))
    const c = polygonCentroid(off)
    expect(c.x).toBeCloseTo(1e7 + 5000, 6)
    expect(c.y).toBeCloseTo(1e7 + 5000, 6)
  })

  it('pointInPolygon', () => {
    expect(pointInPolygon({ x: 5, y: 5 }, sq)).toBe(true)
    expect(pointInPolygon({ x: 15, y: 5 }, sq)).toBe(false)
    expect(pointInPolygon({ x: -1, y: 5 }, sq)).toBe(false)
    const L = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ]
    expect(pointInPolygon({ x: 15, y: 15 }, L)).toBe(false)
    expect(pointInPolygon({ x: 5, y: 15 }, L)).toBe(true)
    expect(pointInPolygon({ x: 5, y: 5 }, [])).toBe(false)
  })

  it('bounds', () => {
    expect(polygonBounds(sq)).toEqual({ minX: 0, minY: 0, maxX: 10, maxY: 10 })
  })

  it('labelPoint uses centroid when inside, otherwise an interior point', () => {
    expect(labelPoint(sq)).toEqual({ x: 5, y: 5 })
    // U shape: centroid lies in the notch (outside).
    const U = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 30 },
      { x: 20, y: 30 },
      { x: 20, y: 5 },
      { x: 10, y: 5 },
      { x: 10, y: 30 },
      { x: 0, y: 30 },
    ]
    expect(pointInPolygon(polygonCentroid(U), U)).toBe(false)
    const lp = labelPoint(U)
    expect(pointInPolygon(lp, U)).toBe(true)
  })
})
