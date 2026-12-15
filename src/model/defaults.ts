import type { AutoDimLayers, Block, BlockKind, DoorStyle, FloorDocument, LayerId, Opening, RoomType, WallStatus, WallType } from './types'

export const LAYERS: { id: LayerId; label: string }[] = [
  { id: 'walls', label: 'Walls & rooms' },
  { id: 'openings', label: 'Doors & windows' },
  { id: 'furniture', label: 'Furniture' },
  { id: 'annotations', label: 'Annotations' },
]

export const WALL_THICKNESS: Record<'exterior' | 'interior' | 'partition', number> = {
  exterior: 300,
  interior: 150,
  partition: 100,
}

/** Default size and label of each drawn block kind (the catalogue in `catalog.ts` adds sized variants). */
export const BLOCK_DEFAULTS: Record<BlockKind, { width: number; depth: number; label: string }> = {
  sofa: { width: 2000, depth: 900, label: 'Sofa' },
  cornerSofa: { width: 2600, depth: 1700, label: 'Corner sofa' },
  coffeeTable: { width: 1000, depth: 550, label: 'Coffee table' },
  tvUnit: { width: 1600, depth: 400, label: 'TV unit' },
  shelf: { width: 800, depth: 300, label: 'Bookcase' },
  piano: { width: 1500, depth: 600, label: 'Piano' },
  plant: { width: 500, depth: 500, label: 'Plant' },
  rug: { width: 2000, depth: 1400, label: 'Rug' },
  bed: { width: 1600, depth: 2000, label: 'Bed' },
  nightstand: { width: 450, depth: 400, label: 'Nightstand' },
  wardrobe: { width: 1200, depth: 600, label: 'Wardrobe' },
  dresser: { width: 1000, depth: 450, label: 'Chest of drawers' },
  table: { width: 1600, depth: 900, label: 'Table' },
  roundTable: { width: 1100, depth: 1100, label: 'Round table' },
  chair: { width: 450, depth: 500, label: 'Chair' },
  desk: { width: 1200, depth: 600, label: 'Desk' },
  officeChair: { width: 600, depth: 600, label: 'Office chair' },
  counter: { width: 600, depth: 600, label: 'Kitchen unit' },
  kitchenSink: { width: 800, depth: 600, label: 'Kitchen sink' },
  stove: { width: 600, depth: 600, label: 'Stove' },
  oven: { width: 600, depth: 600, label: 'Oven' },
  fridge: { width: 600, depth: 650, label: 'Fridge' },
  dishwasher: { width: 600, depth: 600, label: 'Dishwasher' },
  toilet: { width: 380, depth: 650, label: 'Toilet' },
  bidet: { width: 380, depth: 550, label: 'Bidet' },
  sink: { width: 600, depth: 450, label: 'Sink' },
  bath: { width: 1700, depth: 750, label: 'Bath' },
  shower: { width: 900, depth: 900, label: 'Shower tray' },
  showerQuadrant: { width: 900, depth: 900, label: 'Quadrant shower' },
  washer: { width: 600, depth: 600, label: 'Washing machine' },
  stairs: { width: 1000, depth: 3000, label: 'Stairs' },
  column: { width: 400, depth: 400, label: 'Column' },
  box: { width: 300, depth: 300, label: 'Drywall box' },
}

/** Building elements placed like furniture but drawn and layered with the walls. */
export const STRUCTURAL_BLOCKS: ReadonlySet<BlockKind> = new Set(['column', 'box'])
export const isStructural = (b: Pick<Block, 'kind'>) => STRUCTURAL_BLOCKS.has(b.kind)
/** Document layer a block lives on: columns and drywall boxes go with the walls. */
export const blockLayer = (b: Pick<Block, 'kind'>): LayerId => (isStructural(b) ? 'walls' : 'furniture')
/** Height of a structural block: its own, else the ceiling (columns) or 1000 mm (boxes are usually low). */
export const blockHeight = (b: Pick<Block, 'kind' | 'height'>, ceiling: number) => b.height ?? (b.kind === 'box' ? BOX_HEIGHT : ceiling)
export const BOX_HEIGHT = 1000

export const DOOR_HEIGHT = 2100
export const WINDOW_HEIGHT = 1500
export const WINDOW_SILL = 850
export const CEILING_HEIGHT = 2700

export const DOOR_WIDTH = 900
export const DOUBLE_DOOR_WIDTH = 1400
export const WINDOW_WIDTH = 1200
export const NICHE_WIDTH = 600

export const openingHeight = (o: Pick<Opening, 'kind' | 'height'>) =>
  o.height ?? (o.kind === 'window' ? WINDOW_HEIGHT : DOOR_HEIGHT)
