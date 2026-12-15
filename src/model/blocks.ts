// Pure, framework-free furniture symbols. Local coordinates are centred at (0,0): x across the
// width, y across the depth (y-down). The "back" of the furniture (headboard, cistern, sofa back,
// wall side of a stove) is at y = -depth/2. Reused by the canvas, the library previews and export.
import type { Block, BlockKind, Vec2 } from './types'

export interface SymbolPath {
  /** SVG path data (local coords). */
  d: string
  /** 'none' (default): outline only. 'stroke': filled with the stroke colour (dots). */
  fill?: 'none' | 'stroke'
  /** Drawn dashed (objects above the cut plane: beams, raised parts). */
  dash?: boolean
}

/** Kinds whose footprint is not filled (they hang above, or are holes): only their outline is drawn. */
export const OPEN_FOOTPRINT: ReadonlySet<BlockKind> = new Set(['beam'])

const n = (v: number) => String(Math.round(v * 10) / 10)

function rect(x: number, y: number, w: number, h: number): string {
  return `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`
}

function rrect(x: number, y: number, w: number, h: number, r: number): string {
  r = Math.max(0, Math.min(r, w / 2, h / 2))
  if (r < 0.5) return rect(x, y, w, h)
  const x2 = x + w
  const y2 = y + h
  return (
    `M${n(x + r)} ${n(y)}H${n(x2 - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x2)} ${n(y + r)}V${n(y2 - r)}` +
    `A${n(r)} ${n(r)} 0 0 1 ${n(x2 - r)} ${n(y2)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y2 - r)}` +
    `V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`
  )
}

function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  return `M${n(cx - rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 0 ${n(cx + rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 0 ${n(cx - rx)} ${n(cy)}Z`
}

function line(x1: number, y1: number, x2: number, y2: number): string {
  return `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`
}

function poly(pts: [number, number][], close = true): string {
  return 'M' + pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + (close ? 'Z' : '')
}

/** Rectangle of size w×h centred at (cx, cy), turned by `a` radians. */
function orect(cx: number, cy: number, w: number, h: number, a: number): string {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return poly(
    ([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] as const).map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]),
  )
}

/** Up to `max` evenly spaced values strictly between a and b, about `step` apart. */
function between(a: number, b: number, step: number, max = 60): number[] {
  const k = Math.max(1, Math.min(max, Math.round((b - a) / Math.max(1, step))))
  return Array.from({ length: k - 1 }, (_, i) => a + ((i + 1) * (b - a)) / k)
}

/** SVG path data of the symbol for a block, centred at (0,0). The first path is the footprint
 * (the w×d rectangle, or the real outline of round / L-shaped items), drawn filled so it hides what lies below. */
