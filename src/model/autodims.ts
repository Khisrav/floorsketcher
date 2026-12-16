// Automatic dimensions and tags: derived from the document on every change, never stored.
// Dimension ids are prefixed `auto-` and stable for as long as the entity they measure exists, so the
// user can hide single ones (DocSettings.hiddenAutoDims). Shared by the canvas, hit testing and export.
import type { Block, DocSettings, Dimension, Id, LayerId, Opening, Vec2 } from './types'
import type { WallGraph, WallOutline } from '../geometry/walls'
import type { DetectedRoom } from '../geometry/rooms'
import { hitWallOutline } from '../geometry/walls'
import { pointInPolygon, polygonBounds } from '../geometry/polygon'
import { add, dist, dot, norm, perp, scale, sub } from '../geometry/vec'
import { AUTO_DIM_OFFSET_FAR, AUTO_DIM_OFFSET_NEAR, DIM_TEXT_SIZE } from './dimensions'
import { openingFrame, clampOffset, openingFaceCorners } from './openings'
import { blockHeight, isStructural, nicheDepth, openingHeight, openingSill } from './defaults'
import { blockCategory } from './sheets'
import { formatLength } from './units'
import { arcPoint, pathOfWall, pathPoint, pathTangent, type Arc } from '../geometry/arc'

/** Distance of outer-face chains from the face (mm). */
export const AUTO_FACE_OFFSET = 450
/** Distance of room inner-face chains from the face, into the room (mm). */
export const AUTO_ROOM_OFFSET = 350
/** Extra distance of the overall chains when outer-face chains are shown (mm). */
const OVERALL_SHIFT = 300
/** Room faces shorter than this get no dimension (mm). */
const MIN_FACE = 250
/** Text heights (world mm at 1:100). */
export const TAG_SIZE = 130
export const THICKNESS_TAG_SIZE = 110
/** Furthest wall that furniture clearance dims look for (mm). */
const CLEARANCE_RANGE = 6000

/**
 * Whether automatic dimensions are worth drawing at a zoom (px per mm): below ~4 px text they are
 * unreadable noise (and costly on big plans), so the canvas skips them and they are not clickable.
 */
export const autoDimsReadable = (zoom: number) => zoom * DIM_TEXT_SIZE >= 4

/** A short label drawn centred on `center`, rotated by `angle` degrees (SVG rotate). */
export interface AutoTag {
  id: string
  center: Vec2
  angle: number
  text: string
  size: number
}

export interface AutoAnnotations {
  dims: Dimension[]
  tags: AutoTag[]
}

/** The parts of the document the automatic annotations need (the Pinia store satisfies this). */
export interface AutoSource {
  graph: WallGraph
  outlines: Map<Id, WallOutline>
  detectedRooms: DetectedRoom[]
  openings: Record<Id, Opening>
  blocks: Record<Id, Block>
  settings: DocSettings
}

/**
 * Document layer an automatic dimension or tag belongs to besides 'annotations' (hidden with it),
 * from its id prefix: opening tags/reveals -> openings, furniture sizes -> furniture, thickness -> walls.
 */
export function autoLayerOf(id: string): LayerId | null {
  if (id.startsWith('auto-otag:') || id.startsWith('auto-reveal:')) return 'openings'
  if (id.startsWith('auto-ssize:') || id.startsWith('auto-arc:')) return 'walls'
  if (id.startsWith('auto-fsize:')) return 'furniture'
  if (id.startsWith('auto-thk:')) return 'walls'
  return null
}

/** Drop annotations whose owning layer is hidden. */
export function visibleAutoAnnotations(a: AutoAnnotations, visible: (l: LayerId) => boolean): AutoAnnotations {
  const ok = (id: string) => {
    const l = autoLayerOf(id)
    return !l || visible(l)
  }
  return { dims: a.dims.filter((d) => ok(d.id)), tags: a.tags.filter((t) => ok(t.id)) }
}

// ---------------------------------------------------------------------------------------------
// Overall dimensions (plan bbox)
// ---------------------------------------------------------------------------------------------

/**
 * Overall size of the plan's outer wall faces on the bottom and right sides, plus chains through the
 * wall-node (axis) positions between the bbox edges on the near row. The opposite sides would repeat
 * exactly the same numbers, so they are left out. Ids: `auto-h`, `auto-h-chain`, `auto-v`, `auto-v-chain`.
 */
