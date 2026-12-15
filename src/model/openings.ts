import type { Opening, Vec2 } from './types'
import { nicheDepth } from './defaults'
import type { WallGraph } from '../geometry/walls'
import { add, dist, norm, perp, scale, sub } from '../geometry/vec'
import { arcClosest, arcPoint, arcTangent, wallArc, type Arc } from '../geometry/arc'

export interface OpeningFrame {
  /** Centre of the opening on the wall centre line. */
  center: Vec2
  /** Unit direction of the wall a->b (at the centre, for a curved wall). */
  dir: Vec2
  /** Unit left normal (perp(dir)). */
  normal: Vec2
  width: number
  thickness: number
  /** Jamb points on the centre line: start (towards a) and end (towards b). */
  start: Vec2
  end: Vec2
  /** Outline of the opening through the full wall thickness (follows the arc of a curved wall). */
  rect: Vec2[]
  wallLength: number
  /** Curved wall: its arc, and the arc length from a to the start jamb. */
  arc?: Arc
  s0?: number
}

/** Point `along` mm from the start jamb along the wall and `across` mm along its left normal there. */
export function framePoint(f: OpeningFrame, along: number, across: number): Vec2 {
  if (f.arc) return arcPoint(f.arc, (f.s0! + along) / f.arc.length, across)
  return add(add(f.start, scale(f.dir, along)), scale(f.normal, across))
}

/** Points along the wall from a0 to a1 at a fixed offset `across` (2 for straight walls, more on arcs). */
export function frameRun(f: OpeningFrame, a0: number, a1: number, across: number): Vec2[] {
  const n = f.arc ? Math.max(1, Math.min(32, Math.ceil(Math.abs(a1 - a0) / 100))) : 1
  const out: Vec2[] = []
  for (let k = 0; k <= n; k++) out.push(framePoint(f, a0 + ((a1 - a0) * k) / n, across))
  return out
}

/** Geometry of an opening placed on its wall (null if the wall is gone). */
export function openingFrame(g: WallGraph, o: Opening): OpeningFrame | null {
  const w = g.walls[o.wallId]
  if (!w) return null
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  if (!a || !b) return null
  const ht = w.thickness / 2
  const arc = wallArc(g, w)
  if (arc) {
    const L = arc.length
    const offset = clampOffset(o.offset, o.width, L)
    const hw = o.width / 2
    const s0 = offset - hw
    const dir = arcTangent(arc, offset / L)
    const f: OpeningFrame = {
      center: arcPoint(arc, offset / L),
      dir,
      normal: perp(dir),
      width: o.width,
      thickness: w.thickness,
      start: arcPoint(arc, s0 / L),
      end: arcPoint(arc, (offset + hw) / L),
      rect: [],
      wallLength: L,
      arc,
      s0,
    }
    f.rect = [...frameRun(f, 0, o.width, ht), ...frameRun(f, o.width, 0, -ht)]
    return f
  }
  const L = dist(a, b)
  if (L < 1) return null
  const dir = norm(sub(b, a))
  const normal = perp(dir)
  const offset = clampOffset(o.offset, o.width, L)
  const center = add(a, scale(dir, offset))
  const hw = o.width / 2
  const start = add(center, scale(dir, -hw))
  const end = add(center, scale(dir, hw))
  const rect = [
    add(start, scale(normal, ht)),
    add(end, scale(normal, ht)),
    add(end, scale(normal, -ht)),
    add(start, scale(normal, -ht)),
  ]
  return { center, dir, normal, width: o.width, thickness: w.thickness, start, end, rect, wallLength: L }
}

/** Keep an opening fully on its wall. */
export function clampOffset(offset: number, width: number, wallLength: number): number {
  const hw = width / 2
  if (wallLength <= width) return wallLength / 2
  return Math.min(wallLength - hw, Math.max(hw, offset))
}

/** Distance along wall (from node a; arc length on a curved wall) of the projection of p onto the
 *  wall axis, clamped so an opening of `width` stays on the wall. Used by placement tools and by
 *  dragging (slide along wall). */
export function offsetAlongWall(g: WallGraph, wallId: string, p: Vec2, width: number): number | null {
  const w = g.walls[wallId]
  if (!w) return null
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  if (!a || !b) return null
  const arc = wallArc(g, w)
  if (arc) return clampOffset(arcClosest(arc, p).along, width, arc.length)
  const L = dist(a, b)
  if (L < 1) return null
  const dir = norm(sub(b, a))
  const t = (p.x - a.x) * dir.x + (p.y - a.y) * dir.y
  return clampOffset(t, width, L)
}