export function blockSymbol(kind: BlockKind, width: number, depth: number, params?: Block['params']): SymbolPath[] {
  const w = Math.max(1, width)
  const d = Math.max(1, depth)
  const hx = w / 2
  const hy = d / 2
  const out: SymbolPath[] = [{ d: rect(-hx, -hy, w, d) }]
  const m = Math.min(w, d)

  switch (kind) {
    case 'bed': {
      const gap = Math.min(w * 0.06, 90)
      const ph = Math.min(d * 0.18, 450)
      // one pillow on single beds, two side by side from 1.2 m up
      const np = w < 1200 ? 1 : 2
      const pw = (w - (np + 1) * gap) / np
      const r = Math.min(pw, ph) * 0.25
      for (let i = 0; i < np; i++) out.push({ d: rrect(-hx + gap + i * (pw + gap), -hy + gap, pw, ph, r) })
      // folded sheet: line across with a short diagonal fold
      const fy = -hy + Math.max(d * 0.4, gap * 2 + ph + gap)
      out.push({ d: line(-hx, fy, hx, fy) })
      out.push({ d: `M${n(-hx)} ${n(fy)}L${n(-hx + gap * 2.5)} ${n(fy + gap * 2.5)}H${n(hx - gap * 2.5)}L${n(hx)} ${n(fy)}` })
      break
    }
    case 'sofa': {
      const back = d * 0.24
      const arm = Math.min(w * 0.1, d * 0.22)
      const sx0 = -hx + arm
      const sx1 = hx - arm
      const sy0 = -hy + back
      out.push({ d: rrect(-hx, -hy, w, back, back * 0.3) })
      out.push({ d: rrect(-hx, -hy, arm, d, arm * 0.35) })
      out.push({ d: rrect(hx - arm, -hy, arm, d, arm * 0.35) })
      const cn = w < 1100 ? 1 : w < 1700 ? 2 : 3
      const cw = (sx1 - sx0) / cn
      const g = Math.min(cw * 0.04, 30)
      for (let i = 0; i < cn; i++) {
        out.push({ d: rrect(sx0 + i * cw + g, sy0 + g, cw - 2 * g, hy - sy0 - 2 * g, Math.min(cw, d) * 0.1) })
      }
      break
    }
    case 'table': {
      const c = Math.min(w, d) * 0.22 // chair zone
      const gap = c * 0.15
      const tx = -hx + c + gap
      const ty = -hy + c + gap
      const tw = w - 2 * (c + gap)
      const th = d - 2 * (c + gap)
      out.push({ d: rect(tx, ty, tw, th) })
      const cs = c * 0.95 // chair size
      const chair = (cx: number, cy: number, cw: number, ch: number) => out.push({ d: rrect(cx - cw / 2, cy - ch / 2, cw, ch, Math.min(cw, ch) * 0.25) })
      const cwid = Math.min(cs * 1.9, 520)
      const along = (len: number) => Math.max(1, Math.min(3, Math.round(len / 700)))
      const nx = along(tw)
      for (let i = 0; i < nx; i++) {
        const x = tx + ((i + 0.5) * tw) / nx
        chair(x, -hy + c / 2 + gap * 0.2, cwid, cs)
        chair(x, hy - c / 2 - gap * 0.2, cwid, cs)
      }
      if (th > 500) {
        chair(-hx + c / 2 + gap * 0.2, 0, cs, Math.min(cwid, th * 0.8))
        chair(hx - c / 2 - gap * 0.2, 0, cs, Math.min(cwid, th * 0.8))
      }
      break
    }
    case 'toilet': {
      const tank = d * 0.28
      out.push({ d: rrect(-hx, -hy, w, tank, Math.min(w, tank) * 0.15) })
      const by = -hy + tank
      const bh = d - tank
      out.push({ d: ellipse(0, by + bh / 2, hx * 0.95, bh / 2) })
      out.push({ d: ellipse(0, by + bh * 0.52, hx * 0.68, bh * 0.38) })
      break
    }
    case 'sink': {
      const ry = d * 0.32
      const rx = Math.min(w * 0.34, ry * 1.5 + w * 0.1)
      const cy = d * 0.08
      out.push({ d: ellipse(0, cy, rx, ry) })
      out.push({ d: ellipse(0, cy, rx * 0.88, ry * 0.86) })
      out.push({ d: ellipse(0, -hy + d * 0.14, m * 0.035, m * 0.035), fill: 'stroke' })
      break
    }
    case 'bath': {
      const inset = m * 0.1
      const iw = w - 2 * inset
      const ih = d - 2 * inset
      out.push({ d: rrect(-hx + inset, -hy + inset, iw, ih, Math.min(iw, ih) * 0.4) })
      const dr = m * 0.045
      out.push({ d: ellipse(-hx + inset + Math.min(iw, ih) * 0.4, 0, dr, dr) })
      break
    }
    case 'stove': {
      const rr = m * 0.17
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const cx = sx * w * 0.25
          const cy = sy * d * 0.25
          out.push({ d: ellipse(cx, cy, rr, rr) })
          out.push({ d: ellipse(cx, cy, rr * 0.5, rr * 0.5) })
        }
      }
      break
    }
    case 'cornerSofa': {
      // L shape: long run along the back, chaise down the left side
      const sd = Math.min(m * 0.55, 950) // seat band depth
      const b = sd * 0.24
      const a = Math.min(sd * 0.25, 220)
      const g = Math.min(sd * 0.04, 30)
      out[0] = { d: poly([[-hx, -hy], [hx, -hy], [hx, -hy + sd], [-hx + sd, -hy + sd], [-hx + sd, hy], [-hx, hy]]) }
      out.push({ d: rrect(-hx, -hy, w, b, b * 0.3) }, { d: rrect(-hx, -hy, b, d, b * 0.3) })
      out.push({ d: rrect(hx - a, -hy, a, sd, a * 0.35) }, { d: rrect(-hx, hy - a, sd, a, a * 0.35) })
      const cs = sd - b - 2 * g
      const cr = cs * 0.1
      out.push({ d: rrect(-hx + b + g, -hy + b + g, cs, cs, cr) })
      const runX = [-hx + sd, ...between(-hx + sd, hx - a, 700, 6), hx - a]
      for (let i = 0; i + 1 < runX.length; i++) if (runX[i + 1]! - runX[i]! > 2 * g) out.push({ d: rrect(runX[i]! + g, -hy + b + g, runX[i + 1]! - runX[i]! - 2 * g, cs, cr) })
      const runY = [-hy + sd, ...between(-hy + sd, hy - a, 700, 6), hy - a]
      for (let i = 0; i + 1 < runY.length; i++) if (runY[i + 1]! - runY[i]! > 2 * g) out.push({ d: rrect(-hx + b + g, runY[i]! + g, cs, runY[i + 1]! - runY[i]! - 2 * g, cr) })
      break
    }
    case 'coffeeTable': {
      out[0] = { d: rrect(-hx, -hy, w, d, m * 0.08) }
      const i = m * 0.09
      out.push({ d: rrect(-hx + i, -hy + i, w - 2 * i, d - 2 * i, m * 0.05) })
      break
    }
    case 'tvUnit': {
      const tw = w * 0.7
      const th = Math.min(d * 0.15, 60)
      const ty = -hy + d * 0.2
      out.push({ d: rect(-tw / 2, ty, tw, th) })
      out.push({ d: poly([[-tw * 0.1, ty + th], [tw * 0.1, ty + th], [tw * 0.16, ty + th + d * 0.25], [-tw * 0.16, ty + th + d * 0.25]]) })
      for (const x of between(-hx, hx, 600, 6)) out.push({ d: line(x, hy - d * 0.25, x, hy) })
      out.push({ d: line(-hx, hy - d * 0.25, hx, hy - d * 0.25) })
      break
    }
    case 'shelf': {
      const by = -hy + d * 0.12
      out.push({ d: line(-hx, by, hx, by) })
      for (const x of between(-hx, hx, 400)) out.push({ d: line(x, by, x, hy) })
      break
    }
    case 'piano': {
      const ky = hy - d * 0.38
      const kx = -hx + w * 0.06
      const kw = w * 0.88
      out.push({ d: rect(kx, ky, kw, d * 0.3) })
      for (const x of between(kx, kx + kw, 55)) out.push({ d: line(x, ky, x, ky + d * 0.3) })
      break
    }
    case 'plant': {
      out[0] = { d: ellipse(0, 0, hx, hy) }
      const pr = 0.32
      out.push({ d: ellipse(0, 0, hx * pr, hy * pr) })
      const k = 7
      for (let i = 0; i < k; i++) {
        const t = -Math.PI / 2 + (i * 2 * Math.PI) / k
        const c = Math.cos(t)
        const sn = Math.sin(t)
        const p0: [number, number] = [c * hx * pr, sn * hy * pr]
        const tip: [number, number] = [c * hx * 0.95, sn * hy * 0.95]
        const mx = c * hx * 0.62
        const my = sn * hy * 0.62
        const ox = -sn * hx * 0.2
        const oy = c * hy * 0.2
        out.push({
          d: `M${n(p0[0])} ${n(p0[1])}Q${n(mx + ox)} ${n(my + oy)} ${n(tip[0])} ${n(tip[1])}Q${n(mx - ox)} ${n(my - oy)} ${n(p0[0])} ${n(p0[1])}Z`,
        })
      }
      break
    }
    case 'rug': {
      const i = m * 0.08
      out.push({ d: rect(-hx + i, -hy + i, w - 2 * i, d - 2 * i) })
      for (const y of between(-hy, hy, 70)) {
        out.push({ d: line(-hx, y, -hx + i * 0.8, y) }, { d: line(hx - i * 0.8, y, hx, y) })
      }
      break
    }
    case 'nightstand': {
      out.push({ d: ellipse(0, -d * 0.05, m * 0.27, m * 0.27) }, { d: ellipse(0, -d * 0.05, m * 0.1, m * 0.1) })
      out.push({ d: line(-hx, hy - d * 0.1, hx, hy - d * 0.1) })
      break
    }
    case 'wardrobe': {
      const fy = hy - Math.min(d * 0.08, 40)
      out.push({ d: line(-hx, fy, hx, fy) })
      const ry = (-hy + fy) / 2
      out.push({ d: line(-hx + m * 0.06, ry, hx - m * 0.06, ry) })
      const hh = (fy + hy) * 0.36 // half length of a hanger across the rail
      for (const x of between(-hx + m * 0.1, hx - m * 0.1, 140, 40)) out.push({ d: line(x - hh * 0.25, ry - hh, x + hh * 0.25, ry + hh) })
      for (const x of between(-hx, hx, 500, 8)) out.push({ d: line(x, fy, x, hy) })
      break
    }
    case 'dresser': {
      const fy = hy - d * 0.16
      out.push({ d: line(-hx, fy, hx, fy) })
      for (const x of between(-hx, hx, 450, 8)) out.push({ d: line(x, fy, x, hy) })
      out.push({ d: rect(-hx + m * 0.08, -hy + m * 0.08, w - m * 0.16, fy + hy - m * 0.16) })
      break
    }
    case 'roundTable': {
      out[0] = { d: ellipse(0, 0, hx, hy) }
      const c = m * 0.2
      const rx = Math.max(1, hx - c)
      const ry = Math.max(1, hy - c)
      out.push({ d: ellipse(0, 0, rx, ry) })
      const k = Math.max(2, Math.min(10, Math.round((Math.PI * (rx + ry)) / 600)))
      for (let i = 0; i < k; i++) {
        const t = -Math.PI / 2 + (i * 2 * Math.PI) / k
        out.push({ d: orect(Math.cos(t) * (rx + c * 0.5), Math.sin(t) * (ry + c * 0.5), Math.min(c * 1.2, 460), c * 0.8, t + Math.PI / 2) })
      }
      break
    }
    case 'chair': {
      out.push({ d: rrect(-hx, -hy, w, d * 0.18, d * 0.06) })
      out.push({ d: rrect(-hx + w * 0.06, -hy + d * 0.22, w * 0.88, d * 0.72, m * 0.1) })
      break
    }
    case 'desk': {
      out.push({ d: rect(-w * 0.17, -hy + d * 0.1, w * 0.34, Math.min(d * 0.06, 40)) })
      out.push({ d: rect(-w * 0.14, -hy + d * 0.45, w * 0.28, d * 0.16) })
      const px = hx - Math.min(w * 0.33, 420)
      if (px > -hx + w * 0.2) out.push({ d: line(px, -hy, px, hy) })
      break
    }
    case 'officeChair': {
      out[0] = { d: ellipse(0, 0, hx, hy) }
      out.push({ d: rrect(-hx * 0.62, -hy * 0.42, w * 0.62, d * 0.72, m * 0.14) })
      out.push({ d: rrect(-hx * 0.72, -hy * 0.86, w * 0.72, d * 0.18, d * 0.09) })
      out.push({ d: rrect(-hx * 0.86, -hy * 0.3, w * 0.12, d * 0.45, w * 0.05) }, { d: rrect(hx * 0.62, -hy * 0.3, w * 0.12, d * 0.45, w * 0.05) })
      break
    }
    case 'counter': {
      const fy = hy - Math.min(d * 0.06, 30)
      out.push({ d: line(-hx, fy, hx, fy) })
      break
    }
    case 'kitchenSink': {
      const fy = hy - Math.min(d * 0.06, 30)
      out.push({ d: line(-hx, fy, hx, fy) })
      const by = -hy + d * 0.2
      const bh = d * 0.58
      const mg = w * 0.06
      const bowl = (x: number, bw: number) => {
        out.push({ d: rrect(x, by, bw, bh, Math.min(bw, bh) * 0.15) })
        out.push({ d: ellipse(x + bw / 2, by + bh / 2, m * 0.035, m * 0.035) })
        out.push({ d: ellipse(x + bw / 2, -hy + d * 0.1, m * 0.025, m * 0.025), fill: 'stroke' })
      }
      if (w >= 1000) {
        const bw = (w - 3 * mg) / 2
        bowl(-hx + mg, bw)
        bowl(-hx + 2 * mg + bw, bw)
      } else {
        const bw = w * 0.48
        bowl(-hx + mg, bw)
        const x0 = -hx + 2 * mg + bw
        const x1 = hx - mg
        if (x1 - x0 > 1) {
          out.push({ d: rect(x0, by, x1 - x0, bh) })
          for (const x of between(x0, x1, 45, 12)) out.push({ d: line(x, by + bh * 0.12, x, by + bh * 0.88) })
        }
      }
      break
    }
    case 'oven': {
      out.push({ d: rrect(-hx + w * 0.14, -hy + d * 0.18, w * 0.72, d * 0.56, m * 0.03) })
      out.push({ d: line(-hx + w * 0.2, hy - d * 0.1, hx - w * 0.2, hy - d * 0.1) })
      break
    }
    case 'fridge': {
      const fy = hy - Math.min(d * 0.1, 60)
      out.push({ d: line(-hx, fy, hx, fy) })
      out.push({ d: line(-hx, -hy, hx, fy) })
      out.push({ d: rect(hx - w * 0.14, fy, w * 0.06, hy - fy) })
      break
    }
    case 'dishwasher': {
      const fy = hy - Math.min(d * 0.06, 30)
      out.push({ d: line(-hx, fy, hx, fy) })
      const r = m * 0.3
      out.push({ d: ellipse(0, -d * 0.03, r, r) }, { d: line(-r, -d * 0.03, r, -d * 0.03) }, { d: ellipse(0, -d * 0.03, m * 0.04, m * 0.04), fill: 'stroke' })
      break
    }
    case 'bidet': {
      out.push({ d: ellipse(0, d * 0.04, hx * 0.92, hy * 0.9) })
      out.push({ d: ellipse(0, d * 0.1, hx * 0.6, hy * 0.6) })
      out.push({ d: ellipse(0, -hy + d * 0.14, m * 0.04, m * 0.04), fill: 'stroke' })
      break
    }
    case 'shower': {
      const i = m * 0.05
      out.push({ d: rrect(-hx + i, -hy + i, w - 2 * i, d - 2 * i, m * 0.04) })
      const r = m * 0.045
      out.push({ d: ellipse(0, 0, r, r) })
      const dl = Math.hypot(hx - i, hy - i) || 1
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const cx = sx * (hx - i)
        const cy = sy * (hy - i)
        out.push({ d: line(cx, cy, (cx * r) / dl, (cy * r) / dl) })
      }
      break
    }
    case 'showerQuadrant': {
      // walls on the back and the left; curved front
      out[0] = { d: `M${n(-hx)} ${n(-hy)}H${n(hx)}A${n(w)} ${n(d)} 0 0 1 ${n(-hx)} ${n(hy)}Z` }
      const i = m * 0.05
      out.push({ d: `M${n(-hx + i)} ${n(-hy + i)}H${n(hx - i)}A${n(w - 2 * i)} ${n(d - 2 * i)} 0 0 1 ${n(-hx + i)} ${n(hy - i)}Z` })
      const r = m * 0.045
      out.push({ d: ellipse(-hx + w * 0.36, -hy + d * 0.36, r, r) })
      break
    }
    case 'washer': {
      const py = -hy + d * 0.18
      out.push({ d: line(-hx, py, hx, py) })
      const cy = (py + hy) / 2
      const r = Math.min(w, hy - py) * 0.38
      out.push({ d: ellipse(0, cy, r, r) }, { d: ellipse(0, cy, r * 0.75, r * 0.75) })
      out.push({ d: rect(-hx + w * 0.08, -hy + d * 0.05, w * 0.25, d * 0.08) })
      break
    }
    case 'stairs':
      return stairsSymbol(w, d, params)
    case 'column': {
      if (params?.shape === 'round') return [{ d: ellipse(0, 0, hx, hy) }]
      // a few hatch lines (the canvas and print draw columns with the wall hatch instead)
      const k = m / 4
      for (let t = -w - d; t <= w + d; t += k) {
        const x0 = Math.max(-hx, t - hy), x1 = Math.min(hx, t + hy)
        if (x1 - x0 > 1) out.push({ d: line(x0, x0 - t, x1, x1 - t) })
      }
      break
    }
    case 'beam':
      out[0] = { d: rect(-hx, -hy, w, d), dash: true }
      out.push({ d: line(-hx, 0, hx, 0), dash: true })
      break
    case 'floorHole':
      out.push({ d: line(-hx, -hy, hx, hy) }, { d: line(hx, -hy, -hx, hy) }, { d: rect(-hx + m * 0.08, -hy + m * 0.08, w - m * 0.16, d - m * 0.16), dash: true })
      break
    case 'shaft':
      out.push({ d: rect(-hx + m * 0.12, -hy + m * 0.12, w - m * 0.24, d - m * 0.24) }, { d: ellipse(0, 0, m * 0.22, m * 0.22) })
      break
    case 'waterRiser':
      out[0] = { d: ellipse(0, 0, hx, hy) }
      if (params?.use === 'hot') out.push({ d: ellipse(0, 0, m * 0.25, m * 0.25), fill: 'stroke' })
      else out.push({ d: line(-hx * 0.6, 0, hx * 0.6, 0) }, { d: line(0, -hy * 0.6, 0, hy * 0.6) })
      break
    case 'sewerRiser':
      out[0] = { d: ellipse(0, 0, hx, hy) }
      out.push({ d: ellipse(0, 0, m * 0.3, m * 0.3) }, { d: ellipse(0, 0, m * 0.12, m * 0.12), fill: 'stroke' })
      break
    case 'heatingRiser':
      out[0] = { d: ellipse(0, 0, hx, hy) }
      out.push({ d: line(-hx * 0.7, 0, hx * 0.7, 0) })
      break
    case 'gasRiser':
      out[0] = { d: ellipse(0, 0, hx, hy) }
      out.push({ d: line(-hx * 0.7, hy * 0.7, hx * 0.7, -hy * 0.7) }, { d: line(-hx * 0.7, -hy * 0.7, hx * 0.7, hy * 0.7) })
      break
    case 'ventDuct':
      out.push({ d: rect(-hx + m * 0.1, -hy + m * 0.1, w - m * 0.2, d - m * 0.2) }, { d: line(-hx + m * 0.1, hy - m * 0.1, hx - m * 0.1, -hy + m * 0.1) })
      break
    case 'ventOutlet':
      for (const y of between(-hy, hy, d / 4, 8)) out.push({ d: line(-hx + w * 0.15, y, hx - w * 0.15, y) })
      break
    case 'radiator':
      for (const x of between(-hx, hx, Math.min(80, w / 4), 40)) out.push({ d: line(x, -hy, x, hy) })
      break
    case 'electricPanel':
      out.push({ d: poly([[w * 0.05, -hy * 0.75], [-w * 0.08, d * 0.04], [w * 0.06, -d * 0.04], [-w * 0.05, hy * 0.75]], false) })
      break
    case 'gasHeater':
      out.push({ d: ellipse(0, hy * 0.15, m * 0.28, m * 0.28) }, { d: rect(-hx * 0.5, -hy * 0.8, w * 0.5, d * 0.18) })
      break
    case 'gasMeter':
      out.push({ d: ellipse(0, 0, m * 0.3, m * 0.3) }, { d: line(0, 0, m * 0.2, -m * 0.15) })
      break
    case 'box':
      out.push({ d: line(-hx, -hy, hx, hy) }, { d: line(hx, -hy, -hx, hy) })
      break
  }
  return out
}

