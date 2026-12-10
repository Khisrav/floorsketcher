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

export interface Wall {
  id: Id
  a: Id // node id
  b: Id // node id
  thickness: number
  type: WallType
}

/** Hand-drawn room polygon (auto rooms are derived from walls, see RoomMeta). */
export interface Room {
  id: Id
  name: string
  points: Vec2[]
  /** Ceiling height override (mm); falls back to DocSettings.ceilingHeight. */
  height?: number
}

/** Metadata attached to an auto-detected room, keyed by its stable face key. */
export interface RoomMeta {
  name: string
  /** Ceiling height override (mm); falls back to DocSettings.ceilingHeight. */
  height?: number
}

export type OpeningKind = 'door' | 'window'

export interface Opening {
  id: Id
  kind: OpeningKind
  wallId: Id
  /** Distance from wall node `a` to the opening centre, along the wall axis. */
  offset: number
  width: number
  /** Door hinge side relative to wall direction a->b. */
  hinge: 'start' | 'end'
  /** Which side of the wall the door swings into: +1 = left of a->b, -1 = right. */
  side: 1 | -1
  /** Opening height (mm). Defaults: door 2100, window 1500 (see defaults.ts). */
  height?: number
  /** Window sill height above the floor (mm). Default 850. */
  sill?: number
  /** Window reveal depth from the interior wall face to the frame (mm). Unset = no reveal dims. */
  reveal?: number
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

export type BlockKind = 'bed' | 'sofa' | 'table' | 'toilet' | 'sink' | 'bath' | 'stove'

export interface Block {
  id: Id
  kind: BlockKind
  x: number // centre
  y: number
  width: number
  depth: number
  rotation: number // degrees
  mirrored: boolean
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
