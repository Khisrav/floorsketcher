// Core document model. All lengths are in millimetres (world units).
// Screen y grows downward; the world uses the same orientation (y down).

import type { SheetId } from './sheets'

export type Id = string

export interface Vec2 {
  x: number
  y: number
}

export type Units = 'mm' | 'cm' | 'm'

export type LayerId = 'walls' | 'openings' | 'furniture' | 'annotations'

export interface LayerState {
  visible: boolean
  locked: boolean
}

/** Wall graph node. Walls reference nodes so connected walls move together. */
export interface WallNode {
  id: Id
  x: number
  y: number
}

/** Free-text comment the user attached to an item (shown in its panel and as a marker on the plan). */
export interface Notable {
  note?: string
}

/** Membership of a group (section 14). Unset = not grouped. */
export interface Grouped {
  groupId?: Id
}

/** A named set of objects; groups nest through `parentId` with no depth limit. */
export interface Group {
  id: Id
  name: string
  parentId?: Id
  locked: boolean
  hidden: boolean
  /** Set when the group was placed from (or saved as) a library component. */
  componentId?: Id
}

/** `zone`: not a wall but a line dividing a room into named areas (Зонировать помещение, spec 7.4).
 * `parapet`: a low balcony wall (Remplanner's "балкон"); it closes a balcony room and takes openings. */
export type WallType = 'exterior' | 'interior' | 'partition' | 'parapet' | 'zone'

/** What a wall is built from (spec 6.1, 7.1). Unset = not specified. */
export type WallMaterial =
  | 'block'
  | 'brick'
  | 'concrete'
  | 'wood'
  | 'gypsumBlock'
  | 'foamBlock'
  | 'drywall'
  | 'glass'
  | 'slats'
  | 'cladding'
  | 'other'

/** Renovation status: kept as is, built new, or to be demolished (unset = existing). */
export type WallStatus = 'existing' | 'new' | 'demolish'

export interface Wall extends Notable, Grouped {
  id: Id
  a: Id // node id
  b: Id // node id
  thickness: number
  type: WallType
  /** Unset = 'existing'. Walls to demolish are left out of room detection. */
  status?: WallStatus
  /** Wall height override (mm); falls back to DocSettings.ceilingHeight (parapets: 1000). */
  height?: number
  material?: WallMaterial
  /** Load-bearing (несущая) wall: demolishing it usually needs approval. */
  loadBearing?: boolean
  /**
   * Curved wall: signed distance (mm) of the arc's midpoint from the chord midpoint, positive to the
   * left of a->b (+perp). Unset / under 1 mm = straight; capped at half the chord (a semicircle).
   */
  sagitta?: number
}

/**
 * Room type. Balconies and loggias count towards the total area with a reduced factor; a zone is a
 * part of a room (kitchen zone, wardrobe area) drawn as a dashed outline and left out of the totals.
 */
export type RoomType = 'room' | 'balcony' | 'loggia' | 'terrace' | 'zone'

/** Fields shared by hand-drawn rooms and the metadata of detected rooms. */
export interface RoomProps extends Notable {
  /** Ceiling height override (mm); falls back to DocSettings.ceilingHeight. */
  height?: number
  /** Unset = 'room'. */
  type?: RoomType
  /** Floor level relative to the apartment floor (mm), e.g. +150 for a podium, -20 for a bathroom. */
  floorLevel?: number
  /** Room number shown in the label (spec RM-3). */
  number?: number
}

/** Hand-drawn room polygon (auto rooms are derived from walls, see RoomMeta). */
export interface Room extends RoomProps, Grouped {
  id: Id
  name: string
  points: Vec2[]
}

/** Metadata attached to an auto-detected room, keyed by its stable face key. */
export interface RoomMeta extends RoomProps {
  name: string
}

/** A niche is a recess in one face of a wall that does not go through. */
export type OpeningKind = 'door' | 'window' | 'niche'

/**
 * Window arrangement (spec 6.2; unset = 'standard'). `opening`: a hole with no window. `balconyBlock`:
 * a window with a balcony door beside it (door on the `hinge` side). French windows reach the floor.
 */
export type WindowStyle = 'standard' | 'opening' | 'balconyBlock' | 'frenchHinged' | 'frenchSliding' | 'french4'

/** Door leaf arrangement (unset = 'single'). */
export type DoorStyle = 'single' | 'double' | 'sliding' | 'pocket' | 'bifold' | 'doorway' | 'balcony'

