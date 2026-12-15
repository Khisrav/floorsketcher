// Framework-free room helpers shared by RoomsLayer, RoomProps and export.
import type { Block, DocSettings, Room, RoomMeta, RoomType, SelRef, Vec2 } from './types'
import type { DetectedRoom } from '../geometry/rooms'
import { distanceToPolygonEdges, labelPoint, pointInPolygon, polygonArea, polygonBounds } from '../geometry/polygon'
import { formatArea, formatLength } from './units'
import { CEILING_HEIGHT, ROOM_TYPES } from './defaults'
import { blockCategory } from './sheets'
import { blockCorners } from './blocks'

/** The parts of the document `allRooms` needs (the Pinia store satisfies this). */
export interface RoomSource {
  detectedRooms: DetectedRoom[]
  roomMeta: Record<string, RoomMeta>
  rooms: Record<string, Room>
  /** Optional: supplies the default ceiling height. */
  settings?: Pick<DocSettings, 'ceilingHeight'>
}

export interface UnifiedRoom {
  ref: SelRef
  auto: boolean
  name: string
  polygon: Vec2[]
  /** mm² */
  area: number
  labelAt: Vec2
  /** Ceiling height (mm): the room's own, else the document default. */
  height: number
  type: RoomType
  /** Floor level relative to the apartment floor (mm, 0 = level). */
  floorLevel: number
  /** Room number (spec RM-3). */
  number?: number
}

/** Common room names offered when naming a room (any other name can be typed). */
export const ROOM_NAME_SUGGESTIONS = [
  'Living room', 'Kitchen', 'Kitchen-living room', 'Dining room', 'Bedroom', 'Master bedroom', "Kids' room",
  'Study', 'Bathroom', 'WC', 'Hallway', 'Corridor', 'Wardrobe', 'Storage', 'Laundry', 'Utility room',
  'Balcony', 'Loggia', 'Terrace', 'Garage',
]

/** Next free "Room N" (N = 1 + highest existing "Room N" number, at least count+1 fallback avoided). */
export function nextRoomName(existingNames: Iterable<string>): string {
  let max = 0
  for (const n of existingNames) {
    const m = /^Room (\d+)$/.exec(n.trim())
    if (m) max = Math.max(max, parseInt(m[1]!, 10))
  }
  return `Room ${max + 1}`
}

/** Stable auto-numbering for unnamed auto rooms: index in key-sorted order. */
export function autoRoomName(key: string, allKeys: string[], meta: Record<string, RoomMeta>): string {
  const m = meta[key]
  const custom = m?.name?.trim()
  if (custom) return custom
  // unnamed balconies and loggias are called by their type
  if (m?.type === 'balcony' || m?.type === 'loggia' || m?.type === 'terrace') return ROOM_TYPES.find((t) => t.id === m.type)!.label
  const sorted = [...allKeys].sort()
  return `Room ${sorted.indexOf(key) + 1}`
}

/** Floor level as a signed length: "+150", "-20" ('' when level). */
export function formatLevel(mm: number, units: DocSettings['units']): string {
  if (!mm) return ''
  return (mm > 0 ? '+' : '−') + formatLength(Math.abs(mm), units)
}

/**
 * Label text for a room: name, area and a third line with the ceiling height tag "H=2700" (when
 * `height` is given) and the floor level "FL +150" (when not level).
 */
export function roomLabel(
  name: string,
  areaMm2: number,
  height?: { value: number; units: DocSettings['units'] },
  level?: { value: number; units: DocSettings['units'] },
): { name: string; area: string; height: string } {
  const parts: string[] = []
  if (height) parts.push(`H=${formatLength(height.value, height.units)}`)
  if (level && level.value) parts.push(`FL ${formatLevel(level.value, level.units)}`)
  return { name, area: formatArea(areaMm2), height: parts.join('  ') }
}

/** Name as written in the room label: with its number in front when it has one ("3. Kitchen"). */
export const numberedName = (r: { name: string; number?: number }) => (r.number ? `${r.number}. ${r.name}` : r.name)

/** Perimeter of a closed polygon. */
export function polygonPerimeter(pts: Vec2[]): number {
  let s = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y)
  return s
}

