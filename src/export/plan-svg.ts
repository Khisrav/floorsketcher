// Standalone, print-style SVG of a floor plan. Pure: no DOM, no Vue.
//
// Output units are paper millimetres (width="297mm", viewBox in mm). World geometry (mm) is drawn inside
// one group `translate(..) scale(1/scale)`, so stroke widths below are given in paper mm and converted
// to world units (mm_paper * scale).
//
// Text sizes: world text sizes (rooms 250/180, dimensions 180, notes 250 ...) are what the canvas shows at
// 1:100, i.e. ~2.5 mm on paper. At other scales they are multiplied by scale/100 so paper text height stays
// the same (1:50 -> half the world size -> still 2.5 mm on paper).
import type { FloorDocument } from '../model/types'
import { buildScene, type Scene } from './scene'
import { WALL_GROUPS, WALL_HATCH, type WallGroup } from '../model/defaults'
import { hatchSegments } from '../geometry/polygon'
import { OPEN_FOOTPRINT } from '../model/blocks'

export type PlanScale = 50 | 100
export type PaperChoice = 'fit' | 'A4' | 'A3'

export interface PlanSvgOptions {
  scale: PlanScale
  titleBlock: boolean
  paper: PaperChoice
  /** Margin around the drawing in paper mm (default 10). */
  margin?: number
  /** ISO date shown in the title block (default: today). */
  date?: string
}

export interface PlanSvgResult {
  svg: string
  /** Paper size in mm (after orientation). */
  width: number
  height: number
  /** Paper actually used ('fit' = custom size around the drawing). */
  paper: PaperChoice
  landscape: boolean
  warnings: string[]
}

export const PAPER_MM: Record<'A4' | 'A3', { w: number; h: number }> = { A4: { w: 210, h: 297 }, A3: { w: 297, h: 420 } }
export const TITLE_BLOCK_W = 120
export const TITLE_BLOCK_H = 30
const TB_GAP = 5
const HAIR = 0.18
const WALL_STROKE = 0.35

const WALL_FILL: Record<WallGroup, string> = {
  exterior: '#111111',
  interior: '#333333',
  partition: '#555555',
  parapet: '#777777',
  new: '#b45309',
  demolish: '#cc0000',
}
/** Hatch spacing at k = 1, in paper mm. */
const HATCH_MM = 1.2

export function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!)
}

const r2 = (n: number) => Math.round(n * 100) / 100
/** White outline behind text so labels stay readable over walls and lines. */
const halo = (w: number) => `stroke="#fff" stroke-width="${r2(w)}" stroke-linejoin="round" paint-order="stroke"`
const r4 = (n: number) => Math.round(n * 10000) / 10000

function pathOf(pts: { x: number; y: number }[]): string {
  return 'M' + pts.map((p) => `${r2(p.x)} ${r2(p.y)}`).join('L') + 'Z'
}