export function computeAutoDimensions(
  graph: WallGraph,
  outlines: Map<Id, WallOutline>,
  near = AUTO_DIM_OFFSET_NEAR,
  far = AUTO_DIM_OFFSET_FAR,
): Dimension[] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const o of outlines.values()) {
    for (const p of o.polygon) {
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.y < minY) minY = p.y
      if (p.y > maxY) maxY = p.y
    }
  }
  if (!isFinite(minX) || maxX - minX < 1 || maxY - minY < 1) return []
  const out: Dimension[] = []
  const inner = (vals: number[], lo: number, hi: number) => {
    const s = [...new Set(vals.map((v) => Math.round(v)))].sort((a, b) => a - b).filter((v) => v > lo + 50 && v < hi - 50)
    const res: number[] = []
    for (const v of s) if (!res.length || v - res[res.length - 1] > 50) res.push(v)
    return res
  }
  const nodes = Object.values(graph.nodes)
  const xs = inner(nodes.map((n) => n.x), minX, maxX)
  const ys = inner(nodes.map((n) => n.y), minY, maxY)
  const P = (x: number, y: number): Vec2 => ({ x, y })
  // horizontal dims: the normal points down (+y), so a positive offset puts them below the plan
  if (xs.length) out.push({ id: 'auto-h-chain', kind: 'horizontal', points: [minX, ...xs, maxX].map((x) => P(x, maxY)), offset: near })
  out.push({ id: 'auto-h', kind: 'horizontal', points: [P(minX, maxY), P(maxX, maxY)], offset: far })
  // vertical dims: the normal points left (-x), so a negative offset puts them right of the plan
  if (ys.length) out.push({ id: 'auto-v-chain', kind: 'vertical', points: [minY, ...ys, maxY].map((y) => P(maxX, y)), offset: -near })
  out.push({ id: 'auto-v', kind: 'vertical', points: [P(maxX, minY), P(maxX, maxY)], offset: -far })
  return out
}

// ---------------------------------------------------------------------------------------------
// Redundancy: parallel dimensions that measure the same span with the same stops
// ---------------------------------------------------------------------------------------------

/** Measuring direction of a dimension, oriented canonically (x > 0, or x = 0 and y > 0). */
function measureDir(d: Dimension): Vec2 | null {
  if (d.kind === 'horizontal') return { x: 1, y: 0 }
  if (d.kind === 'vertical') return { x: 0, y: 1 }
  const v = sub(d.points[d.points.length - 1], d.points[0])
  if (Math.hypot(v.x, v.y) < 1e-9) return null
  const u = norm(v)
  return u.x > 1e-9 || (Math.abs(u.x) <= 1e-9 && u.y > 0) ? u : scale(u, -1)
}

/**
 * Whether two dimensions say the same thing: parallel, and their points fall on the same positions
 * along that direction (so one is the other moved sideways, e.g. the two opposite faces of a rectangle).
 */
export function sameMeasure(a: Dimension, b: Dimension): boolean {
  if (a.points.length !== b.points.length) return false
  const da = measureDir(a)
  const db = measureDir(b)
  if (!da || !db || Math.abs(da.x * db.y - da.y * db.x) > 1e-4) return false
  const ta = a.points.map((p) => dot(p, da)).sort((x, y) => x - y)
  const tb = b.points.map((p) => dot(p, da)).sort((x, y) => x - y)
  return ta.every((t, i) => Math.abs(t - tb[i]) < 1)
}

/**
 * Drop dimensions that repeat another one (see sameMeasure), and any that repeat one of `already`.
 * Of a repeating pair the one further down (horizontal) / further right (vertical) is kept, matching
 * the side the overall dimensions are on.
 */