/** All rooms (auto-detected first, then manual) as one list. */
export function allRooms(src: RoomSource): UnifiedRoom[] {
  const out: UnifiedRoom[] = []
  const keys = src.detectedRooms.map((r) => r.key)
  const def = src.settings?.ceilingHeight ?? CEILING_HEIGHT
  for (const r of src.detectedRooms) {
    if (r.innerPolygon.length < 3) continue
    out.push({
      ref: { kind: 'autoRoom', id: r.key },
      auto: true,
      name: autoRoomName(r.key, keys, src.roomMeta),
      polygon: r.innerPolygon,
      area: r.area,
      labelAt: labelPoint(r.innerPolygon),
      height: src.roomMeta[r.key]?.height ?? def,
      // a detected room is never a zone (zones are drawn by hand inside rooms)
      type: src.roomMeta[r.key]?.type === 'zone' ? 'room' : (src.roomMeta[r.key]?.type ?? 'room'),
      floorLevel: src.roomMeta[r.key]?.floorLevel ?? 0,
      number: src.roomMeta[r.key]?.number,
    })
  }
  for (const r of Object.values(src.rooms)) {
    if (r.points.length < 3) continue
    out.push({
      ref: { kind: 'rooms', id: r.id },
      auto: false,
      name: r.name || 'Room',
      polygon: r.points,
      area: polygonArea(r.points),
      labelAt: labelPoint(r.points),
      height: r.height ?? def,
      type: r.type ?? 'room',
      floorLevel: r.floorLevel ?? 0,
      number: r.number,
    })
  }
  return out
}

/**
 * Label text sizes (world mm) for a room: 250/180 mm at 1:100, shrunk so the label fits the bbox.
 */
export function labelSizes(name: string, areaText: string, polygon: Vec2[], heightText = ''): { name: number; area: number } {
  const b = polygonBounds(polygon)
  const w = b.maxX - b.minX
  const h = b.maxY - b.minY
  const NAME = 250
  const AREA = 180
  const textW = Math.max(name.length * NAME * 0.62, areaText.length * AREA * 0.56, heightText.length * AREA * 0.56, 1)
  const textH = NAME + AREA + 60 + (heightText ? AREA * 1.05 : 0)
  const k = Math.min(1, (w * 0.9) / textW, (h * 0.8) / textH)
  const f = Math.max(k, 0.2)
  return { name: NAME * f, area: AREA * f }
}

// ---------------------------------------------------------------------------------------------
// Label placement clear of furniture
// ---------------------------------------------------------------------------------------------

/** How far a label moved off furniture stays from the walls when room-face dimensions are shown (mm). */
export const ROOM_LABEL_MARGIN = 650

/** Extent of a room label around its anchor `at` (world mm, y down): x from -w/2 to w/2, y from top to bottom. */
export function roomLabelBox(
  text: { name: string; area: string; height: string },
  size: { name: number; area: number },
): { w: number; top: number; bottom: number } {
  const N = size.name
  const A = size.area
  // same metrics as the rendering: name baseline at -0.15 N, area baseline at +1.05 A, height 1.15 A lower
  const w = Math.max(text.name.length * N * 0.62, text.area.length * A * 0.56, text.height.length * A * 0.56)
  return { w, top: -N * 0.95, bottom: A * (text.height ? 2.45 : 1.3) }
}

/** Area of the part of convex polygon `poly` inside the axis-aligned box. */
function clippedArea(poly: Vec2[], x0: number, y0: number, x1: number, y1: number): number {
  let pts = poly
  const clip = (inside: (p: Vec2) => boolean, cut: (a: Vec2, b: Vec2) => Vec2) => {
    const out: Vec2[] = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!
      const b = pts[(i + 1) % pts.length]!
      const ia = inside(a)
      const ib = inside(b)
      if (ia) out.push(a)
      if (ia !== ib) out.push(cut(a, b))
    }
    pts = out
  }
  const atX = (x: number) => (a: Vec2, b: Vec2) => ({ x, y: a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y) })
  const atY = (y: number) => (a: Vec2, b: Vec2) => ({ x: a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x), y })
  clip((p) => p.x >= x0, atX(x0))
  if (pts.length) clip((p) => p.x <= x1, atX(x1))
  if (pts.length) clip((p) => p.y >= y0, atY(y0))
  if (pts.length) clip((p) => p.y <= y1, atY(y1))
  return pts.length < 3 ? 0 : polygonArea(pts)
}

