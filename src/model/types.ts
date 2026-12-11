// Core document model. All lengths are in millimetres (world units).
// Screen y grows downward; the world uses the same orientation (y down).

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

export type WallType = 'exterior' | 'interior' | 'partition'

/** Renovation status: kept as is, built new, or to be demolished (unset = existing). */
export type WallStatus = 'existing' | 'new' | 'demolish'

export interface Wall {
  id: Id
  a: Id // node id
  b: Id // node id
  thickness: number
  type: WallType
  /** Unset = 'existing'. Walls to demolish are left out of room detection. */
  status?: WallStatus
  /** Wall height override (mm); falls back to DocSettings.ceilingHeight. */
  height?: number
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
export type RoomType = 'room' | 'balcony' | 'loggia' | 'zone'

/** Fields shared by hand-drawn rooms and the metadata of detected rooms. */
export interface RoomProps {
  /** Ceiling height override (mm); falls back to DocSettings.ceilingHeight. */
  height?: number
  /** Unset = 'room'. */
  type?: RoomType
  /** Floor level relative to the apartment floor (mm), e.g. +150 for a podium, -20 for a bathroom. */
  floorLevel?: number
}

/** Hand-drawn room polygon (auto rooms are derived from walls, see RoomMeta). */
export interface Room extends RoomProps {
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

/** Door leaf arrangement (unset = 'single'). */
export type DoorStyle = 'single' | 'double' | 'sliding' | 'pocket' | 'bifold' | 'doorway' | 'balcony'

export interface Opening {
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
  /** Door leaf arrangement. */
  style?: DoorStyle
  /** Niche depth from its face (mm). Default: half the wall thickness. */
  depth?: number
}

export type DimensionKind = 'aligned' | 'horizontal' | 'vertical'

export interface Dimension {
  id: Id
  kind: DimensionKind
  /** >= 2 points. More than 2 = chained dimension sharing one dimension line. */
  points: Vec2[]
  /** Perpendicular distance of the dimension line from the measured points (signed). */
  offset: number
}

export interface TextNote {
  id: Id
  x: number
  y: number
  text: string
  /** Text height in mm (paper-independent world size). */
  size: number
  rotation: number // degrees
}

export type BlockKind = 'bed' | 'sofa' | 'table' | 'toilet' | 'sink' | 'bath' | 'stove' | 'column' | 'box'

export interface Block {
  id: Id
  kind: BlockKind
  x: number // centre
  y: number
  width: number
  depth: number
  rotation: number // degrees
  mirrored: boolean
  /** Height (mm) of structural blocks (columns, drywall boxes). Columns default to the ceiling. */
  height?: number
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
}

export interface FloorDocument {
  version: 1
  name: string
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