/** Draws the scene in world coordinates (caller applies the world->paper group transform). */
function drawScene(s: Scene, scale: number): string {
  const k = scale / 100 // text factor
  const mm = (v: number) => r4(v * scale) // paper mm -> world units
  const out: string[] = []
  const font = 'font-family="Arial, Helvetica, sans-serif"'

  // room fills here; their labels go above the walls and furniture (further down)
  const roomFills: string[] = []
  const roomLabels: string[] = []
  for (const r of s.rooms) {
    const ns = r.size.name * k
    const as = r.size.area * k
    if (r.type === 'zone')
      roomFills.push(`<path d="${pathOf(r.polygon)}" fill="none" stroke="#666" stroke-width="${mm(HAIR)}" stroke-dasharray="${mm(2)} ${mm(1)} ${mm(0.5)} ${mm(1)}"/>`)
    else roomFills.push(`<path d="${pathOf(r.polygon)}" fill="${r.type === 'room' ? '#f2f2f2' : '#e6f4ec'}" stroke="none"/>`)
    roomLabels.push(
      `<text x="${r2(r.at.x)}" y="${r2(r.at.y)}" text-anchor="middle" fill="#000" ${font} font-size="${r2(ns)}" font-weight="700">` +
        `<tspan x="${r2(r.at.x)}" dy="${r2(-ns * 0.15)}">${escapeXml(r.name)}</tspan>` +
        `<tspan x="${r2(r.at.x)}" dy="${r2(ns * 0.15 + as * 1.05)}" font-size="${r2(as)}" font-weight="400">${escapeXml(r.areaText)}</tspan>` +
        (r.heightText ? `<tspan x="${r2(r.at.x)}" dy="${r2(as * 1.15)}" font-size="${r2(as)}" font-weight="400">${escapeXml(r.heightText)}</tspan>` : '') +
        `</text>`,
    )
  }
  if (s.rooms.length) out.push('<g class="rooms">', ...roomFills, '</g>')

  // walls: one path per drawing group; hatching is real clipped lines (patterns do not survive print/PDF well)
  const byGroup = Object.fromEntries(WALL_GROUPS.map((g) => [g, [] as typeof s.walls])) as Record<WallGroup, typeof s.walls>
  for (const w of s.walls) byGroup[w.group].push(w)
  const hatchOf = (polys: { polygon: { x: number; y: number }[] }[], g: WallGroup) => {
    const h = WALL_HATCH[g]!
    let d = ''
    for (const p of polys) for (const l of hatchSegments(p.polygon, mm(HATCH_MM * h.k), h.angle)) d += `M${r2(l.a.x)} ${r2(l.a.y)}L${r2(l.b.x)} ${r2(l.b.y)}`
    return d
  }
  for (const g of WALL_GROUPS) {
    const ws = byGroup[g]
    if (!ws.length) continue
    const d = ws.map((w) => pathOf(w.polygon)).join('')
    const c = WALL_FILL[g]
    if (g === 'demolish') {
      if (s.hatch) out.push(`<path d="${hatchOf(ws, g)}" fill="none" stroke="${c}" stroke-width="${mm(HAIR)}"/>`)
      out.push(`<path class="wall wall-${g}" d="${d}" fill="none" stroke="${c}" stroke-width="${mm(WALL_STROKE)}" stroke-dasharray="${mm(2)} ${mm(1.2)}" stroke-linejoin="round"/>`)
    } else if (s.hatch && WALL_HATCH[g]) {
      // outline at double width under an opaque fill: joints inside a group disappear
      out.push(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${mm(WALL_STROKE * 2)}" stroke-linejoin="round"/>`)
      out.push(`<path class="wall wall-${g}" d="${d}" fill="#fff" stroke="none" fill-rule="nonzero"/>`)
      out.push(`<path d="${hatchOf(ws, g)}" fill="none" stroke="${c}" stroke-width="${mm(HAIR)}"/>`)
    } else {
      out.push(`<path class="wall wall-${g}" d="${d}" fill="${c}" stroke="${c}" stroke-width="${mm(WALL_STROKE)}" stroke-linejoin="round" fill-rule="nonzero"/>`)
    }
  }
  // columns (hatched like exterior walls) and drywall boxes (crossed)
  for (const st of s.structure) {
    const d = pathOf(st.polygon)
    if (st.kind === 'column') {
      out.push(`<path d="${d}" fill="${s.hatch ? '#fff' : WALL_FILL.exterior}" stroke="#111" stroke-width="${mm(WALL_STROKE)}"/>`)
      if (s.hatch) out.push(`<path d="${hatchOf([st], 'exterior')}" fill="none" stroke="#111" stroke-width="${mm(HAIR)}"/>`)
    } else {
      const p = st.polygon
      out.push(`<path d="${d}M${r2(p[0].x)} ${r2(p[0].y)}L${r2(p[2].x)} ${r2(p[2].y)}M${r2(p[1].x)} ${r2(p[1].y)}L${r2(p[3].x)} ${r2(p[3].y)}" fill="#fff" stroke="#333" stroke-width="${mm(HAIR * 1.5)}"/>`)
    }
  }

  // openings
  if (s.openings.length) {
    const cut: string[] = []
    const lines: string[] = []
    const arcs: string[] = []
    for (const o of s.openings) {
      cut.push(pathOf(o.cut))
      for (const l of o.lines) lines.push(`M${r2(l.a.x)} ${r2(l.a.y)}L${r2(l.b.x)} ${r2(l.b.y)}`)
      for (const a of o.arcs)
        arcs.push(`M${r2(a.from.x)} ${r2(a.from.y)}A${r2(a.radius)} ${r2(a.radius)} 0 0 ${a.end > a.start ? 1 : 0} ${r2(a.to.x)} ${r2(a.to.y)}`)
    }
    out.push('<g class="openings">')
    // the stroke also erases the wall outline running across the opening
    out.push(`<path d="${cut.join('')}" fill="#fff" stroke="#fff" stroke-width="${mm(WALL_STROKE * 2.2)}"/>`)
    out.push(`<path d="${lines.join('')}" fill="none" stroke="#000" stroke-width="${mm(HAIR)}"/>`)
    if (arcs.length) out.push(`<path d="${arcs.join('')}" fill="none" stroke="#000" stroke-width="${mm(HAIR)}"/>`)
    out.push('</g>')
  }

  // furniture
  if (s.blocks.length) {
    out.push('<g class="furniture">')
    for (const b of s.blocks) {
      out.push(`<g transform="${b.transform}">`)
      const open = OPEN_FOOTPRINT.has(b.block.kind)
      b.paths.forEach((p, i) => {
        const filled = p.fill === 'stroke'
        const fill = filled ? '#444' : i === 0 && !open ? '#fff' : 'none'
        const dash = p.dash || b.block.demolish ? ` stroke-dasharray="${mm(1.2)} ${mm(0.8)}"` : ''
        const stroke = b.block.demolish ? '#cc0000' : '#444'
        out.push(`<path d="${p.d}" fill="${fill}" stroke="${stroke}" stroke-width="${mm(i === 0 ? 0.25 : HAIR)}" stroke-linejoin="round"${dash}/>`)
      })
      out.push('</g>')
    }
    out.push('</g>')
  }

  if (roomLabels.length) out.push('<g class="room-labels">', ...roomLabels, '</g>')

  // dimensions + notes
  if (s.dimensions.length || s.texts.length || s.tags.length) {
    out.push('<g class="annotations">')
    for (const d of s.dimensions) {
      out.push(`<g stroke="#000" fill="#000" stroke-width="${mm(HAIR)}">`)
      for (const l of d.segs) out.push(`<line x1="${r2(l.a.x)}" y1="${r2(l.a.y)}" x2="${r2(l.b.x)}" y2="${r2(l.b.y)}"/>`)
      for (const t of d.ticks)
        out.push(`<line x1="${r2(t.a.x)}" y1="${r2(t.a.y)}" x2="${r2(t.b.x)}" y2="${r2(t.b.y)}" stroke-width="${mm(WALL_STROKE)}"/>`)
      for (const l of d.labels)
        out.push(
          `<text transform="translate(${r2(l.at.x)} ${r2(l.at.y)}) rotate(${r2(l.angle)})" font-size="${r2(l.size * k)}" text-anchor="middle" ${halo(l.size * k * 0.3)} ${font}>${escapeXml(l.text)}</text>`,
        )
      out.push('</g>')
    }
    for (const t of s.tags) {
      // tags are centred on their anchor: recompute the baseline for the scaled text size
      const size = t.size * k
      const a = (t.angle * Math.PI) / 180
      const x = t.center.x - Math.sin(a) * size * 0.35
      const y = t.center.y + Math.cos(a) * size * 0.35
      out.push(
        `<text transform="translate(${r2(x)} ${r2(y)}) rotate(${r2(t.angle)})" font-size="${r2(size)}" text-anchor="middle" fill="#000" ${halo(size * 0.35)} ${font}>${escapeXml(t.text)}</text>`,
      )
    }
    for (const t of s.texts) {
      const size = t.size * k
      const tspans = t.lines
        .map((ln, i) => `<tspan x="0" dy="${i === 0 ? 0 : r2(size * 1.2)}">${escapeXml(ln)}</tspan>`)
        .join('')
      out.push(
        `<text transform="translate(${r2(t.at.x)} ${r2(t.at.y)}) rotate(${r2(t.rotation)})" font-size="${r2(size)}" fill="#000" ${font} xml:space="preserve">${tspans}</text>`,
      )
    }
    out.push('</g>')
  }
  return out.join('\n')
}

function titleBlockSvg(x: number, y: number, doc: FloorDocument, scale: number, date: string): string {
  const name = doc.name || 'Untitled plan'
  const shown = name.length > 40 ? name.slice(0, 39) + '…' : name
  const f = 'font-family="Arial, Helvetica, sans-serif" fill="#000"'
  const w = TITLE_BLOCK_W
  const h = TITLE_BLOCK_H
  return [
    `<g class="title-block" transform="translate(${r2(x)} ${r2(y)})">`,
    `<rect width="${w}" height="${h}" fill="#fff" stroke="#000" stroke-width="0.35"/>`,
    `<line x1="0" y1="15" x2="${w}" y2="15" stroke="#000" stroke-width="0.18"/>`,
    `<line x1="75" y1="15" x2="75" y2="${h}" stroke="#000" stroke-width="0.18"/>`,
    `<text x="3" y="10" font-size="5" font-weight="700" ${f}>${escapeXml(shown)}</text>`,
    `<text x="3" y="21" font-size="2.5" ${f}>Scale 1:${scale}</text>`,
    `<text x="3" y="26.5" font-size="2.5" ${f}>Units: ${escapeXml(doc.settings.units)}</text>`,
    `<text x="78" y="21" font-size="2.5" ${f}>${escapeXml(date)}</text>`,
    `<text x="78" y="26.5" font-size="2.5" ${f}>FloorSketch</text>`,
    '</g>',
  ].join('\n')
}

export function renderPlanSvg(doc: FloorDocument, opts: PlanSvgOptions): PlanSvgResult {
  const scene = buildScene(doc)
  const { scale, titleBlock } = opts
  const margin = opts.margin ?? 10
  const date = opts.date ?? new Date().toISOString().slice(0, 10)
  const warnings: string[] = []

  const b = scene.bounds
  const dw = (b.maxX - b.minX) / scale
  const dh = (b.maxY - b.minY) / scale
  const tbH = titleBlock ? TITLE_BLOCK_H + TB_GAP : 0
  const needW = Math.max(dw, titleBlock ? TITLE_BLOCK_W : 0) + 2 * margin
  const needH = dh + tbH + 2 * margin

  let W = needW
  let H = needH
  let paper: PaperChoice = 'fit'
  let landscape = true
  if (opts.paper !== 'fit') {
    const order: ('A4' | 'A3')[] = opts.paper === 'A4' ? ['A4', 'A3'] : ['A3']
    let chosen: { p: 'A4' | 'A3'; w: number; h: number; land: boolean } | null = null
    for (const p of order) {
      const { w, h } = PAPER_MM[p]
      // prefer landscape, then portrait
      if (needW <= h && needH <= w) chosen = { p, w: h, h: w, land: true }
      else if (needW <= w && needH <= h) chosen = { p, w, h, land: false }
      if (chosen) break
    }
    if (chosen) {
      if (chosen.p !== opts.paper) warnings.push(`The drawing does not fit ${opts.paper} at 1:${scale}; using ${chosen.p} instead.`)
      ;[paper, W, H, landscape] = [chosen.p, chosen.w, chosen.h, chosen.land]
    } else {
      const last = order[order.length - 1]!
      const { w, h } = PAPER_MM[last]
      // choose the orientation that overflows least
      landscape = needW / h + needH / w <= needW / w + needH / h
      ;[W, H] = landscape ? [h, w] : [w, h]
      paper = last
      warnings.push(`The drawing (${Math.ceil(needW)} x ${Math.ceil(needH)} mm) does not fit ${last} at 1:${scale}; it will be clipped. Try a smaller scale or Fit.`)
    }
  } else {
    landscape = W >= H
  }

  // centre the drawing in the area above the title strip
  const areaW = W - 2 * margin
  const areaH = H - 2 * margin - tbH
  const ox = margin + (areaW - dw) / 2
  const oy = margin + (areaH - dh) / 2
  const tx = ox - b.minX / scale
  const ty = oy - b.minY / scale

  const body = drawScene(scene, scale)
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${r2(W)}mm" height="${r2(H)}mm" viewBox="0 0 ${r2(W)} ${r2(H)}">`,
    `<title>${escapeXml(doc.name || 'Untitled plan')}</title>`,
    `<rect width="${r2(W)}" height="${r2(H)}" fill="#fff"/>`,
    `<defs><clipPath id="paper-area"><rect width="${r2(W)}" height="${r2(H)}"/></clipPath></defs>`,
    `<g clip-path="url(#paper-area)"><g class="plan" transform="translate(${r4(tx)} ${r4(ty)}) scale(${r4(1 / scale)})" stroke-linecap="butt">`,
    body,
    '</g></g>',
    titleBlock ? titleBlockSvg(W - margin - TITLE_BLOCK_W, H - margin - TITLE_BLOCK_H, doc, scale, date) : '',
    '</svg>',
  ].join('\n')

  return { svg, width: r2(W), height: r2(H), paper, landscape, warnings }
}
