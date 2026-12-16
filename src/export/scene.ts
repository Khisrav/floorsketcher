// Framework-free derivation of the drawable "scene" (world mm, y-down) from a document snapshot.
// Shared by the SVG and DXF exporters so both draw exactly what the canvas draws.
import type { Block, FloorDocument, Id, LayerId, RoomType, Vec2 } from '../model/types'
import { computeWallOutlines } from '../geometry/walls'
import { detectPlanRooms } from '../geometry/rooms'
import { polygonBounds, signedArea } from '../geometry/polygon'
import { ROOM_LABEL_MARGIN, allRooms, labelObstacles, labelSizes, placeRoomLabel, roomLabel, numberedName, roomLabelBox } from '../model/rooms'
import { openingSymbol, type OpeningSymbol } from '../model/openings'
import { blockCorners, blockOutline, blockSymbol, blockTransform, type SymbolPath } from '../model/blocks'
import { dimensionGeometry, dimensionLabels, dimensionTicks, type DimensionLabelPlacement } from '../model/dimensions'
import { computeAutoAnnotations, visibleAutoAnnotations, tagBaseline } from '../model/autodims'
import { createEmptyDoc, isStructural, wallGroup, type WallGroup } from '../model/defaults'
import { formatLength } from '../model/units'

export interface SceneRoom {
  type: RoomType
  name: string
  areaText: string
  /** Ceiling height tag ("H=2700"), or '' when not shown. */
  heightText: string
  polygon: Vec2[]
  at: Vec2
  /** World label sizes at 1:100 (before the per-scale text factor). */
  size: { name: number; area: number }
}
/** Automatic tag (opening height, wall thickness, furniture size): centred text. */
export interface SceneTag {
  /** Baseline anchor for text-anchor middle. */
  at: Vec2
  center: Vec2
  angle: number
  size: number
  text: string
}
export interface SceneDimension {
  segs: { a: Vec2; b: Vec2 }[]
  ticks: { a: Vec2; b: Vec2 }[]
  labels: DimensionLabelPlacement[]
}
export interface SceneText {
  at: Vec2
  rotation: number
  size: number
  lines: string[]
}
export interface SceneBlock {
  block: Block
  transform: string
  paths: SymbolPath[]
}
/** Column or drywall box footprint (drawn with the walls). */
export interface SceneStructure {
  kind: 'column' | 'box'
  polygon: Vec2[]
}
export interface Scene {
  walls: { group: WallGroup; polygon: Vec2[] }[]
  structure: SceneStructure[]
  /** Draw walls hatched (else solid). */
  hatch: boolean
  rooms: SceneRoom[]
  openings: OpeningSymbol[]
  blocks: SceneBlock[]
  dimensions: SceneDimension[]
  tags: SceneTag[]
  texts: SceneText[]
  /** Visibility of the document layers. */
  visible: Record<LayerId, boolean>
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  units: FloorDocument['settings']['units']
}