function dropRepeats(list: Dimension[], already: Dimension[] = []): Dimension[] {
  const rank = (d: Dimension) => {
    const u = measureDir(d) ?? { x: 1, y: 0 }
    const m = scale(add(d.points[0], d.points[d.points.length - 1]), 0.5)
    return Math.abs(u.x) >= Math.abs(u.y) ? m.y : m.x
  }
  const kept: Dimension[] = []
  for (const d of [...list].sort((a, b) => rank(b) - rank(a))) {
    if (already.some((x) => sameMeasure(d, x)) || kept.some((x) => sameMeasure(d, x))) continue
    kept.push(d)
  }
  // keep the original order (stable ids / rendering order)
  const ok = new Set(kept)
  return list.filter((d) => ok.has(d))
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

/** Angle (deg) of a direction, flipped so text along it reads left-to-right / bottom-up. */
export function readableAngle(d: Vec2): number {
  let a = (Math.atan2(d.y, d.x) * 180) / Math.PI
  if (a > 90.01 || a <= -90) a += 180
  if (a > 180) a -= 360
  return a
}

/** Baseline anchor (text-anchor middle) that centres a tag vertically on its `center`. */
export function tagBaseline(t: Pick<AutoTag, 'center' | 'angle' | 'size'>): Vec2 {
  const a = (t.angle * Math.PI) / 180
  // local "down" of rotated text in y-down world coordinates
  return add(t.center, scale({ x: -Math.sin(a), y: Math.cos(a) }, t.size * 0.35))
}

/** Points along a segment p->q at parameter t (mm), sorted, deduplicated, strictly inside (1 mm). */
function sortedInside(p: Vec2, dir: Vec2, L: number, pts: Vec2[]): Vec2[] {
  const ts = pts
    .map((x) => ({ x, t: dot(sub(x, p), dir) }))
    .filter((e) => e.t > 1 && e.t < L - 1)
    .sort((a, b) => a.t - b.t)
  const out: Vec2[] = []
  let last = -Infinity
  for (const e of ts) {
    if (e.t - last < 1) continue
    out.push(add(p, scale(dir, e.t)))
    last = e.t
  }
  return out
}

/** Distance from point x to the infinite line through p with unit direction dir. */
const lineDist = (x: Vec2, p: Vec2, dir: Vec2) => Math.abs(dot(sub(x, p), perp(dir)))

/** Jamb corner points of an opening on the wall faces it breaks (both faces; a niche only its own). */
const jambCorners = openingFaceCorners

/** Side (+1 left of a->b, -1 right) of an opening's wall that faces a room, if exactly one does. */
function roomSide(graph: WallGraph, rooms: DetectedRoom[], o: Opening): 1 | -1 | null {
  const f = openingFrame(graph, o)
  if (!f) return null
  const probe = (s: number) => add(f.center, scale(f.normal, s * (f.thickness / 2 + 200)))
  const inL = rooms.some((r) => pointInPolygon(probe(1), r.innerPolygon))
  const inR = rooms.some((r) => pointInPolygon(probe(-1), r.innerPolygon))
  if (inL && !inR) return 1
  if (inR && !inL) return -1
  return null
}

// ---------------------------------------------------------------------------------------------
// Outer wall faces
// ---------------------------------------------------------------------------------------------

interface Face {
  p: Vec2
  q: Vec2
  dir: Vec2
  /** +1 = left face of the wall (a->b), -1 = right face. */
  side: 1 | -1
  wallId: Id
}

/**
 * Wall faces that look onto the outside (neither into a room nor into another wall). A wall with both
 * faces outside (free-standing, or a plan with no closed rooms yet) only keeps the face that points
 * away from the plan centre. Each face runs so that perp(dir) points away from the wall.
 */
function exteriorFaces(src: AutoSource): Face[] {
  const { graph, outlines, detectedRooms } = src
  let cx = 0, cy = 0, n = 0
  for (const id in graph.nodes) {
    cx += graph.nodes[id].x
    cy += graph.nodes[id].y
    n++
  }
  const centre = { x: cx / Math.max(n, 1), y: cy / Math.max(n, 1) }
  const boxes = detectedRooms.map((r) => polygonBounds(r.innerPolygon))
  const inRoom = (p: Vec2) =>
    detectedRooms.some((r, i) => {
      const b = boxes[i]
      return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY && pointInPolygon(p, r.innerPolygon)
    })
  const outside = (p: Vec2) => !inRoom(p) && hitWallOutline(outlines, p) === null
  const faces: Face[] = []
  for (const [wallId, o] of outlines) {
    const w = graph.walls[wallId]
    // curved faces get a radius / length tag instead (curvedWallTags)
    if (!w || o.arc) continue
    const left: Face = { p: o.aLeft, q: o.bLeft, dir: norm(sub(o.bLeft, o.aLeft)), side: 1, wallId }
    const right: Face = { p: o.bRight, q: o.aRight, dir: norm(sub(o.aRight, o.bRight)), side: -1, wallId }
    const cand: Face[] = []
    for (const f of [left, right]) {
      if (dist(f.p, f.q) < MIN_FACE) continue
      const m = scale(add(f.p, f.q), 0.5)
      if (outside(add(m, scale(perp(f.dir), 60)))) cand.push(f)
    }
    if (cand.length === 2) {
      const away = (f: Face) => dot(perp(f.dir), sub(scale(add(f.p, f.q), 0.5), centre))
      faces.push(away(cand[0]) >= away(cand[1]) ? cand[0] : cand[1])
    } else faces.push(...cand)
  }
  return faces
}

/** Join collinear faces that continue each other (outer face of walls split at T-junctions). */
function chainFaces(faces: Face[]): Face[][] {
  const next = new Map<number, number>()
  const hasPrev = new Set<number>()
  for (let i = 0; i < faces.length; i++) {
    for (let j = 0; j < faces.length; j++) {
      if (i === j || hasPrev.has(j)) continue
      const a = faces[i], b = faces[j]
      if (dist(a.q, b.p) < 0.5 && dot(a.dir, b.dir) > 1 - 1e-6) {
        next.set(i, j)
        hasPrev.add(j)
        break
      }
    }
  }
  const chains: Face[][] = []
  const used = new Set<number>()
  const walk = (start: number) => {
    const c: Face[] = []
    for (let i: number | undefined = start; i !== undefined && !used.has(i); i = next.get(i)) {
      used.add(i)
      c.push(faces[i])
    }
    if (c.length) chains.push(c)
  }
  for (let i = 0; i < faces.length; i++) if (!hasPrev.has(i)) walk(i)
  for (let i = 0; i < faces.length; i++) if (!used.has(i)) walk(i) // (cycles cannot be collinear; safety)
  return chains
}

function exteriorDims(src: AutoSource): Dimension[] {
  const byWall = new Map<Id, Opening[]>()
  for (const id in src.openings) {
    const o = src.openings[id]
    let l = byWall.get(o.wallId)
    if (!l) byWall.set(o.wallId, (l = []))
    l.push(o)
  }
  const out: Dimension[] = []
  for (const chain of chainFaces(exteriorFaces(src))) {
    const p = chain[0].p
    const q = chain[chain.length - 1].q
    const dir = chain[0].dir
    const L = dist(p, q)
    const jambs: Vec2[] = []
    for (const f of chain) for (const o of byWall.get(f.wallId) ?? []) for (const c of jambCorners(src.graph, o)) if (lineDist(c, p, dir) < 1) jambs.push(c)
    out.push({
      id: `auto-ext:${chain[0].wallId}:${chain[0].side}`,
      kind: 'aligned',
      points: [p, ...sortedInside(p, dir, L, jambs), q],
      offset: AUTO_FACE_OFFSET,
    })
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Room inner faces
// ---------------------------------------------------------------------------------------------

/** Drop duplicate and collinear vertices of a closed polygon. */
function simplify(pts: Vec2[]): Vec2[] {
  let cur = pts.filter((p, i) => dist(p, pts[(i + 1) % pts.length]) > 0.5)
  for (let changed = true; changed && cur.length > 3; ) {
    changed = false
    for (let i = 0; i < cur.length; i++) {
      const a = cur[(i + cur.length - 1) % cur.length], b = cur[i], c = cur[(i + 1) % cur.length]
      const u = norm(sub(b, a)), v = norm(sub(c, b))
      if (Math.abs(u.x * v.y - u.y * v.x) < 1e-6 && dot(u, v) > 0) {
        cur = cur.filter((_, j) => j !== i)
        changed = true
        break
      }
    }
  }
  return cur
}

function roomDims(src: AutoSource): Dimension[] {
  const out: Dimension[] = []
  for (const room of src.detectedRooms) {
    const dims: Dimension[] = []
    const poly = simplify(room.innerPolygon)
    if (poly.length < 3) continue
    const walls = new Set(room.wallIds)
    // faces of curved walls around the room: their polygon edges are arc chords, not wall faces
    const curved: { arc: Arc; r: number[] }[] = []
    for (const id of walls) {
      const arc = src.outlines.get(id)?.arc
      const w = src.graph.walls[id]
      if (arc && w) curved.push({ arc, r: [arc.radius - w.thickness / 2, arc.radius + w.thickness / 2] })
    }
    const onCurve = (p: Vec2, q: Vec2) =>
      curved.some(({ arc, r }) => {
        const dp = dist(p, arc.center)
        const dq = dist(q, arc.center)
        return r.some((x) => Math.abs(dp - x) < 2 && Math.abs(dq - x) < 2)
      })
    const corners: Vec2[] = []
    for (const id in src.openings) if (walls.has(src.openings[id].wallId)) corners.push(...jambCorners(src.graph, src.openings[id]))
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length]
      const L = dist(p, q)
      if (L < MIN_FACE || (curved.length && onCurve(p, q))) continue
      const dir = norm(sub(q, p))
      const m = scale(add(p, q), 0.5)
      const inward = pointInPolygon(add(m, scale(perp(dir), 20)), room.innerPolygon) ? 1 : -1
      const onEdge = corners.filter((c) => lineDist(c, p, dir) < 1)
      dims.push({
        id: `auto-room:${room.key}:${i}`,
        kind: 'aligned',
        points: [p, ...sortedInside(p, dir, L, onEdge), q],
        offset: inward * AUTO_ROOM_OFFSET,
      })
    }
    // the opposite face of a rectangular room repeats the same numbers: dimension it once
    out.push(...dropRepeats(dims))
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Openings: height tags and reveal depths
// ---------------------------------------------------------------------------------------------

function openingAnnotations(src: AutoSource, out: AutoAnnotations) {
  const units = src.settings.units
  const fmt = (v: number) => formatLength(v, units)
  for (const id in src.openings) {
    const o = src.openings[id]
    const f = openingFrame(src.graph, o)
    if (!f) continue
    const ht = f.thickness / 2
    const inside = roomSide(src.graph, src.detectedRooms, o)
    // doors: tag on the side the leaf does not swing into; windows: on the room side; niches: their face
    const tagSide = o.kind === 'door' ? (-o.side as 1 | -1) : o.kind === 'niche' ? o.side : (inside ?? o.side)
    const H = `H=${fmt(openingHeight(o))}`
    const sill = openingSill(o)
    const text =
      o.kind === 'door'
        ? H
        : o.kind === 'window'
          ? `${H}  sill ${fmt(sill)}`
          : `niche ${fmt(nicheDepth(o, f.thickness))}  ${H}${sill > 0 ? `  sill ${fmt(sill)}` : ''}`
    out.tags.push({
      id: `auto-otag:${id}`,
      // beyond the room-face dimension row (line + label) when that row is shown
      center: add(f.center, scale(f.normal, tagSide * (ht + (src.settings.autoDimLayers.interior ? AUTO_ROOM_OFFSET + TAG_SIZE * 2.6 : TAG_SIZE * 1.4)))),
      angle: readableAngle(f.dir),
      text,
      size: TAG_SIZE,
    })
    if (o.kind === 'window' && !f.arc && o.reveal && o.reveal > 0 && o.reveal < f.thickness) {
      const s = inside ?? o.side
      for (const [j, away] of [[f.start, -1], [f.end, 1]] as const) {
        const p0 = add(j, scale(f.normal, s * ht))
        const p1 = add(j, scale(f.normal, s * (ht - o.reveal)))
        const ddir = norm(sub(p1, p0))
        out.dims.push({
          id: `auto-reveal:${id}:${away < 0 ? 's' : 'e'}`,
          kind: 'aligned',
          points: [p0, p1],
          // put the dimension line on the wall next to the jamb, away from the opening
          offset: dot(scale(f.dir, away), perp(ddir)) * 160,
        })
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Wall thickness, furniture sizes
// ---------------------------------------------------------------------------------------------

function thicknessTags(src: AutoSource, out: AutoTag[]) {
  const { graph } = src
  const byWall = new Map<Id, Opening[]>()
  for (const id in src.openings) {
    const o = src.openings[id]
    const l = byWall.get(o.wallId) ?? []
    l.push(o)
    byWall.set(o.wallId, l)
  }
  for (const id in graph.walls) {
    const w = graph.walls[id]
    if (w.type === 'zone') continue // a zone line has no thickness to write
    const path = pathOfWall(graph, w)
    if (!path) continue
    const L = path.length
    if (L < 400) continue
    // the middle of the longest stretch of wall without an opening
    const cuts = (byWall.get(id) ?? [])
      .map((o) => {
        const c = clampOffset(o.offset, o.width, L)
        return [c - o.width / 2, c + o.width / 2] as const
      })
      .sort((x, y) => x[0] - y[0])
    let best = { from: 0, len: 0 }
    let pos = 0
    for (const [s, e] of [...cuts, [L, L] as const]) {
      if (s - pos > best.len) best = { from: pos, len: s - pos }
      pos = Math.max(pos, e)
    }
    if (best.len < 300) continue
    const t = (best.from + best.len / 2) / L
    out.push({
      id: `auto-thk:${id}`,
      center: pathPoint(path, t),
      angle: readableAngle(pathTangent(path, t)),
      text: formatLength(w.thickness, src.settings.units),
      size: THICKNESS_TAG_SIZE,
    })
  }
}

/** Radius and centre-line length of each curved wall, beside the middle of its convex face. */
function curvedWallTags(src: AutoSource, out: AutoTag[]) {
  const units = src.settings.units
  for (const [id, o] of src.outlines) {
    const arc = o.arc
    const w = src.graph.walls[id]
    if (!arc || !w) continue
    // the left side of travel is towards the centre when sweep > 0: go the other way, past the wall
    const off = -Math.sign(arc.sweep) * (w.thickness / 2 + TAG_SIZE * 1.6)
    out.push({
      id: `auto-arc:${id}`,
      center: arcPoint(arc, 0.5, off),
      angle: readableAngle(pathTangent({ a: arc.a, b: arc.b, arc, length: arc.length }, 0.5)),
      text: `R ${formatLength(arc.radius, units)}  L ${formatLength(arc.length, units)}`,
      size: TAG_SIZE,
    })
  }
}

function furnitureTags(src: AutoSource, out: AutoTag[]) {
  const units = src.settings.units
  for (const id in src.blocks) {
    const b = src.blocks[id]
    const cat = blockCategory(b)
    const structural = cat !== 'furniture' && cat !== 'plumbing'
    let text = `${formatLength(b.width, units)}×${formatLength(b.depth, units)}`
    // a drywall box (or a column stopping short of the ceiling) also gets its height
    if (isStructural(b) && (b.kind === 'box' || b.height !== undefined)) text += ` H=${formatLength(blockHeight(b, src.settings.ceilingHeight), units)}`
    const size = Math.max(40, Math.min(TAG_SIZE, (b.width * 0.85) / (text.length * 0.58), b.depth * 0.4))
    const r = (b.rotation * Math.PI) / 180
    out.push({ id: `${structural ? 'auto-ssize' : 'auto-fsize'}:${id}`, center: { x: b.x, y: b.y }, angle: readableAngle({ x: Math.cos(r), y: Math.sin(r) }), text, size })
  }
}

/**
 * Distances from each side of a furniture block to the nearest wall face straight ahead of it (up to
 * 6 m), as aligned dimensions. Shown for the selected block only.
 */
export function furnitureClearanceDims(b: Block, outlines: Map<Id, WallOutline>): Dimension[] {
  const r = (b.rotation * Math.PI) / 180
  const ux = { x: Math.cos(r), y: Math.sin(r) }
  const uy = perp(ux)
  const c = { x: b.x, y: b.y }
  const out: Dimension[] = []
  const sides: [Vec2, number, string][] = [
    [ux, b.width / 2, 'r'],
    [scale(ux, -1), b.width / 2, 'l'],
    [uy, b.depth / 2, 'b'],
    [scale(uy, -1), b.depth / 2, 't'],
  ]
  for (const [u, half, tag] of sides) {
    const m = add(c, scale(u, half))
    if (hitWallOutline(outlines, m)) continue
    let best = CLEARANCE_RANGE
    for (const o of outlines.values()) {
      const pts = o.polygon
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], e = pts[(i + 1) % pts.length]
        const t = rayHit(m, u, a, e)
        if (t !== null && t > 0.5 && t < best) best = t
      }
    }
    if (best >= CLEARANCE_RANGE) continue
    out.push({ id: `sel-clear:${b.id}:${tag}`, kind: 'aligned', points: [m, add(m, scale(u, best))], offset: 0 })
  }
  return out
}

/** Nearest wall-face hit of the ray o + t*u (t > 0.5 mm), skipping the outline `skip`; Infinity if none. */
function nearestWallHit(o: Vec2, u: Vec2, outlines: Map<Id, WallOutline>, skip: Id | null = null): number {
  let best = Infinity
  for (const ol of outlines.values()) {
    if (ol.wallId === skip) continue
    const pts = ol.polygon
    for (let i = 0; i < pts.length; i++) {
      const t = rayHit(o, u, pts[i], pts[(i + 1) % pts.length])
      if (t !== null && t > 0.5 && t < best) best = t
    }
  }
  return best
}

/**
 * Distances from a point (where a new wall would start) to the nearest walls, as at most two
 * segments from -> to:
 * - in free space, to the nearest wall face horizontally and the nearest one vertically;
 * - on a straight wall, along that wall to the nearest wall in each direction, measured on the face
 *   on the cursor's side (`raw`, the unsnapped cursor), i.e. where the new wall's face would sit.
 */
export function wallStartClearance(p: Vec2, raw: Vec2, graph: WallGraph, outlines: Map<Id, WallOutline>): { from: Vec2; to: Vec2 }[] {
  const host = hitWallOutline(outlines, p)
  const w = host ? graph.walls[host] : null
  const A = w ? graph.nodes[w.a] : null
  const B = w ? graph.nodes[w.b] : null
  if (w && A && B && !outlines.get(w.id)?.arc && dist(A, B) > 1) {
    const d = norm(sub(B, A))
    const n = perp(d)
    const c = dot(sub(p, A), n) // signed offset of p from the centre line
    const pref = Math.sign(dot(sub(raw, A), n)) || 1
    const along = (s: number) => {
      // just outside the face on side s, level with p
      const o = add(p, scale(n, s * (w.thickness / 2 + 0.5) - c))
      return [d, scale(d, -1)]
        .map((u) => ({ u, t: nearestWallHit(o, u, outlines, host) }))
        .filter((h) => isFinite(h.t))
        .map((h) => ({ from: o, to: add(o, scale(h.u, h.t)) }))
    }
    const mine = along(pref)
    return mine.length ? mine : along(-pref)
  }
  const out: { from: Vec2; to: Vec2 }[] = []
  for (const axis of [{ x: 1, y: 0 }, { x: 0, y: 1 }]) {
    let best: { u: Vec2; t: number } | null = null
    for (const u of [axis, scale(axis, -1)]) {
      const t = nearestWallHit(p, u, outlines, host)
      if (isFinite(t) && (!best || t < best.t)) best = { u, t }
    }
    if (best) out.push({ from: p, to: add(p, scale(best.u, best.t)) })
  }
  return out
}

/** Ray o + t*u against segment ab: t, or null. */
function rayHit(o: Vec2, u: Vec2, a: Vec2, b: Vec2): number | null {
  const e = sub(b, a)
  const den = u.x * e.y - u.y * e.x
  if (Math.abs(den) < 1e-12) return null
  const w = sub(a, o)
  const t = (w.x * e.y - w.y * e.x) / den
  const s = (w.x * u.y - w.y * u.x) / den
  return s >= 0 && s <= 1 ? t : null
}

// ---------------------------------------------------------------------------------------------

/** Every automatic dimension and tag of a document, honouring the per-category toggles. */
export function computeAutoAnnotations(src: AutoSource): AutoAnnotations {
  const out: AutoAnnotations = { dims: [], tags: [] }
  const s = src.settings
  if (!s.autoDimensions) return out
  const on = s.autoDimLayers
  const overall = on.overall
    ? computeAutoDimensions(src.graph, src.outlines, AUTO_DIM_OFFSET_NEAR + (on.exterior ? OVERALL_SHIFT : 0), AUTO_DIM_OFFSET_FAR + (on.exterior ? OVERALL_SHIFT : 0))
    : []
  out.dims.push(...overall)
  // an outer-face chain that only repeats the overall size (or another outer face) is left out
  if (on.exterior) out.dims.push(...dropRepeats(exteriorDims(src), overall))
  if (on.interior) out.dims.push(...roomDims(src))
  if (on.openings) openingAnnotations(src, out)
  if (on.thickness) thicknessTags(src, out.tags)
  if (on.arcs) curvedWallTags(src, out.tags)
  if (on.furniture) furnitureTags(src, out.tags)
  if (s.hiddenAutoDims.length) {
    const hidden = new Set(s.hiddenAutoDims)
    out.dims = out.dims.filter((d) => !hidden.has(d.id))
  }
  return out
}
