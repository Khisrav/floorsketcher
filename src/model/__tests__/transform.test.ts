import { describe, expect, it } from 'vitest'
import {
  applyAffine,
  isReflection,
  mirror,
  rotation,
  transformBlock,
  transformDimension,
  transformText,
  translation,
} from '../transform'
import { dimensionGeometry } from '../dimensions'
import { blockCorners } from '../blocks'
import type { Block, Dimension, TextNote, Vec2 } from '../types'

const close = (a: Vec2, b: Vec2, eps = 1e-6) => {
  expect(a.x).toBeCloseTo(b.x, 6)
  expect(a.y).toBeCloseTo(b.y, 6)
  void eps
}
const sortPts = (ps: Vec2[]) =>
  ps.map((p) => ({ x: Math.round(p.x * 1e6) / 1e6 + 0, y: Math.round(p.y * 1e6) / 1e6 + 0 })).sort((a, b) => a.x - b.x || a.y - b.y)

describe('affine basics', () => {
  it('translation / rotation / mirror', () => {
    expect(applyAffine(translation(5, -3), { x: 1, y: 1 })).toEqual({ x: 6, y: -2 })
    // world y-down: +90° maps +x to +y
    close(applyAffine(rotation(Math.PI / 2, { x: 0, y: 0 }), { x: 1, y: 0 }), { x: 0, y: 1 })
    close(applyAffine(rotation(Math.PI / 2, { x: 10, y: 10 }), { x: 11, y: 10 }), { x: 10, y: 11 })
    expect(applyAffine(mirror('horizontal', { x: 100, y: 0 }), { x: 130, y: 7 })).toEqual({ x: 70, y: 7 })
    expect(applyAffine(mirror('vertical', { x: 0, y: 50 }), { x: 3, y: 80 })).toEqual({ x: 3, y: 20 })
    expect(isReflection(mirror('vertical'))).toBe(true)
    expect(isReflection(rotation(1))).toBe(false)
  })
  it('90° rotation is exact', () => {
    const p = applyAffine(rotation(Math.PI / 2, { x: 1000, y: 0 }), { x: 2000, y: 0 })
    expect(p).toEqual({ x: 1000, y: 1000 })
  })
})

const block: Block = { id: 'b', kind: 'bed', x: 1000, y: 500, width: 1600, depth: 2000, rotation: 30, mirrored: false }

describe('blocks', () => {
  it('rotation adds to the block rotation and moves the centre', () => {
    const b = transformBlock(block, rotation(Math.PI / 2, { x: 0, y: 0 }))
    expect(b.rotation).toBeCloseTo(120)
    close(b, { x: -500, y: 1000 })
    expect(b.mirrored).toBe(false)
  })
  it('mirror toggles mirrored and reflects the footprint', () => {
    for (const axis of ['horizontal', 'vertical'] as const) {
      const m = mirror(axis, { x: 0, y: 0 })
      const b = transformBlock(block, m)
      expect(b.mirrored).toBe(true)
      expect(sortPts(blockCorners(b))).toEqual(sortPts(blockCorners(block).map((p) => applyAffine(m, p))))
      // mirroring twice restores the original
      const back = transformBlock(b, m)
      expect(back.mirrored).toBe(false)
      expect(back.rotation).toBeCloseTo(block.rotation)
    }
  })
})

describe('texts', () => {
  const t: TextNote = { id: 't', x: 0, y: 0, text: 'AB', size: 100, rotation: 0 }
  it('mirror keeps text readable and mirrors its box', () => {
    const h = transformText(t, mirror('horizontal', { x: 0, y: 0 }))
    expect(h.rotation).toBe(0)
    close(h, { x: -120, y: 0 })
    const v = transformText(t, mirror('vertical', { x: 0, y: 0 }))
    expect(v.rotation).toBe(0)
    close(v, { x: 0, y: 70 })
  })
  it('rotation rotates the anchor and angle', () => {
    const r = transformText({ ...t, x: 100 }, rotation(-Math.PI / 2))
    expect(r.rotation).toBe(-90)
    close(r, { x: 0, y: -100 })
  })
})

describe('dimensions', () => {
  const dim: Dimension = { id: 'd', kind: 'aligned', points: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], offset: 300 }
  const dimLine = (d: Dimension) => dimensionGeometry(d).segments.find((s) => s.kind === 'dim')!
  for (const [name, m] of [
    ['mirror h', mirror('horizontal', { x: 200, y: 0 })],
    ['mirror v', mirror('vertical', { x: 0, y: -400 })],
    ['rotate 30', rotation(Math.PI / 6, { x: 50, y: 70 })],
  ] as const) {
    it(`aligned dimension line follows the transform (${name})`, () => {
      const nd = transformDimension(dim, m)
      const a = dimLine(dim)
      const b = dimLine(nd)
      expect(sortPts([b.a, b.b])).toEqual(sortPts([applyAffine(m, a.a), applyAffine(m, a.b)]))
    })
  }
  it('horizontal dimension rotated 90° becomes vertical with the line in place', () => {
    const h: Dimension = { id: 'h', kind: 'horizontal', points: [{ x: 0, y: 0 }, { x: 1000, y: 200 }], offset: -500 }
    for (const ang of [Math.PI / 2, -Math.PI / 2]) {
      const m = rotation(ang, { x: 0, y: 0 })
      const v = transformDimension(h, m)
      expect(v.kind).toBe('vertical')
      const a = dimLine(h)
      const b = dimLine(v)
      expect(sortPts([b.a, b.b])).toEqual(sortPts([applyAffine(m, a.a), applyAffine(m, a.b)]))
    }
  })
  it('horizontal dimension mirrored stays horizontal', () => {
    const h: Dimension = { id: 'h', kind: 'horizontal', points: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], offset: -500 }
    const m = mirror('vertical', { x: 0, y: 0 })
    const v = transformDimension(h, m)
    expect(v.kind).toBe('horizontal')
    expect(v.offset).toBe(500)
  })
})
