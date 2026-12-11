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

describe('catalogue', () => {
  it('has unique ids, positive sizes and drawable symbols', async () => {
    const { CATALOG } = await import('../catalog')
    expect(CATALOG.length).toBeGreaterThan(100)
    expect(new Set(CATALOG.map((i) => i.id)).size).toBe(CATALOG.length)
    for (const it of CATALOG) {
      expect(it.width).toBeGreaterThan(0)
      expect(it.depth).toBeGreaterThan(0)
      for (const p of blockSymbol(it.kind, it.width, it.depth)) expect(p.d).not.toMatch(/NaN|Infinity/)
    }
  })
  it('every kind has at least one catalogue item', async () => {
    const { CATALOG } = await import('../catalog')
    for (const k of Object.keys(BLOCK_DEFAULTS)) expect(CATALOG.some((i) => i.kind === k)).toBe(true)
  })
  it('search matches every word, synonyms in Russian and sizes', async () => {
    const { searchCatalog } = await import('../catalog')
    expect(searchCatalog('')).toEqual([])
    expect(searchCatalog('queen').map((i) => i.name)).toEqual(['Queen bed'])
    expect(searchCatalog('bed 160').map((i) => i.name)).toContain('Queen bed')
    expect(searchCatalog('диван').every((i) => i.kind === 'sofa' || i.kind === 'cornerSofa')).toBe(true)
    expect(searchCatalog('ДИВАН').length).toBeGreaterThan(3)
    expect(searchCatalog('ковёр').length).toBeGreaterThan(0)
    expect(searchCatalog('shower 900×900').map((i) => i.name)).toEqual(['Shower tray 900', 'Quadrant shower 900'])
    expect(searchCatalog('zzzz')).toEqual([])
  })
  it('round and L-shaped items have their real outline as the footprint', () => {
    expect(blockSymbol('roundTable', 1000, 1000)[0]!.d).toContain('A')
    expect(blockSymbol('cornerSofa', 2600, 1700)[0]!.d).not.toContain('H')
    expect(blockSymbol('bed', 900, 2000).length).toBe(4) // one pillow on a single bed
  })
})