/** Walking-line arrow along a polyline: the line, a dot at the start and an arrowhead at the end. */
function walkLine(pts: [number, number][], a: number): SymbolPath[] {
  const out: SymbolPath[] = [{ d: poly(pts, false) }]
  const [x0, y0] = pts[0]!
  out.push({ d: ellipse(x0, y0, a * 0.3, a * 0.3), fill: 'stroke' })
  const [xa, ya] = pts[pts.length - 2]!
  const [xb, yb] = pts[pts.length - 1]!
  const L = Math.hypot(xb - xa, yb - ya) || 1
  const ux = (xb - xa) / L
  const uy = (yb - ya) / L
  out.push({ d: poly([[xb - ux * a - uy * a * 0.7, yb - uy * a + ux * a * 0.7], [xb, yb], [xb - ux * a + uy * a * 0.7, yb - uy * a - ux * a * 0.7]], false) })
  return out
}

/** Treads of a straight flight between y0 (start) and y1 (end), across x0..x1, `k` steps. */
function flightY(x0: number, x1: number, y0: number, y1: number, k: number): SymbolPath[] {
  return Array.from({ length: Math.max(0, k - 1) }, (_, i) => ({ d: line(x0, y0 + ((i + 1) * (y1 - y0)) / k, x1, y0 + ((i + 1) * (y1 - y0)) / k) }))
}
function flightX(y0: number, y1: number, x0: number, x1: number, k: number): SymbolPath[] {
  return Array.from({ length: Math.max(0, k - 1) }, (_, i) => ({ d: line(x0 + ((i + 1) * (x1 - x0)) / k, y0, x0 + ((i + 1) * (x1 - x0)) / k, y1) }))
}