/** Which side of the wall (a->b) point p lies on: +1 left (perp side), -1 right. */
export function sideOfWall(g: WallGraph, wallId: string, p: Vec2): 1 | -1 {
  const w = g.walls[wallId]
  const arc = wallArc(g, w)
  if (arc) {
    // the left side of travel is towards the centre when the arc turns with positive sweep
    const r = Math.hypot(p.x - arc.center.x, p.y - arc.center.y)
    return (arc.radius - r) * Math.sign(arc.sweep) >= 0 ? 1 : -1
  }
  const a = g.nodes[w.a]
  const b = g.nodes[w.b]
  const n = perp(sub(b, a))
  return (p.x - a.x) * n.x + (p.y - a.y) * n.y >= 0 ? 1 : -1
}

// ---------------------------------------------------------------------------------------------
// Plan symbols (pure; shared by the canvas layer, export modules and the placement tools)
// ---------------------------------------------------------------------------------------------

export interface SymbolLine {
  a: Vec2
  b: Vec2
}
export interface SymbolArc {
  center: Vec2
  radius: number
  /** Radians (world, y-down). The arc always spans 90 degrees: sweep = end - start (+/- PI/2). */
  start: number
  end: number
  from: Vec2
  to: Vec2
}
export interface OpeningSymbol {
  kind: Opening['kind']
  /** Polygon that cuts the wall (4 points; 6 for a window with splayed reveals). */
  cut: Vec2[]
  /** Hairlines (jambs, door leaf, window glazing lines). */
  lines: SymbolLine[]
  /** Door swing arcs (quarter circles; empty for windows and niches). */
  arcs: SymbolArc[]
}

/** Frame depth of a window in a wall of thickness `t` (mm). */
export const windowFrameDepth = (t: number) => Math.min(70, t * 0.45)

/** Standard plan symbol of an opening in world coordinates (null if the wall is gone). */
export function openingSymbol(g: WallGraph, o: Opening): OpeningSymbol | null {
  const f = openingFrame(g, o)
  if (!f) return null
  if (o.kind === 'window') return windowSymbol(f, o)
  if (o.kind === 'niche') return nicheSymbol(f, o)
  return doorSymbol(f, o)
}

const at = framePoint

/** Line(s) along the wall from a0 to a1 at offset `across` (one chord per sample step on an arc). */
function run(f: OpeningFrame, a0: number, a1: number, across: number): SymbolLine[] {
  const p = frameRun(f, a0, a1, across)
  const out: SymbolLine[] = []
  for (let i = 0; i + 1 < p.length; i++) out.push({ a: p[i], b: p[i + 1] })
  return out
}

function seg(a: Vec2, b: Vec2): SymbolLine {
  return { a, b }
}

/** Outline of a rectangle given by two along-ranges and two across-ranges, as 4 lines. */
function box(f: OpeningFrame, a0: number, a1: number, c0: number, c1: number): SymbolLine[] {
  const p = [at(f, a0, c0), at(f, a1, c0), at(f, a1, c1), at(f, a0, c1)]
  return [seg(p[0], p[1]), seg(p[1], p[2]), seg(p[2], p[3]), seg(p[3], p[0])]
}

/** Quarter arc around `center` from `from` to `to` (both at `radius`). */
function quarter(center: Vec2, from: Vec2, to: Vec2): SymbolArc {
  const start = Math.atan2(from.y - center.y, from.x - center.x)
  const cr = (from.x - center.x) * (to.y - center.y) - (from.y - center.y) * (to.x - center.x)
  return { center, radius: dist(center, from), start, end: start + (cr >= 0 ? Math.PI / 2 : -Math.PI / 2), from, to }
}

function jambs(f: OpeningFrame, ht: number): SymbolLine[] {
  return [seg(at(f, 0, ht), at(f, 0, -ht)), seg(at(f, f.width, ht), at(f, f.width, -ht))]
}

const LEAF = 40

