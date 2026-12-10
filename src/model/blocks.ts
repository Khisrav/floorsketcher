// Pure, framework-free furniture symbols. Local coordinates are centred at (0,0): x across the
// width, y across the depth (y-down). The "back" of the furniture (headboard, cistern, sofa back,
// wall side of a stove) is at y = -depth/2. Reused by the canvas, the library previews and export.
import type { Block, BlockKind, Vec2 } from './types'

export interface SymbolPath {
  /** SVG path data (local coords). */
  d: string
  /** 'none' (default): outline only. 'stroke': filled with the stroke colour (dots). */
  fill?: 'none' | 'stroke'
}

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

/** SVG path data of the symbol for a block, centred at (0,0). First path is always the footprint. */
export function blockSymbol(kind: BlockKind, width: number, depth: number): SymbolPath[] {
  const w = Math.max(1, width)
  const d = Math.max(1, depth)
  const hx = w / 2
  const hy = d / 2
  const out: SymbolPath[] = [{ d: rect(-hx, -hy, w, d) }]
  const m = Math.min(w, d)

  switch (kind) {
    case 'bed': {
      const gap = Math.min(w * 0.06, 90)
      const pw = (w - 3 * gap) / 2
      const ph = Math.min(d * 0.18, 450)
      const r = Math.min(pw, ph) * 0.25
      out.push({ d: rrect(-hx + gap, -hy + gap, pw, ph, r) })
      out.push({ d: rrect(hx - gap - pw, -hy + gap, pw, ph, r) })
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
    case 'column': {
      // a few hatch lines (the canvas and print draw columns with the wall hatch instead)
      const k = m / 4
      for (let t = -w - d; t <= w + d; t += k) {
        const x0 = Math.max(-hx, t - hy), x1 = Math.min(hx, t + hy)
        if (x1 - x0 > 1) out.push({ d: line(x0, x0 - t, x1, x1 - t) })
      }
      break
    }
    case 'box':
      out.push({ d: line(-hx, -hy, hx, hy) }, { d: line(hx, -hy, -hx, hy) })
      break
  }
  return out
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