/**
 * Stairs (spec 6.4), going up from the front (y = +d/2) towards the back. Shapes: straight, 90° and
 * 180° turns with a landing or winders, spiral, attic ladder; `lift` and `hatch` are plan symbols only.
 */
export function stairsSymbol(w: number, d: number, params?: Block['params']): SymbolPath[] {
  const hx = w / 2
  const hy = d / 2
  const shape = String(params?.shape ?? 'straight')
  const n = Math.max(3, Math.min(60, Number(params?.treads) || Math.round(d / 280)))
  const a = Math.min(Math.min(w, d) * 0.08, 120)
  const out: SymbolPath[] = [{ d: rect(-hx, -hy, w, d) }]
  switch (shape) {
    case 'lLanding':
    case 'lWinder': {
      const f = Math.min(w, d) * 0.45 // flight width
      out[0] = { d: poly([[-hx, -hy], [hx, -hy], [hx, -hy + f], [-hx + f, -hy + f], [-hx + f, hy], [-hx, hy]]) }
      const run1 = d - f
      const run2 = w - f
      const k1 = Math.max(2, Math.round((n * run1) / (run1 + run2)))
      out.push(...flightY(-hx, -hx + f, hy, -hy + f, k1), ...flightX(-hy, -hy + f, -hx + f, hx, n - k1))
      out.push({ d: line(-hx, -hy + f, -hx + f, -hy + f) }, { d: line(-hx + f, -hy, -hx + f, -hy + f) })
      if (shape === 'lWinder') out.push({ d: line(-hx + f, -hy + f, -hx, -hy) }, { d: line(-hx + f, -hy + f, -hx + f * 0.4, -hy) }, { d: line(-hx + f, -hy + f, -hx, -hy + f * 0.4) })
      out.push(...walkLine([[-hx + f / 2, hy - a], [-hx + f / 2, -hy + f / 2], [hx - a, -hy + f / 2]], a))
      return out
    }
    case 'uLanding':
    case 'uWinder': {
      const f = w * 0.48
      const land = Math.min(f, d * 0.4)
      const run = d - land
      const k = Math.max(2, Math.round(n / 2))
      out.push(...flightY(-hx, -hx + f, hy, -hy + land, k), ...flightY(hx - f, hx, -hy + land, hy, n - k))
      out.push({ d: line(-hx, -hy + land, -hx + f, -hy + land) }, { d: line(hx - f, -hy + land, hx, -hy + land) })
      out.push({ d: line(-hx + f, -hy + land, -hx + f, hy) }, { d: line(hx - f, -hy + land, hx - f, hy) })
      if (shape === 'uWinder') out.push({ d: line(0, -hy + land, 0, -hy) }, { d: line(0, -hy + land, -hx, -hy) }, { d: line(0, -hy + land, hx, -hy) })
      void run
      out.push(...walkLine([[-hx + f / 2, hy - a], [-hx + f / 2, -hy + land / 2], [hx - f / 2, -hy + land / 2], [hx - f / 2, hy - a]], a))
      return out
    }
    case 'spiral': {
      out[0] = { d: ellipse(0, 0, hx, hy) }
      const r0 = Math.min(hx, hy) * 0.12
      out.push({ d: ellipse(0, 0, r0, r0) })
      const sweep = Math.PI * 1.5
      for (let i = 0; i <= n; i++) {
        const t = Math.PI / 2 + (i / n) * sweep
        out.push({ d: line(Math.cos(t) * r0, Math.sin(t) * r0 * (hy / hx), Math.cos(t) * hx, Math.sin(t) * hy) })
      }
      const rw = 0.6
      const pts: [number, number][] = []
      for (let i = 0; i <= 24; i++) {
        const t = Math.PI / 2 + (i / 24) * sweep * 0.95
        pts.push([Math.cos(t) * hx * rw, Math.sin(t) * hy * rw])
      }
      out.push(...walkLine(pts, a))
      return out
    }
    case 'ladder': {
      const rail = Math.min(w * 0.08, 60)
      out.push({ d: line(-hx + rail, -hy, -hx + rail, hy) }, { d: line(hx - rail, -hy, hx - rail, hy) })
      out.push(...flightY(-hx + rail, hx - rail, hy, -hy, n))
      out.push(...walkLine([[0, hy - a], [0, -hy + a]], a))
      return out
    }
    case 'lift': {
      const g = Math.min(w, d) * 0.1
      out.push({ d: rect(-hx + g, -hy + g, w - 2 * g, d - 2 * g) }, { d: line(-hx + g, -hy + g, hx - g, hy - g) }, { d: line(hx - g, -hy + g, -hx + g, hy - g) })
      return out
    }
    case 'hatch': {
      const g = Math.min(w, d) * 0.1
      out.push({ d: rect(-hx + g, -hy + g, w - 2 * g, d - 2 * g), dash: true }, { d: line(-hx, hy, hx, -hy) })
      return out
    }
    default: {
      out.push(...flightY(-hx, hx, hy, -hy, n))
      out.push(...walkLine([[0, hy - (d / n) / 2], [0, -hy + (d / n) / 2]], a))
      return out
    }
  }
}

