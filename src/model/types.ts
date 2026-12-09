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
}

/** Metadata attached to an auto-detected room, keyed by its stable face key. */
export interface RoomMeta {
  name: string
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

export interface DocSettings {
  units: Units
  defaultWallThickness: number
  defaultWallType: WallType
  autoDimensions: boolean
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

/** Selection reference. Auto rooms use collection 'autoRoom' with their face key. */
export type SelectableKind = 'walls' | 'rooms' | 'autoRoom' | 'openings' | 'dimensions' | 'texts' | 'blocks' | 'nodes'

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
  texts: 'annotations',
  blocks: 'furniture',
}