export function buildScene(doc: FloorDocument): Scene {
  const graph = { nodes: doc.nodes, walls: doc.walls }
  const outlines = computeWallOutlines(graph)
  const detected = detectPlanRooms(graph, outlines)
  const visible = Object.fromEntries(
    (['walls', 'openings', 'furniture', 'annotations'] as LayerId[]).map((l) => [l, doc.layers?.[l]?.visible !== false]),
  ) as Record<LayerId, boolean>
  const settings = { ...createEmptyDoc().settings, ...doc.settings }
  const units = settings.units
  const showH = settings.autoDimensions && settings.autoDimLayers.heights

  const walls: Scene['walls'] = []
  if (visible.walls) {
    for (const [id, o] of outlines) {
      const w = doc.walls[id as Id]
      if (!w || o.polygon.length < 3 || w.type === 'zone') continue
      const polygon = signedArea(o.polygon) < 0 ? [...o.polygon].reverse() : o.polygon
      walls.push({ group: wallGroup(w), polygon })
    }
  }
  const structure: SceneStructure[] = visible.walls
    ? Object.values(doc.blocks)
        .filter(isStructural)
        .map((b) => ({ kind: b.kind as SceneStructure['kind'], polygon: blockOutline(b) }))
    : []

  const obstacles = labelObstacles(doc.blocks, visible.furniture)
  const labelMargin = settings.autoDimensions && settings.autoDimLayers.interior && visible.annotations ? ROOM_LABEL_MARGIN : 0
  const rooms: SceneRoom[] = visible.walls
    ? allRooms({ detectedRooms: detected, roomMeta: doc.roomMeta, rooms: doc.rooms, settings }).map((r) => {
        const l = roomLabel(numberedName(r), r.area, showH ? { value: r.height, units } : undefined, { value: r.floorLevel, units })
        const size = labelSizes(l.name, l.area, r.polygon, l.height)
        return {
          type: r.type,
          name: l.name,
          areaText: l.area,
          heightText: l.height,
          polygon: r.polygon,
          // off the furniture, as on the canvas
          at: placeRoomLabel(r.polygon, r.labelAt, roomLabelBox(l, size), obstacles, labelMargin).at,
          size,
        }
      })
    : []

  const openings: OpeningSymbol[] = []
  if (visible.openings) {
    for (const o of Object.values(doc.openings)) {
      const s = openingSymbol(graph, o)
      if (s) openings.push(s)
    }
  }

  const blocks: SceneBlock[] = visible.furniture
    ? Object.values(doc.blocks).filter((b) => !isStructural(b)).map((b) => ({ block: b, transform: blockTransform(b), paths: blockSymbol(b.kind, b.width, b.depth, b.params) }))
    : []

  const dimensions: SceneDimension[] = []
  const tags: SceneTag[] = []
  const texts: SceneText[] = []
  if (visible.annotations) {
    const dims = Object.values(doc.dimensions).filter((d) => d.points.length >= 2)
    const auto = visibleAutoAnnotations(
      computeAutoAnnotations({ graph, outlines, detectedRooms: detected, openings: doc.openings, blocks: doc.blocks, settings }),
      (l) => visible[l],
    )
    dims.push(...auto.dims)
    for (const t of auto.tags) tags.push({ at: tagBaseline(t), center: t.center, angle: t.angle, size: t.size, text: t.text })
    for (const d of dims) {
      const g = dimensionGeometry(d)
      dimensions.push({
        segs: g.segments.map((s) => ({ a: s.a, b: s.b })),
        ticks: dimensionTicks(g),
        labels: dimensionLabels(g, (v) => formatLength(v, units)),
      })
    }
    for (const t of Object.values(doc.texts)) {
      texts.push({ at: { x: t.x, y: t.y }, rotation: t.rotation, size: t.size, lines: t.text.split('\n') })
    }
  }

  // ---- bounds ----
  const pts: Vec2[] = []
  for (const w of walls) pts.push(...w.polygon)
  for (const st of structure) pts.push(...st.polygon)
  for (const r of rooms) pts.push(...r.polygon)
  for (const b of blocks) pts.push(...blockCorners(b.block))
  for (const d of dimensions) {
    for (const s of d.segs) pts.push(s.a, s.b)
    for (const l of d.labels) {
      const hw = (l.text.length * l.size * 0.3)
      pts.push({ x: l.at.x - hw, y: l.at.y - l.size }, { x: l.at.x + hw, y: l.at.y })
    }
  }
  for (const t of tags) {
    const hw = t.text.length * t.size * 0.3
    pts.push({ x: t.center.x - hw, y: t.center.y - t.size }, { x: t.center.x + hw, y: t.center.y + t.size })
  }
  for (const t of texts) {
    const w = Math.max(...t.lines.map((s) => s.length)) * t.size * 0.6
    const h = t.lines.length * t.size * 1.2
    const a = (t.rotation * Math.PI) / 180
    const c = Math.cos(a)
    const s = Math.sin(a)
    for (const [x, y] of [[0, -t.size], [w, -t.size], [w, h], [0, h]] as const)
      pts.push({ x: t.at.x + x * c - y * s, y: t.at.y + x * s + y * c })
  }
  // window sill boards and sliding leaves reach past the wall faces
  for (const o of openings) for (const l of o.lines) pts.push(l.a, l.b)
  const bounds = pts.length ? polygonBounds(pts) : { minX: 0, minY: 0, maxX: 1000, maxY: 1000 }
  return { walls, structure, hatch: settings.wallHatch, rooms, openings, blocks, dimensions, tags, texts, visible, bounds, units }
}