export interface Opening extends Notable, Grouped {
  id: Id
  kind: OpeningKind
  wallId: Id
  /** Distance from wall node `a` to the opening centre, along the wall axis. */
  offset: number
  width: number
  /** Door hinge side relative to wall direction a->b. */
  hinge: 'start' | 'end'
  /**
   * Door: the side the leaf swings or slides into. Window: the room (interior) side, where the sill
   * board is. Niche: the face the niche is cut into. +1 = left of a->b, -1 = right.
   */
  side: 1 | -1
  /** Opening height (mm). Defaults: door 2100, window 1500, niche 2100 (see defaults.ts). */
  height?: number
  /** Height of the bottom above the floor (mm): window sill (default 850), niche (default 0). */
  sill?: number
  /** Window reveal depth from the interior wall face to the frame (mm). Unset = frame centred, no reveal dims. */
  reveal?: number
  /** Window: splay of the interior reveals (degrees, 0 = square). */
  revealAngle?: number
  /** Window: how far the sill board projects into the room past the wall face (mm, 0/unset = none). */
  sillDepth?: number
  /**
   * Unset = existing. 'new': cut into an existing wall as part of the works (spec DM-7); openings in new
   * walls are new with their wall.
   */
  status?: 'existing' | 'new'
  /** Door or window to remove (spec DM-3): the hole stays in the wall after the works. */
  demolish?: boolean
  /** Door leaf arrangement. */
  style?: DoorStyle
  /** Window arrangement. */
  windowStyle?: WindowStyle
  /** Window: number of panels (vertical divisions of the glazing). */
  panels?: number
  /** Balcony block: width of the door part (mm, default 800); its height is sill + height. */
  doorWidth?: number
  /** Niche depth from its face (mm). Default: half the wall thickness. */
  depth?: number
}

export type DimensionKind = 'aligned' | 'horizontal' | 'vertical'

export interface Dimension extends Notable, Grouped {
  id: Id
  kind: DimensionKind
  /** >= 2 points. More than 2 = chained dimension sharing one dimension line. */
  points: Vec2[]
  /** Perpendicular distance of the dimension line from the measured points (signed). */
  offset: number
  /**
   * Wall corner each point is attached to (same length as `points`, null = free point). When an
   * attached corner moves, the point moves with it (spec MS-3).
   */
  anchors?: (Id | null)[]
  /** Chains: also write the overall length (spec MS-2). */
  showTotal?: boolean
  /** Line and text colour (CSS colour); unset = the default dimension colour. */
  color?: string
  /** Sheet the dimension belongs to; unset or 'all' = shown on every sheet. */
  sheet?: SheetId | 'all'
}

export interface TextNote extends Grouped {
  id: Id
  x: number
  y: number
  text: string
  /** Text height in mm (paper-independent world size). */
  size: number
  rotation: number // degrees
  /** Sheet the note belongs to; unset or 'all' = shown on every sheet. */
  sheet?: SheetId | 'all'
}

export type BlockKind =
  // living
  | 'sofa' | 'cornerSofa' | 'coffeeTable' | 'tvUnit' | 'shelf' | 'piano' | 'plant' | 'rug'
  // bedroom
  | 'bed' | 'nightstand' | 'wardrobe' | 'dresser'
  // dining / office
  | 'table' | 'roundTable' | 'chair' | 'desk' | 'officeChair'
  // kitchen
  | 'counter' | 'kitchenSink' | 'stove' | 'oven' | 'fridge' | 'dishwasher'
  // bathroom
  | 'toilet' | 'bidet' | 'sink' | 'bath' | 'shower' | 'showerQuadrant' | 'washer'
  // building structure
  | 'stairs' | 'column' | 'box' | 'beam' | 'floorHole'
  // risers and utilities (spec 6.5)
  | 'shaft' | 'waterRiser' | 'sewerRiser' | 'heatingRiser' | 'gasRiser' | 'ventDuct' | 'ventOutlet'
  | 'radiator' | 'electricPanel' | 'gasHeater' | 'gasMeter'

export interface Block extends Notable, Grouped {
  id: Id
  kind: BlockKind
  x: number // centre
  y: number
  width: number
  depth: number
  rotation: number // degrees
  mirrored: boolean
  /** Catalogue name it was placed as ("Double bed", "Armchair"); falls back to the kind's label. */
  name?: string
  /** Height (mm) of structural blocks (columns, drywall boxes). Columns default to the ceiling. */
  height?: number
  /**
   * Kind-specific settings: column `shape` ('rect' | 'round'); stairs `shape`, `treads`, `rise`;
   * beam `drop` (from the ceiling, mm); riser `use` ('hot' | 'cold').
   */
  params?: Record<string, number | string | boolean>
  /** Marked for demolition (risers, radiators, panels: spec 6.5). */
  demolish?: boolean
  /**
   * Subtract from the room's floor area. Unset = the default: columns, ducts, shafts and full-height
   * boxes are subtracted; lower boxes and other items are not (spec RM-6, 7.2).
   */
  deduct?: boolean
}