/**
 * Where to put a room label so furniture does not cover it: `preferred` (the usual centre) when the
 * label box is clear there, else the spot inside the room that overlaps the obstacles (convex
 * footprints, e.g. furniture) the least, staying close to `preferred`. `clear` = no overlap left.
 * When moving it, the label also tries to stay `margin` away from the walls (where the room-face
 * dimensions run).
 */
export function placeRoomLabel(
  polygon: Vec2[],
  preferred: Vec2,
  box: { w: number; top: number; bottom: number },
  obstacles: Vec2[][],
  margin = 0,
): { at: Vec2; clear: boolean } {
  const rb = polygonBounds(polygon)
  const pad = (box.bottom - box.top) * 0.12
  const hw = box.w / 2 + pad
  const top = box.top - pad
  const bottom = box.bottom + pad
  const near = obstacles.filter((o) => {
    const b = polygonBounds(o)
    return b.maxX > rb.minX && b.minX < rb.maxX && b.maxY > rb.minY && b.minY < rb.maxY
  })
  const boxArea = 2 * hw * (bottom - top)
  const fx = [-1, 0, 1]
  const fy = [0, 0.5, 1]
  const overlapAt = (at: Vec2, p: number) => {
    let a = 0
    for (const o of near) a += clippedArea(o, at.x - box.w / 2 - p, at.y + box.top - p, at.x + box.w / 2 + p, at.y + box.bottom + p)
    return a
  }
  const cost = (at: Vec2) => {
    let out = 0
    for (const i of fx)
      for (const j of fy) {
        const q = { x: at.x + i * hw, y: at.y + top + j * (bottom - top) }
        if (!pointInPolygon(q, polygon)) out += 2
        else if (margin > 0 && distanceToPolygonEdges(q, polygon) < margin) out += 0.15
      }
    // furniture over the text itself weighs most, over the small margin around it less; poking out of
    // the room weighs a lot, crowding the walls (their dimension lines) a little; distance from the
    // centre breaks ties
    const overlap = overlapAt(at, pad)
    const onText = overlap > 0 ? overlapAt(at, 0) : 0
    return { overlap, c: overlap + onText * 5 + (out / 9) * boxArea + Math.hypot(at.x - preferred.x, at.y - preferred.y) * (bottom - top) * 0.05 }
  }
  const first = cost(preferred)
  if (first.overlap === 0 || !near.length) return { at: preferred, clear: true }
  let best = { at: preferred, ...first }
  const sample = (x: number, y: number) => {
    const at = { x, y }
    if (!pointInPolygon(at, polygon)) return
    const k = cost(at)
    if (k.c < best.c) best = { at, ...k }
  }
  const n = 20
  const sx = (rb.maxX - rb.minX) / n
  const sy = (rb.maxY - rb.minY) / n
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) sample(rb.minX + i * sx, rb.minY + j * sy)
  let cx = sx
  let cy = sy
  for (let k = 0; k < 4; k++) {
    const c = best.at
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) sample(c.x + (i * cx) / 2, c.y + (j * cy) / 2)
    cx /= 2
    cy /= 2
  }
  // clear = the text itself (without the margin) is not covered
  return { at: best.at, clear: overlapAt(best.at, 0) < 1 }
}

/**
 * Footprints a room label should keep clear of: furniture (when its layer is shown; rugs are fine to
 * write on) and columns / drywall boxes.
 */
export function labelObstacles(blocks: Record<string, Block>, furnitureVisible: boolean): Vec2[][] {
  const out: Vec2[][] = []
  for (const id in blocks) {
    const b = blocks[id]!
    if (b.kind === 'rug') continue
    const c = blockCategory(b)
    if (c === 'furniture' || c === 'plumbing' ? furnitureVisible : c !== 'structure' || b.kind === 'column') out.push(blockCorners(b))
  }
  return out
}