function doorSymbol(f: OpeningFrame, o: Opening): OpeningSymbol {
  const ht = f.thickness / 2
  const w = f.width
  const s = o.side
  const lines = jambs(f, ht)
  const arcs: SymbolArc[] = []
  const style = o.style ?? 'single'
  // along-position of the hinge jamb and the direction (+1/-1) from it towards the free jamb
  const h0 = o.hinge === 'start' ? 0 : w
  const hd = o.hinge === 'start' ? 1 : -1
  /** Swing leaf of length `len` hinged at along-position `a0`, closing towards direction `d`. */
  const swing = (a0: number, d: number, len: number, glazed = false) => {
    // the leaf closes onto the chord from the hinge to the free jamb (the wall itself on a straight wall)
    const hinge = at(f, a0, 0)
    const free = at(f, a0 + d * len, 0)
    const L = dist(hinge, free)
    const u = scale(sub(free, hinge), 1 / L)
    const tip = add(hinge, scale(perp(u), d * s * L))
    lines.push(seg(hinge, tip))
    if (glazed) {
      const off = scale(u, LEAF)
      lines.push(seg(add(hinge, off), add(tip, off)), seg(tip, add(tip, off)))
    }
    arcs.push(quarter(hinge, tip, free))
  }
  switch (style) {
    case 'single':
      swing(h0, hd, w)
      break
    case 'balcony':
      swing(h0, hd, w, true)
      // glazing line of the fixed frame across the opening
      lines.push(...run(f, 0, w, 0))
      break
    case 'double':
      swing(0, 1, w / 2)
      swing(w, -1, w / 2)
      break
    case 'sliding': {
      // a surface-mounted leaf in front of the wall face, sliding towards the hinge side
      const c0 = s * (ht + 15)
      const c1 = s * (ht + 15 + LEAF)
      lines.push(...box(f, -50, w + 50, c0, c1))
      const ay = s * (ht + 15 + LEAF + 90)
      const a1 = w / 2 - hd * w * 0.3
      lines.push(seg(at(f, w / 2 + hd * w * 0.1, ay), at(f, a1, ay)))
      lines.push(seg(at(f, a1, ay), at(f, a1 + hd * 60, ay + s * 35)), seg(at(f, a1, ay), at(f, a1 + hd * 60, ay - s * 35)))
      break
    }
    case 'pocket': {
      // the leaf drawn half open, sliding into a pocket inside the wall on the hinge side
      const hl = LEAF / 2
      const a0 = h0 + hd * w / 2
      const a1 = h0 - hd * w / 2
      lines.push(...box(f, Math.min(a0, a1), Math.max(a0, a1), -hl, hl))
      const p1 = h0 - hd * w
      lines.push(seg(at(f, h0, hl + 15), at(f, p1, hl + 15)), seg(at(f, h0, -hl - 15), at(f, p1, -hl - 15)))
      lines.push(seg(at(f, p1, hl + 15), at(f, p1, -hl - 15)))
      break
    }
    case 'bifold': {
      // two pairs of folding panels, each pair folded half open against its jamb
      const p = w / 4
      const out = s * p * Math.sqrt(3) / 2
      for (const [a0, d] of [[0, 1], [w, -1]] as const) {
        const apex = at(f, a0 + d * p / 2, out)
        lines.push(seg(at(f, a0, 0), apex), seg(apex, at(f, a0 + d * p, 0)))
      }
      break
    }
    case 'doorway':
      break
  }
  return { kind: o.kind, cut: f.rect, lines, arcs }
}

function windowSymbol(f: OpeningFrame, o: Opening): OpeningSymbol {
  const ht = f.thickness / 2
  const w = f.width
  const s = o.side // interior (room) side
  const style = o.windowStyle ?? 'standard'
  const F = windowFrameDepth(f.thickness)
  const reveal = o.reveal !== undefined && o.reveal > 0 ? Math.min(o.reveal, f.thickness - F) : ht - F / 2
  const fi = s * (ht - reveal) // interior face of the frame
  const fe = fi - s * F // exterior face of the frame
  const splay = Math.tan(((Math.min(Math.max(o.revealAngle ?? 0, 0), 60)) * Math.PI) / 180) * reveal
  const inner = s * ht
  const outer = -s * ht
  const arcs: SymbolArc[] = []
  if (style === 'opening') {
    // a plain hole: straight jambs and the faces only
    const lines = [seg(at(f, 0, outer), at(f, 0, inner)), seg(at(f, w, outer), at(f, w, inner))]
    return { kind: o.kind, cut: f.rect, lines, arcs }
  }
  const lines: SymbolLine[] = [
    // jambs: straight outside the frame, splayed between the frame and the room
    seg(at(f, 0, outer), at(f, 0, fi)),
    seg(at(f, w, outer), at(f, w, fi)),
    seg(at(f, 0, fi), at(f, -splay, inner)),
    seg(at(f, w, fi), at(f, w + splay, inner)),
    // frame and glazing
    ...run(f, 0, w, fi),
    ...run(f, 0, w, fe),
    ...run(f, 0, w, (fi + fe) / 2),
    // outside face (drip)
    ...run(f, 0, w, outer),
  ]
  /** A glazed leaf hinged at along-position `a0`, `len` long, opening into the room towards `d`. */
  const leaf = (a0: number, d: number, len: number) => {
    const hinge = at(f, a0, fi)
    const free = at(f, a0 + d * len, fi)
    const L = dist(hinge, free)
    const u = scale(sub(free, hinge), 1 / L)
    const tip = add(hinge, scale(perp(u), d * s * L))
    lines.push(seg(hinge, tip))
    arcs.push(quarter(hinge, tip, free))
  }
  // panel divisions across the frame
  const panels = style === 'french4' ? 4 : Math.max(1, Math.round(o.panels ?? 1))
  for (let i = 1; i < panels; i++) lines.push(seg(at(f, (w * i) / panels, fi), at(f, (w * i) / panels, fe)))
  if (style === 'balconyBlock') {
    // the door part on the hinge side, swinging into the room; a mullion between door and window
    const dw = Math.min(o.doorWidth ?? 800, w - 100)
    const atStart = o.hinge === 'start'
    const m = atStart ? dw : w - dw
    lines.push(seg(at(f, m, fi), at(f, m, fe)))
    leaf(atStart ? 0 : w, atStart ? 1 : -1, dw)
  } else if (style === 'frenchHinged') {
    leaf(0, 1, w / 2)
    leaf(w, -1, w / 2)
  } else if (style === 'frenchSliding') {
    // two panels overlapping in the middle, one in front of the other
    const mid = (fi + fe) / 2
    lines.push(...run(f, w * 0.05, w * 0.55, mid + s * F * 0.25), ...run(f, w * 0.45, w * 0.95, mid - s * F * 0.25))
  }
  const sd = o.sillDepth ?? 0
  if (sd > 0 && style !== 'frenchHinged' && style !== 'frenchSliding' && style !== 'french4') {
    const over = 40 // the board runs a little past the reveals
    const a0 = -splay - over
    const a1 = w + splay + over
    lines.push(seg(at(f, a0, inner), at(f, a0, inner + s * sd)), ...run(f, a0, a1, inner + s * sd))
    lines.push(seg(at(f, a1, inner + s * sd), at(f, a1, inner)), ...run(f, a0, -splay, inner), ...run(f, w + splay, a1, inner))
  }
  lines.push(...run(f, -splay, w + splay, inner))
  const cut = [...frameRun(f, 0, w, outer), at(f, w, fi), ...frameRun(f, w + splay, -splay, inner), at(f, 0, fi)]
  return { kind: o.kind, cut, lines, arcs }
}