/** Categories of automatic (derived) dimensions and tags, each toggled separately. */
export interface AutoDimLayers {
  /** Overall size and wall-axis chains on all four sides of the plan. */
  overall: boolean
  /** Outer wall faces, split at openings. */
  exterior: boolean
  /** Each room's inner wall faces, split at openings. */
  interior: boolean
  /** Opening height / sill tags and window reveal depths. */
  openings: boolean
  /** Ceiling height in the room label. */
  heights: boolean
  /** Wall thickness written on each wall. */
  thickness: boolean
  /** Width x depth written on each furniture item. */
  furniture: boolean
  /** Radius and length of curved walls. */
  arcs: boolean
}

export interface DocSettings {
  units: Units
  defaultWallThickness: number
  defaultWallType: WallType
  /** Master switch for all automatic dimensions and tags. */
  autoDimensions: boolean
  autoDimLayers: AutoDimLayers
  /** Ids of individual automatic dimensions the user hid. */
  hiddenAutoDims: string[]
  /** Default ceiling height of every room (mm). */
  ceilingHeight: number
  /** Draw walls with diagonal hatching instead of a solid fill. */
  wallHatch: boolean
  /** Status of walls drawn with the wall tool. */
  defaultWallStatus: WallStatus
  /** Material and load-bearing flag given to new walls (wall tool options). */
  defaultWallMaterial?: WallMaterial
  defaultLoadBearing?: boolean
  /**
   * Automatic dimension categories per sheet (spec 11.1). The base plan uses `autoDimLayers`; other
   * sheets fall back to their defaults until changed.
   */
  autoDimBySheet?: Partial<Record<SheetId, AutoDimLayers>>
  /** Editable stair comfort limits (spec 6.4), mm. */
  stairLimits?: { riserMin: number; riserMax: number; goingMin: number }
}

/**
 * Raster image (scanned plan) placed under the drawing to trace over. Never printed or exported.
 * Image pixel (px, py) maps to world `(x, y) + R(rotation) · (px, py) · scale`.
 */
export interface Underlay {
  /** Image in the project's asset store (`doc.assets`); kept out of undo history. */
  assetId: Id
  /** Natural size in pixels. */
  pxWidth: number
  pxHeight: number
  /** World position (mm) of the image's top-left corner. */
  x: number
  y: number
  /** Millimetres per image pixel. */
  scale: number
  /** Degrees, clockwise on screen (like blocks). */
  rotation: number
  /** 0..1 */
  opacity: number
  visible: boolean
}

/**
 * The plan of one level: what the editor shows and edits at a time, and what export renders.
 * A project (see `model/project.ts`) holds one of these per level of each variant.
 */
export interface FloorDocument {
  version: 1
  name: string
  /** Project-wide notes. */
  notes?: string
  underlay?: Underlay | null
  settings: DocSettings
  layers: Record<LayerId, LayerState>
  nodes: Record<Id, WallNode>
  walls: Record<Id, Wall>
  rooms: Record<Id, Room>
  roomMeta: Record<string, RoomMeta>
  openings: Record<Id, Opening>
  dimensions: Record<Id, Dimension>
  texts: Record<Id, TextNote>
  blocks: Record<Id, Block>
  groups: Record<Id, Group>
  /** Images referenced by the plan (underlay), by asset id, as data: URLs. */
  assets?: Record<Id, string>
}

/** Keyed collections of the document that hold entities. */
export type Collection =
  | 'nodes'
  | 'walls'
  | 'rooms'
  | 'roomMeta'
  | 'openings'
  | 'dimensions'
  | 'texts'
  | 'blocks'
  | 'groups'

export type EntityOf<C extends Collection> = FloorDocument[C][string]

/**
 * Selection reference. Auto rooms use collection 'autoRoom' with their face key; automatic dimensions
 * use 'autoDim' with their derived `auto-` id (they can only be hidden, not edited).
 */
export type SelectableKind = 'walls' | 'rooms' | 'autoRoom' | 'openings' | 'dimensions' | 'autoDim' | 'texts' | 'blocks' | 'nodes'

export interface SelRef {
  kind: SelectableKind
  id: string
}

export const LAYER_OF: Record<SelectableKind, LayerId> = {
  walls: 'walls',
  nodes: 'walls',
  rooms: 'walls',
  autoRoom: 'walls',
  openings: 'openings',
  dimensions: 'annotations',
  autoDim: 'annotations',
  texts: 'annotations',
  blocks: 'furniture',
}