/** Comfort of a stair (spec 6.4): riser height, tread going and the 2h + g rule. */
export interface StairsCalc {
  risers: number
  riser: number
  going: number
  /** Length of the walking line (mm). */
  walk: number
  warnings: string[]
}

export interface StairLimits {
  riserMin: number
  riserMax: number
  goingMin: number
}
export const DEFAULT_STAIR_LIMITS: StairLimits = { riserMin: 150, riserMax: 190, goingMin: 250 }

/** Riser height and tread depth of a stair with `treads` steps climbing `rise` mm. */
export function stairsCalc(b: Pick<Block, 'width' | 'depth' | 'params'>, rise: number, limits: StairLimits = DEFAULT_STAIR_LIMITS): StairsCalc {
  const shape = String(b.params?.shape ?? 'straight')
  const treads = Math.max(2, Number(b.params?.treads) || Math.round(b.depth / 280))
  const w = b.width
  const d = b.depth
  let walk: number
  if (shape === 'lLanding' || shape === 'lWinder') {
    const f = Math.min(w, d) * 0.45
    walk = d - f / 2 + w - f / 2
  } else if (shape === 'uLanding' || shape === 'uWinder') {
    const f = w * 0.48
    walk = 2 * d - Math.min(f, d * 0.4)
  } else if (shape === 'spiral') walk = Math.PI * 1.5 * Math.min(w, d) * 0.5 * 0.6
  else walk = d
  const risers = treads
  const riser = rise / risers
  const going = walk / Math.max(1, risers - 1)
  const warnings: string[] = []
  const relaxed = shape === 'ladder' || shape === 'spiral'
  if (riser > limits.riserMax && !(shape === 'ladder')) warnings.push(`Risers are ${Math.round(riser)} mm high: more than ${limits.riserMax} mm`)
  if (riser < limits.riserMin) warnings.push(`Risers are ${Math.round(riser)} mm high: less than ${limits.riserMin} mm`)
  if (going < limits.goingMin && !relaxed) warnings.push(`Treads are ${Math.round(going)} mm deep: less than ${limits.goingMin} mm`)
  const blondel = 2 * riser + going
  if (!relaxed && (blondel < 580 || blondel > 680)) warnings.push(`2 × riser + tread = ${Math.round(blondel)} mm, outside the comfortable 600–650 mm`)
  return { risers, riser, going, walk, warnings }
}

