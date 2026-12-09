import { describe, expect, it } from 'vitest'
import { openingSymbol, overlapsOpening, resolveOffset, snapOffset, clampOffset } from '../openings'
import type { Opening } from '../types'

const g = {
  nodes: { n1: { id: 'n1', x: 0, y: 0 }, n2: { id: 'n2', x: 4000, y: 0 } },
  walls: { w: { id: 'w', a: 'n1', b: 'n2', thickness: 200, type: 'interior' as const } },
}
const op = (id: string, offset: number, width = 900, extra: Partial<Opening> = {}): Opening => ({
  id, kind: 'door', wallId: 'w', offset, width, hinge: 'start', side: 1, ...extra,
})

describe('openings', () => {
  it('door symbol: leaf perpendicular on swing side, 90 degree arc', () => {
    const s = openingSymbol(g, op('a', 2000))!
    const leaf = s.lines[2]
    expect(leaf.a).toEqual({ x: 1550, y: 0 })
    expect(leaf.b.x).toBeCloseTo(1550)
    expect(leaf.b.y).toBeCloseTo(900) // left of +x in y-down = +y
    expect(s.arcs).toHaveLength(1)
    expect(Math.abs(s.arcs[0].end - s.arcs[0].start)).toBeCloseTo(Math.PI / 2)
  })
  it('window symbol has no arcs and 6 lines', () => {
    const s = openingSymbol(g, op('a', 2000, 1200, { kind: 'window' }))!
    expect(s.arcs).toHaveLength(0)
    expect(s.lines).toHaveLength(6)
  })
  it('overlap and nudge', () => {
    const all = { a: op('a', 2000) }
    expect(overlapsOpening(all, 'w', 2500, 900, 4000)).toBe(true)
    expect(overlapsOpening(all, 'w', 2900, 900, 4000)).toBe(false)
    expect(resolveOffset(all, 'w', 2300, 900, 4000)).toBe(2900)
    expect(resolveOffset(all, 'w', 2300, 900, 4000, undefined, 100)).toBeNull()
  })
  it('snap and clamp', () => {
    expect(snapOffset(2030, 4000, 50)).toBe(2000)
    expect(snapOffset(1234, 4000, 50)).toBe(1230)
    expect(clampOffset(10, 900, 4000)).toBe(450)
    expect(openingSymbol(g, op('x', 4000))!.cut).toHaveLength(4)
  })
})
