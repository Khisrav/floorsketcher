import { describe, expect, it } from 'vitest'
import { blockCorners, blockSymbol, blockTransform } from '../blocks'
import { BLOCK_DEFAULTS } from '../defaults'
import type { Block, BlockKind } from '../types'

describe('blockSymbol', () => {
  for (const kind of Object.keys(BLOCK_DEFAULTS) as BlockKind[]) {
    it(`${kind} yields finite paths at default and odd sizes`, () => {
      const { width, depth } = BLOCK_DEFAULTS[kind]
      for (const [w, d] of [[width, depth], [width * 3, depth * 0.5], [100, 100]]) {
        const s = blockSymbol(kind, w!, d!)
        expect(s.length).toBeGreaterThan(1)
        for (const p of s) {
          expect(p.d).not.toMatch(/NaN|Infinity/)
          expect(p.d.startsWith('M')).toBe(true)
        }
      }
    })
  }
  it('bed has pillows at the back', () => {
    expect(blockSymbol('bed', 1600, 2000).length).toBeGreaterThanOrEqual(5)
  })
  it('stove has four burners', () => {
    expect(blockSymbol('stove', 600, 600).length).toBe(9)
  })
})

describe('blockTransform / corners', () => {
  const b: Block = { id: 'b', kind: 'bed', x: 100, y: 200, width: 100, depth: 50, rotation: 90, mirrored: true }
  it('builds transform', () => {
    expect(blockTransform(b)).toBe('translate(100 200) rotate(90) scale(-1 1)')
    expect(blockTransform({ ...b, rotation: 0, mirrored: false })).toBe('translate(100 200)')
  })
  it('rotates corners', () => {
    const c = blockCorners(b)
    expect(c[0]!.x).toBeCloseTo(125)
    expect(c[0]!.y).toBeCloseTo(150)
  })
})
