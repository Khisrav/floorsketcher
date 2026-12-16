// Quantity takeoff for rooms: floor, ceiling and wall areas net of openings, skirting length, and the
// plan's area totals. Pure and framework-free (shared by the properties panel, tests and future
// schedules/export).
import type { Block, Id, Opening, Vec2 } from './types'
import type { WallGraph } from '../geometry/walls'
import type { UnifiedRoom } from './rooms'
import { openingFrame } from './openings'
import { deductsCeiling, deductsFloor, openingArea, roomAreaFactor, type AreaFactors } from './defaults'
import { distanceToPolygonEdges, pointInPolygon, polygonArea } from '../geometry/polygon'
import { add, scale } from '../geometry/vec'
import { blockOutline } from './blocks'

export interface RoomQuantities {
  /** Clear floor area (mm²): the room minus columns, ducts, floor openings and full-height boxes (each switchable). */
  floor: number
  /** Ceiling area (mm²): the room minus columns and boxes that reach the ceiling. */
  ceiling: number
  /** Length of the room outline (mm). */
  perimeter: number
  /** Perimeter minus door openings (mm). */
  skirting: number
  /** Perimeter x ceiling height (mm²). */
  wallGross: number
  /** Area of the doors and windows in the room's walls (mm²). */
  openings: number
  /** Wall area net of openings (mm²). */
  wallNet: number
  doors: number
  windows: number
}

function perimeterOf(pts: Vec2[]): number {
  let s = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)
  return s
}

/**
 * Doors and windows whose wall borders the room polygon: probes a point just past the wall face on
 * each side of the opening (a niche only on its own face, and niches are not openings: they are skipped).
 */
export function openingsOfRoom(polygon: Vec2[], graph: WallGraph, openings: Record<Id, Opening>): Opening[] {
  const out: Opening[] = []
  for (const id in openings) {
    const o = openings[id]
    if (o.kind === 'niche') continue
    const f = openingFrame(graph, o)
    if (!f) continue
    const d = f.thickness / 2 + 60
    if (pointInPolygon(add(f.center, scale(f.normal, d)), polygon) || pointInPolygon(add(f.center, scale(f.normal, -d)), polygon)) out.push(o)
  }
  return out
}

/** Length of zone lines lying on a room's outline (mm). */
export function zoneEdgeLength(polygon: Vec2[], graph: WallGraph): number {
  let total = 0
  for (const id in graph.walls) {
    const w = graph.walls[id]
    if (w.type !== 'zone') continue
    const a = graph.nodes[w.a]
    const b = graph.nodes[w.b]
    if (!a || !b) continue
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    if (distanceToPolygonEdges(mid, polygon) > 2) continue
    // the room's edge along the line stops at the faces of the walls it joins
    let len = Math.hypot(b.x - a.x, b.y - a.y)
    for (const end of [a, b]) {
      const d = distanceToPolygonEdges(end, polygon)
      if (d > 2) len -= Math.min(len, nearestFaceGap(end, polygon))
    }
    total += Math.max(0, len)
  }
  return total
}
/** How far a zone line's end sits inside the wall it joins: its distance to the nearest outline vertex. */
function nearestFaceGap(p: Vec2, polygon: Vec2[]): number {
  let best = Infinity
  for (const q of polygon) best = Math.min(best, Math.hypot(q.x - p.x, q.y - p.y))
  return best
}

export function roomQuantities(
  polygon: Vec2[],
  height: number,
  graph: WallGraph,
  openings: Record<Id, Opening>,
  blocks: Record<Id, Block>,
): RoomQuantities {
  const area = polygonArea(polygon)
  // zone lines dividing a room are not walls: no wall area or skirting along them (spec 7.4)
  const perimeter = Math.max(0, perimeterOf(polygon) - zoneEdgeLength(polygon, graph))
  let floor = area
  let ceiling = area
  for (const id in blocks) {
    const b = blocks[id]
    if (!pointInPolygon(b, polygon)) continue
    const toFloor = deductsFloor(b, height)
    const toCeiling = deductsCeiling(b, height)
    if (!toFloor && !toCeiling) continue
    const fp = polygonArea(blockOutline(b))
    if (toFloor) floor -= fp
    if (toCeiling) ceiling -= fp
  }
  let open = 0
  let doorWidth = 0
  let doors = 0
  let windows = 0
  for (const o of openingsOfRoom(polygon, graph, openings)) {
    open += openingArea(o, height)
    if (o.kind === 'door') {
      doorWidth += o.width
      doors++
    } else windows++
  }
  const wallGross = perimeter * height
  return {
    floor: Math.max(0, floor),
    ceiling: Math.max(0, ceiling),
    perimeter,
    skirting: Math.max(0, perimeter - doorWidth),
    wallGross,
    openings: open,
    wallNet: Math.max(0, wallGross - open),
    doors,
    windows,
  }
}

export interface PlanTotals {
  /** Rooms of type 'room' (mm²). */
  rooms: number
  /** Balconies and loggias at their full area (mm²). */
  outdoor: number
  /** Rooms plus balconies and loggias at their reduced factors (mm²). */
  counted: number
}

/** Area totals of the plan. Zones are parts of other rooms and are left out. */
export function planTotals(rooms: Pick<UnifiedRoom, 'type' | 'area'>[], factors?: AreaFactors): PlanTotals {
  const t: PlanTotals = { rooms: 0, outdoor: 0, counted: 0 }
  for (const r of rooms) {
    if (r.type === 'zone') continue
    if (r.type === 'room') t.rooms += r.area
    else t.outdoor += r.area
    t.counted += r.area * roomAreaFactor(r.type, factors)
  }
  return t
}