/** Outline of a block's footprint in world coordinates (round columns as a 32-gon). */
export function blockOutline(b: Pick<Block, 'x' | 'y' | 'width' | 'depth' | 'rotation' | 'kind' | 'params'>): Vec2[] {
  const round = (b.kind === 'column' && b.params?.shape === 'round') || ((b.kind === 'waterRiser' || b.kind === 'sewerRiser' || b.kind === 'heatingRiser' || b.kind === 'gasRiser'))
  if (!round) return blockCorners(b)
  const r = (b.rotation * Math.PI) / 180
  const c = Math.cos(r)
  const s = Math.sin(r)
  return Array.from({ length: 32 }, (_, i) => {
    const t = (i / 32) * Math.PI * 2
    const x = (Math.cos(t) * b.width) / 2
    const y = (Math.sin(t) * b.depth) / 2
    return { x: b.x + x * c - y * s, y: b.y + x * s + y * c }
  })
}

/** SVG transform that maps symbol-local coords to world coords (translate, rotate, mirror). */
export function blockTransform(b: Block): string {
  const t = `translate(${n(b.x)} ${n(b.y)})`
  const r = b.rotation ? ` rotate(${n(b.rotation)})` : ''
  return t + r + (b.mirrored ? ' scale(-1 1)' : '')
}

/** World-space footprint corners of a block (for hit testing / ghosts / export). */
export function blockCorners(b: Pick<Block, 'x' | 'y' | 'width' | 'depth' | 'rotation'>): Vec2[] {
  const a = (b.rotation * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  const hx = b.width / 2
  const hy = b.depth / 2
  return [
    [-hx, -hy],
    [hx, -hy],
    [hx, hy],
    [-hx, hy],
  ].map(([x, y]) => ({ x: b.x + x! * c - y! * s, y: b.y + x! * s + y! * c }))
}
