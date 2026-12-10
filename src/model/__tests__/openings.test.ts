import { describe, expect, it } from 'vitest'
import { openingSymbol, overlapsOpening, resolveOffset, snapOffset, clampOffset, openingFaceCorners, windowFrameDepth } from '../openings'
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
  it('window symbol: end ticks, frame with glazing, outside face', () => {
    const s = openingSymbol(g, op('a', 2000, 1200, { kind: 'window' }))!
    expect(s.arcs).toHaveLength(0)
    // 4 jamb pieces, 2 frame faces, 1 glazing line, outside face, inside face
    expect(s.lines).toHaveLength(9)
    // frame centred in the wall when no reveal is set
    const across = s.lines.filter((l) => Math.abs(l.a.y - l.b.y) < 1e-9 && Math.abs(l.b.x - l.a.x - 1200) < 1e-6).map((l) => l.a.y)
    const F = windowFrameDepth(200)
    expect(across).toEqual(expect.arrayContaining([F / 2, -F / 2, 0, 100, -100].map((v) => expect.closeTo(v))))
  })
  it('window frame at the reveal depth from the room side, splayed reveals and a sill board', () => {
    // side 1 = room on +y; reveal 60 from the room face (y = 100) puts the frame's room face at y = 40
    const s = openingSymbol(g, op('a', 2000, 1200, { kind: 'window', reveal: 60, revealAngle: 45, sillDepth: 50 }))!
    expect(s.lines.some((l) => Math.abs(l.a.y - 40) < 1e-6 && Math.abs(l.b.y - 40) < 1e-6)).toBe(true)
    // splay: the cut widens by tan(45°) * 60 on each side at the room face
    const xs = s.cut.filter((p) => Math.abs(p.y - 100) < 1e-6).map((p) => p.x).sort((a, b) => a - b)
    expect(xs[0]).toBeCloseTo(1400 - 60)
    expect(xs[1]).toBeCloseTo(2600 + 60)
    // sill board reaches 50 mm into the room
    expect(Math.max(...s.lines.flatMap((l) => [l.a.y, l.b.y]))).toBeCloseTo(150)
  })
  it('door styles', () => {
    const sym = (style: Opening['style'], width = 900) => openingSymbol(g, op('a', 2000, width, { style }))!
    expect(sym('double', 1400).arcs).toHaveLength(2)
    expect(sym('double', 1400).arcs.every((a) => Math.abs(a.radius - 700) < 1e-6)).toBe(true)
    expect(sym('doorway').arcs).toHaveLength(0)
    expect(sym('doorway').lines).toHaveLength(2)
    expect(sym('sliding').arcs).toHaveLength(0)
    // the sliding leaf runs in front of the wall face on the track side
    expect(Math.min(...sym('sliding').lines.slice(2).flatMap((l) => [l.a.y, l.b.y]))).toBeGreaterThan(100)
    // the pocket reaches into the wall past the hinge jamb (x 1550)
    expect(Math.min(...sym('pocket').lines.flatMap((l) => [l.a.x, l.b.x]))).toBeCloseTo(1550 - 900)
    expect(sym('bifold').lines).toHaveLength(6)
    expect(sym('balcony').arcs).toHaveLength(1)
  })
  it('niche: cut only into its own face, to its depth', () => {
    const n = op('a', 2000, 600, { kind: 'niche', side: -1, depth: 120 })
    const s = openingSymbol(g, n)!
    const ys = s.cut.map((p) => p.y).sort((a, b) => a - b)
    expect(ys[0]).toBeCloseTo(-100)
    expect(ys[3]).toBeCloseTo(20)
    expect(openingFaceCorners(g, n)).toHaveLength(2)
    expect(openingFaceCorners(g, op('b', 1000))).toHaveLength(4)
    // depth is kept inside the wall
    const deep = openingSymbol(g, op('c', 2000, 600, { kind: 'niche', depth: 500 }))!
    expect(Math.min(...deep.cut.map((p) => p.y))).toBeCloseTo(-90)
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