function nicheSymbol(f: OpeningFrame, o: Opening): OpeningSymbol {
  const ht = f.thickness / 2
  const w = f.width
  const s = o.side
  const back = s * (ht - nicheDepth(o, f.thickness))
  const face = s * ht
  const lines = [seg(at(f, 0, face), at(f, 0, back)), ...run(f, 0, w, back), seg(at(f, w, back), at(f, w, face))]
  return { kind: o.kind, cut: [...frameRun(f, 0, w, face), ...frameRun(f, w, 0, back)], lines, arcs: [] }
}

/** Corner points of an opening where it meets the wall faces (only the niche's own face for a niche). */
export function openingFaceCorners(g: WallGraph, o: Opening): Vec2[] {
  const f = openingFrame(g, o)
  if (!f) return []
  const ht = f.thickness / 2
  if (o.kind !== 'niche') return [at(f, 0, ht), at(f, f.width, ht), at(f, f.width, -ht), at(f, 0, -ht)]
  return [at(f, 0, ht * o.side), at(f, f.width, ht * o.side)]
}

/** Does [offset-width/2, offset+width/2] overlap another opening on the wall? */
export function overlapsOpening(
  openings: Record<string, Opening>,
  wallId: string,
  offset: number,
  width: number,
  wallLength: number,
  excludeId?: string,
): boolean {
  const c = clampOffset(offset, width, wallLength)
  for (const id in openings) {
    const o = openings[id]
    if (o.wallId !== wallId || id === excludeId) continue
    const oc = clampOffset(o.offset, o.width, wallLength)
    if (Math.abs(c - oc) < (width + o.width) / 2 - 1e-6) return true
  }
  return false
}

/** Nearest non-overlapping offset to `offset` (nudging next to neighbours), or null if none within `maxShift`. */
export function resolveOffset(
  openings: Record<string, Opening>,
  wallId: string,
  offset: number,
  width: number,
  wallLength: number,
  excludeId?: string,
  maxShift = width,
): number | null {
  const want = clampOffset(offset, width, wallLength)
  const cands = [want]
  for (const id in openings) {
    const o = openings[id]
    if (o.wallId !== wallId || id === excludeId) continue
    const oc = clampOffset(o.offset, o.width, wallLength)
    const d = (o.width + width) / 2
    cands.push(clampOffset(oc - d, width, wallLength), clampOffset(oc + d, width, wallLength))
  }
  let best: number | null = null
  for (const c of cands) {
    if (overlapsOpening(openings, wallId, c, width, wallLength, excludeId)) continue
    if (Math.abs(c - want) > maxShift) continue
    if (best === null || Math.abs(c - want) < Math.abs(best - want)) best = c
  }
  return best
}

/** Snap an offset to the wall midpoint when within `midTol`, else to whole 10 mm. */
export function snapOffset(offset: number, wallLength: number, midTol: number): number {
  if (Math.abs(offset - wallLength / 2) <= midTol) return wallLength / 2
  return Math.round(offset / 10) * 10
}