export const openingSill = (o: Pick<Opening, 'kind' | 'sill'>) => o.sill ?? (o.kind === 'niche' ? 0 : WINDOW_SILL)
/** Niche depth, kept inside the wall (at least 10 mm of wall stays behind it). */
export const nicheDepth = (o: Pick<Opening, 'depth'>, thickness: number) =>
  Math.max(10, Math.min(o.depth ?? thickness / 2, thickness - 10))
export const doorStyle = (o: Pick<Opening, 'style'>): DoorStyle => o.style ?? 'single'

export const DOOR_STYLES: { id: DoorStyle; label: string }[] = [
  { id: 'single', label: 'Single swing' },
  { id: 'double', label: 'Double swing' },
  { id: 'sliding', label: 'Sliding' },
  { id: 'pocket', label: 'Pocket' },
  { id: 'bifold', label: 'Bi-fold (wardrobe)' },
  { id: 'balcony', label: 'Balcony (glazed)' },
  { id: 'doorway', label: 'Doorway (no leaf)' },
]
/** Swing and sliding doors use hinge/side; a plain doorway has neither. */
export const doorHasHinge = (s: DoorStyle) => s === 'single' || s === 'balcony' || s === 'sliding' || s === 'pocket'
export const doorHasSide = (s: DoorStyle) => s !== 'doorway' && s !== 'pocket'

export const ROOM_TYPES: { id: RoomType; label: string; factor: number }[] = [
  { id: 'room', label: 'Room', factor: 1 },
  { id: 'balcony', label: 'Balcony', factor: 0.3 },
  { id: 'loggia', label: 'Loggia', factor: 0.5 },
  { id: 'zone', label: 'Zone (part of a room)', factor: 0 },
]
/** Factor a room type's area counts with in the total (common BTI practice: balcony 0.3, loggia 0.5). */
export const roomAreaFactor = (t: RoomType | undefined) => ROOM_TYPES.find((r) => r.id === (t ?? 'room'))!.factor

export const WALL_STATUSES: { id: WallStatus; label: string }[] = [
  { id: 'existing', label: 'Existing' },
  { id: 'new', label: 'New' },
  { id: 'demolish', label: 'To demolish' },
]
export const wallStatus = (w: { status?: WallStatus }): WallStatus => w.status ?? 'existing'

/** How a wall is drawn: existing walls by type, new and to-be-demolished walls in their own style. */
export type WallGroup = WallType | 'new' | 'demolish'
export const wallGroup = (w: { type: WallType; status?: WallStatus }): WallGroup =>
  w.status === 'demolish' ? 'demolish' : w.status === 'new' ? 'new' : w.type
/** Drawing order (bottom first). */
export const WALL_GROUPS: WallGroup[] = ['demolish', 'partition', 'interior', 'exterior', 'new']
/**
 * Hatching per wall group: line angle (degrees, SVG rotate) and spacing as a multiple of the base
 * spacing. New walls are filled solid instead (null).
 */
export const WALL_HATCH: Record<WallGroup, { angle: number; k: number } | null> = {
  exterior: { angle: 45, k: 1 },
  interior: { angle: 45, k: 1.6 },
  partition: { angle: -45, k: 1.6 },
  demolish: { angle: 45, k: 2.2 },
  new: null,
}

export const AUTO_DIM_LAYERS: { id: keyof AutoDimLayers; label: string }[] = [
  { id: 'overall', label: 'Overall sizes' },
  { id: 'exterior', label: 'Outer wall faces' },
  { id: 'interior', label: 'Room wall faces' },
  { id: 'openings', label: 'Door & window heights' },
  { id: 'heights', label: 'Ceiling heights' },
  { id: 'thickness', label: 'Wall thickness' },
  { id: 'arcs', label: 'Curved walls (radius, length)' },
  { id: 'furniture', label: 'Furniture sizes' },
]

export function defaultAutoDimLayers(): AutoDimLayers {
  return { overall: true, exterior: true, interior: true, openings: true, heights: true, thickness: true, furniture: true, arcs: true }
}

export function createEmptyDoc(name = 'Untitled plan'): FloorDocument {
  return {
    version: 1,
    name,
    settings: {
      units: 'mm',
      defaultWallThickness: 300,
      defaultWallType: 'exterior',
      autoDimensions: true,
      autoDimLayers: defaultAutoDimLayers(),
      hiddenAutoDims: [],
      ceilingHeight: CEILING_HEIGHT,
      wallHatch: true,
      defaultWallStatus: 'existing',
    },
    layers: {
      walls: { visible: true, locked: false },
      openings: { visible: true, locked: false },
      furniture: { visible: true, locked: false },
      annotations: { visible: true, locked: false },
    },
    nodes: {},
    walls: {},
    rooms: {},
    roomMeta: {},
    openings: {},
    dimensions: {},
    texts: {},
    blocks: {},
    groups: {},
  }
}
