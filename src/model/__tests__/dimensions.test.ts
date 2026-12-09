import { describe, expect, it } from 'vitest'
import { dimensionGeometry, dimensionKindFor, dimensionLabels, dimensionOffsetFor, dimensionTicks } from '../dimensions'
import { computeAutoDimensions } from '../autodims'
import type { Dimension } from '../types'

const dim = (p: Dimension['points'], kind: Dimension['kind'], offset: number): Dimension => ({ id: 'd', kind, points: p, offset })

describe('dimensions', () => {
  it('horizontal geometry', () => {
    const g = dimensionGeometry(dim([{ x: 0, y: 0 }, { x: 3000, y: 100 }], 'horizontal', 500))
    expect(g.labels).toHaveLength(1)
    expect(g.labels[0].value).toBeCloseTo(3000)
    expect(g.labels[0].at.y).toBeCloseTo(500)
    expect(dimensionTicks(g)).toHaveLength(2)
    expect(dimensionLabels(g, (v) => String(v))[0].at.y).toBeLessThan(500)
  })
  it('kind and offset from cursor', () => {
    const a = { x: 0, y: 0 }, b = { x: 2000, y: 1000 }
    expect(dimensionKindFor(a, b, { x: 1000, y: 1800 })).toBe('horizontal')
    expect(dimensionKindFor(a, b, { x: 2800, y: 500 })).toBe('vertical')
    expect(dimensionKindFor(a, b, { x: 2800, y: 1800 })).toBe('aligned')
    expect(dimensionOffsetFor('horizontal', [a, b], { x: 1000, y: 1800 })).toBeCloseTo(1800)
    expect(dimensionOffsetFor('vertical', [a, b], { x: 2800, y: 500 })).toBeCloseTo(-2800)
  })
  it('auto dimensions', () => {
    const graph = {
      nodes: { a: { id: 'a', x: 0, y: 0 }, b: { id: 'b', x: 4000, y: 0 }, c: { id: 'c', x: 2000, y: 3000 } },
      walls: {},
    }
    const outlines = new Map([
      ['w', { wallId: 'w', polygon: [{ x: -100, y: -100 }, { x: 4100, y: -100 }, { x: 4100, y: 3100 }, { x: -100, y: 3100 }] } as never],
    ])
    const r = computeAutoDimensions(graph, outlines)
    const h = r.find((d) => d.id === 'auto-h')!
    expect(h.points[1].x - h.points[0].x).toBe(4200)
    expect(computeAutoDimensions(graph, new Map())).toEqual([])
  })
})
