// Framework-free room helpers shared by RoomsLayer, RoomProps and export.
import type { Room, RoomMeta, SelRef, Vec2 } from './types'
import type { DetectedRoom } from '../geometry/rooms'
import { labelPoint, polygonArea, polygonBounds } from '../geometry/polygon'
import { formatArea } from './units'

/** The parts of the document `allRooms` needs (the Pinia store satisfies this). */
export interface RoomSource {
  detectedRooms: DetectedRoom[]
  roomMeta: Record<string, RoomMeta>
  rooms: Record<string, Room>
}

export interface UnifiedRoom {
  ref: SelRef
  auto: boolean
  name: string
  polygon: Vec2[]
  /** mm² */
  area: number
  labelAt: Vec2
}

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
  const custom = meta[key]?.name?.trim()
  if (custom) return custom
  const sorted = [...allKeys].sort()
  return `Room ${sorted.indexOf(key) + 1}`
}

/** Two-line label text for a room. */
export function roomLabel(name: string, areaMm2: number): { name: string; area: string } {
  return { name, area: formatArea(areaMm2) }
}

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
  for (const r of src.detectedRooms) {
    if (r.innerPolygon.length < 3) continue
    out.push({
      ref: { kind: 'autoRoom', id: r.key },
      auto: true,
      name: autoRoomName(r.key, keys, src.roomMeta),
      polygon: r.innerPolygon,
      area: r.area,
      labelAt: labelPoint(r.innerPolygon),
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
    })
  }
  return out
}

/**
 * Label text sizes (world mm) for a room: 250/180 mm at 1:100, shrunk so the label fits the bbox.
 */
export function labelSizes(name: string, areaText: string, polygon: Vec2[]): { name: number; area: number } {
  const b = polygonBounds(polygon)
  const w = b.maxX - b.minX
  const h = b.maxY - b.minY
  const NAME = 250
  const AREA = 180
  const textW = Math.max(name.length * NAME * 0.62, areaText.length * AREA * 0.56, 1)
  const textH = NAME + AREA + 60
  const k = Math.min(1, (w * 0.9) / textW, (h * 0.8) / textH)
  const f = Math.max(k, 0.2)
  return { name: NAME * f, area: AREA * f }
}
