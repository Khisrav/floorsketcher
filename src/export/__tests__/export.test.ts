import { describe, expect, it } from 'vitest'
import { createEmptyDoc } from '../../model/defaults'
import type { FloorDocument } from '../../model/types'
import { renderPlanSvg } from '../plan-svg'
import { generateDxf } from '../plan-dxf'

function sampleDoc(name = 'Flat <A> & "B"'): FloorDocument {
  const d = createEmptyDoc(name)
  const pts = [
    [0, 0],
    [4000, 0],
    [4000, 3000],
    [0, 3000],
  ]
  pts.forEach(([x, y], i) => (d.nodes['n' + i] = { id: 'n' + i, x: x!, y: y! }))
  for (let i = 0; i < 4; i++)
    d.walls['w' + i] = { id: 'w' + i, a: 'n' + i, b: 'n' + ((i + 1) % 4), thickness: 200, type: i === 0 ? 'interior' : 'exterior' }
  d.openings.o1 = { id: 'o1', kind: 'door', wallId: 'w0', offset: 1000, width: 900, hinge: 'start', side: 1 }
  d.openings.o2 = { id: 'o2', kind: 'window', wallId: 'w2', offset: 2000, width: 1200, hinge: 'start', side: 1 }
  d.blocks.b1 = { id: 'b1', kind: 'bed', x: 2000, y: 1500, width: 1600, depth: 2000, rotation: 30, mirrored: true }
  d.dimensions.d1 = { id: 'd1', kind: 'horizontal', points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }], offset: -600 }
  d.texts.t1 = { id: 't1', x: 500, y: 500, text: 'Note <1>\nsecond', size: 250, rotation: 0 }
  d.roomMeta = {}
  return d
}

describe('renderPlanSvg', () => {
  const doc = sampleDoc()
  const r = renderPlanSvg(doc, { scale: 100, titleBlock: true, paper: 'A4', date: '2026-01-02' })

  it('has paper-mm size and viewBox', () => {
    expect(r.svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="\d+(\.\d+)?mm" height="\d+(\.\d+)?mm" viewBox="0 0 /)
    expect(r.paper).toBe('A4')
    expect(r.svg).toContain(`viewBox="0 0 ${r.width} ${r.height}"`)
    expect(r.svg).toContain(`width="${r.width}mm"`)
  })
  it('draws one wall path per wall type', () => {
    expect((r.svg.match(/class="wall wall-/g) || []).length).toBe(2)
    expect(r.svg).toContain('wall-exterior')
    expect(r.svg).toContain('wall-interior')
  })
  it('title block with escaped name, scale, date', () => {
    expect(r.svg).toContain('Flat &lt;A&gt; &amp; &quot;B&quot;')
    expect(r.svg).not.toContain('Flat <A>')
    expect(r.svg).toContain('Scale 1:100')
    expect(r.svg).toContain('2026-01-02')
    expect(r.svg).toContain('FloorSketch')
    expect(r.svg).toContain('Note &lt;1&gt;')
  })
  it('title block is optional', () => {
    const n = renderPlanSvg(doc, { scale: 100, titleBlock: false, paper: 'fit' })
    expect(n.svg).not.toContain('title-block')
    expect(n.paper).toBe('fit')
  })
  it('includes rooms, openings, furniture, dimensions', () => {
    expect(r.svg).toContain('class="rooms"')
    expect(r.svg).toContain('class="openings"')
    expect(r.svg).toContain('class="furniture"')
    expect(r.svg).toContain('4000')
  })
  it('scale 1:50 is twice as large', () => {
    const a = renderPlanSvg(doc, { scale: 50, titleBlock: false, paper: 'fit' })
    const b = renderPlanSvg(doc, { scale: 100, titleBlock: false, paper: 'fit' })
    expect(a.width).toBeGreaterThan(b.width)
  })
  it('upsizes paper and warns when it does not fit', () => {
    const big = sampleDoc()
    big.nodes.n1 = { id: 'n1', x: 34000, y: 0 }
    big.nodes.n2 = { id: 'n2', x: 34000, y: 3000 }
    const a = renderPlanSvg(big, { scale: 100, titleBlock: true, paper: 'A4' })
    expect(a.paper).toBe('A3')
    expect(a.warnings.length).toBe(1)
    const c = renderPlanSvg(big, { scale: 50, titleBlock: true, paper: 'A3' })
    expect(c.warnings.length).toBe(1)
    expect(c.paper).toBe('A3')
  })
  it('hidden layers are skipped', () => {
    const d = sampleDoc()
    d.layers.furniture.visible = false
    d.layers.openings.visible = false
    const s = renderPlanSvg(d, { scale: 100, titleBlock: false, paper: 'fit' }).svg
    expect(s).not.toContain('class="furniture"')
    expect(s).not.toContain('class="openings"')
  })
  it('handles an empty document', () => {
    const s = renderPlanSvg(createEmptyDoc(), { scale: 100, titleBlock: true, paper: 'A4' })
    expect(s.svg).toContain('<svg')
  })
})

describe('walls, structure and room types in the SVG', () => {
  const d = sampleDoc()
  d.walls.w1 = { ...d.walls.w1, status: 'new' }
  d.walls.w3 = { ...d.walls.w3, status: 'demolish' }
  d.blocks.c1 = { id: 'c1', kind: 'column', x: 500, y: 2500, width: 400, depth: 400, rotation: 0, mirrored: false }
  d.openings.n1 = { id: 'n1', kind: 'niche', wallId: 'w1', offset: 1500, width: 600, hinge: 'start', side: 1 }
  it('hatched by default, new walls solid, demolished dashed', () => {
    const svg = renderPlanSvg(d, { scale: 100, titleBlock: false, paper: 'fit' }).svg
    expect(svg).toContain('wall-new')
    expect(svg).toMatch(/class="wall wall-demolish"[^>]*stroke-dasharray/)
    expect(svg).toMatch(/class="wall wall-exterior"[^>]*fill="#fff"/)
    // columns are not drawn as furniture
    expect((svg.match(/<g transform=/g) || []).length).toBe(1)
  })
  it('solid walls when hatching is off', () => {
    const svg = renderPlanSvg({ ...d, settings: { ...d.settings, wallHatch: false } }, { scale: 100, titleBlock: false, paper: 'fit' }).svg
    expect(svg).toMatch(/class="wall wall-exterior"[^>]*fill="#111111"/)
  })
  it('DXF puts wall states and hatching on their own layers', () => {
    const dxf = generateDxf(d)
    for (const l of ['WALLS_NEW', 'WALLS_DEMOLISH', 'HATCH']) expect(dxf).toContain(l)
  })
})

describe('generateDxf', () => {
  const dxf = generateDxf(sampleDoc())
  it('is a DXF with sections and units', () => {
    expect(dxf).toContain('SECTION')
    expect(dxf).toContain('ENTITIES')
    expect(dxf).toContain('EOF')
    expect(dxf).toContain('$INSUNITS')
  })
  it('has the layers', () => {
    for (const l of ['WALLS', 'OPENINGS', 'FURNITURE', 'ROOMS', 'DIMENSIONS', 'ANNOTATIONS']) expect(dxf).toContain(l)
  })
  it('has entity types', () => {
    expect(dxf).toMatch(/\nLINE\n/)
    // door swings chain with their jambs into POLYLINEs (arcs become bulge vertices, group 42)
    expect(/\nARC\n/.test(dxf) || /\n42\n/.test(dxf)).toBe(true)
    expect(dxf).toMatch(/\nPOLYLINE\n/)
    expect(dxf).toMatch(/\nTEXT\n/)
  })
  it('writes text content', () => {
    expect(dxf).toContain('Note <1>')
    expect(dxf).toContain('m2')
  })
})
