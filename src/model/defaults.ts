import type { AutoDimLayers, Block, BlockKind, DocSettings, DoorStyle, WindowStyle, FloorDocument, LayerId, Opening, RoomType, WallMaterial, WallStatus, WallType } from './types'
import { blockCategory, type SheetId } from './sheets'

export const LAYERS: { id: LayerId; label: string }[] = [
  { id: 'walls', label: 'Walls & rooms' },
  { id: 'openings', label: 'Doors & windows' },
  { id: 'furniture', label: 'Furniture' },
  { id: 'annotations', label: 'Annotations' },
]

export const WALL_THICKNESS: Record<WallType, number> = {
  exterior: 300,
  interior: 150,
  partition: 100,
  parapet: 100,
  zone: 1,
}
/** Thickness presets offered by the wall tool (spec 6.1); any value can be typed too. */
export const WALL_THICKNESS_PRESETS = [50, 80, 100, 120, 150, 200, 250, 300, 400]
/** Default height of a balcony parapet (mm). */
export const PARAPET_HEIGHT = 1000

export const WALL_TYPES: { id: WallType; label: string }[] = [
  { id: 'exterior', label: 'Exterior' },
  { id: 'interior', label: 'Interior' },
  { id: 'partition', label: 'Partition' },
  { id: 'parapet', label: 'Balcony parapet' },
]

export const WALL_MATERIALS: { id: WallMaterial; label: string; ru: string }[] = [
  { id: 'block', label: 'Blocks', ru: 'Блоки' },
  { id: 'brick', label: 'Brick', ru: 'Кирпич' },
  { id: 'concrete', label: 'Concrete', ru: 'Бетон' },
  { id: 'drywall', label: 'Plasterboard', ru: 'Гипсокартон' },
  { id: 'gypsumBlock', label: 'Gypsum block (ПГП)', ru: 'ПГП' },
  { id: 'foamBlock', label: 'Foam / aerated block', ru: 'Пеноблок' },
  { id: 'wood', label: 'Wood', ru: 'Дерево' },
  { id: 'glass', label: 'Glass', ru: 'Стекло' },
  { id: 'slats', label: 'Slats', ru: 'Рейки' },
  { id: 'cladding', label: 'Plasterboard cladding', ru: 'Обшивка' },
  { id: 'other', label: 'Other', ru: 'Другое' },
]
/** Height of a wall: its own, else the ceiling (parapets default to 1000 mm). */
export const wallHeight = (w: { type: WallType; height?: number }, ceiling: number) => w.height ?? (w.type === 'parapet' ? PARAPET_HEIGHT : ceiling)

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
  beam: { width: 3000, depth: 200, label: 'Ceiling beam' },
  floorHole: { width: 1000, depth: 1000, label: 'Floor opening' },
  shaft: { width: 200, depth: 200, label: 'Plumbing shaft' },
  waterRiser: { width: 100, depth: 100, label: 'Water riser' },
  sewerRiser: { width: 150, depth: 150, label: 'Sewer riser' },
  heatingRiser: { width: 80, depth: 80, label: 'Heating riser' },
  gasRiser: { width: 80, depth: 80, label: 'Gas riser' },
  ventDuct: { width: 300, depth: 300, label: 'Ventilation duct' },
  ventOutlet: { width: 200, depth: 200, label: 'Ventilation outlet' },
  radiator: { width: 800, depth: 120, label: 'Radiator' },
  electricPanel: { width: 300, depth: 120, label: 'Electrical panel' },
  gasHeater: { width: 400, depth: 250, label: 'Gas water heater' },
  gasMeter: { width: 200, depth: 150, label: 'Gas meter' },
}

/** Building elements placed like furniture but drawn and layered with the walls. */
export const STRUCTURAL_BLOCKS: ReadonlySet<BlockKind> = new Set(['column', 'box'])
export const isStructural = (b: Pick<Block, 'kind'>) => STRUCTURAL_BLOCKS.has(b.kind)
/** Document layer a block lives on: structure, utilities and boxes go with the walls. */
export const blockLayer = (b: Pick<Block, 'kind'>): LayerId => {
  const c = blockCategory(b)
  return c === 'furniture' || c === 'plumbing' ? 'furniture' : 'walls'
}
/** Kinds subtracted from floor area by default (spec RM-6): columns, ducts, shafts, floor openings. */
const DEDUCTED: ReadonlySet<BlockKind> = new Set(['column', 'shaft', 'ventDuct', 'floorHole'])
/** Whether a block is subtracted from the floor area of the room it stands in. */
export const deductsFloor = (b: Pick<Block, 'kind' | 'height' | 'deduct'>, ceiling: number) =>
  b.deduct ?? (DEDUCTED.has(b.kind) || (b.kind === 'box' && blockHeight(b, ceiling) >= ceiling))
/** Whether a block is subtracted from the ceiling area: floor deductions that reach the ceiling. */
export const deductsCeiling = (b: Pick<Block, 'kind' | 'height' | 'deduct'>, ceiling: number) =>
  b.kind !== 'floorHole' && deductsFloor(b, ceiling) && blockHeight(b, ceiling) >= ceiling
/** Blocks whose `deduct` switch is offered in the panel. */
export const canDeduct = (b: Pick<Block, 'kind'>) => blockCategory(b) !== 'furniture' && blockCategory(b) !== 'plumbing'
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
export const WINDOW_STYLES: { id: WindowStyle; label: string; width: number; height: number; sill: number }[] = [
  { id: 'standard', label: 'Standard window', width: 1200, height: 1500, sill: 850 },
  { id: 'opening', label: 'Opening without a window', width: 1200, height: 1500, sill: 850 },
  { id: 'balconyBlock', label: 'Balcony block', width: 2600, height: 1500, sill: 750 },
  { id: 'frenchHinged', label: 'French window, hinged', width: 1600, height: 2250, sill: 0 },
  { id: 'frenchSliding', label: 'French window, sliding', width: 1600, height: 2250, sill: 0 },
  { id: 'french4', label: 'French window, 4 panels', width: 1800, height: 2250, sill: 0 },
]
export const BALCONY_DOOR_WIDTH = 800
export const windowStyle = (o: Pick<Opening, 'windowStyle'>): WindowStyle => o.windowStyle ?? 'standard'
/**
 * Area of an opening in its wall (mm²), up to `ceiling`: width × height, and for a balcony block the
 * window part plus the door part, which runs down to the floor.
 */
export function openingArea(o: Pick<Opening, 'kind' | 'width' | 'height' | 'sill' | 'windowStyle' | 'doorWidth'>, ceiling: number): number {
  const h = Math.min(openingHeight(o), ceiling)
  if (o.kind === 'window' && o.windowStyle === 'balconyBlock') {
    const dw = Math.min(o.doorWidth ?? BALCONY_DOOR_WIDTH, o.width)
    return (o.width - dw) * h + dw * Math.min(openingSill(o) + openingHeight(o), ceiling)
  }
  return o.width * h
}

/** Swing and sliding doors use hinge/side; a plain doorway has neither. */
export const doorHasHinge = (s: DoorStyle) => s === 'single' || s === 'balcony' || s === 'sliding' || s === 'pocket'
export const doorHasSide = (s: DoorStyle) => s !== 'doorway' && s !== 'pocket'

export const ROOM_TYPES: { id: RoomType; label: string; factor: number }[] = [
  { id: 'room', label: 'Room', factor: 1 },
  { id: 'balcony', label: 'Balcony', factor: 0.3 },
  { id: 'loggia', label: 'Loggia', factor: 0.5 },
  { id: 'terrace', label: 'Terrace', factor: 0.3 },
  { id: 'zone', label: 'Zone (part of a room)', factor: 0 },
]
/** Project overrides of the area factors (spec RM-5). */
export interface AreaFactors {
  balconyAreaFactor?: number
  loggiaAreaFactor?: number
}
/**
 * Factor a room type's area counts with in the total (common BTI practice: balcony and terrace 0.3,
 * loggia 0.5), with the project's own factors when given.
 */
export const roomAreaFactor = (t: RoomType | undefined, f?: AreaFactors) => {
  if ((t === 'balcony' || t === 'terrace') && f?.balconyAreaFactor !== undefined) return f.balconyAreaFactor
  if (t === 'loggia' && f?.loggiaAreaFactor !== undefined) return f.loggiaAreaFactor
  return ROOM_TYPES.find((r) => r.id === (t ?? 'room'))!.factor
}

export const WALL_STATUSES: { id: WallStatus; label: string }[] = [
  { id: 'existing', label: 'Existing' },
  { id: 'new', label: 'New' },
  { id: 'demolish', label: 'To demolish' },
]
export const wallStatus = (w: { status?: WallStatus }): WallStatus => w.status ?? 'existing'

/**
 * Look of each wall material when built as new work (spec 7.1: each partition material has its own colour
 * and hatch, listed in the sheet legend). `hatch` null = solid fill.
 */
export const MATERIAL_STYLE: Record<WallMaterial, { color: string; hatch: { angle: number; k: number } | null }> = {
  gypsumBlock: { color: '#2563eb', hatch: { angle: 45, k: 1.2 } },
  foamBlock: { color: '#7c3aed', hatch: { angle: -45, k: 1.2 } },
  brick: { color: '#c2410c', hatch: { angle: 45, k: 0.8 } },
  drywall: { color: '#15803d', hatch: { angle: 0, k: 1 } },
  glass: { color: '#0891b2', hatch: null },
  slats: { color: '#a16207', hatch: { angle: 90, k: 1 } },
  cladding: { color: '#65a30d', hatch: { angle: 0, k: 0.7 } },
  block: { color: '#4f46e5', hatch: { angle: 45, k: 1 } },
  concrete: { color: '#475569', hatch: { angle: -45, k: 0.8 } },
  wood: { color: '#b45309', hatch: { angle: 90, k: 0.8 } },
  other: { color: '#d97706', hatch: null },
}
const MATERIALS = Object.keys(MATERIAL_STYLE) as WallMaterial[]

/**
 * How a wall is drawn: existing walls by type, walls to demolish in their own style, new walls by
 * material. In views before the works (`before`), walls to demolish are still ordinary existing walls.
 * Zone lines are not walls: they are drawn as a dashed line.
 */
export type WallGroup = WallType | 'new' | 'demolish' | `new-${WallMaterial}`
export const wallGroup = (w: { type: WallType; status?: WallStatus; material?: WallMaterial }, before = false): WallGroup => {
  if (w.type === 'zone') return 'zone'
  if (before || !w.status || w.status === 'existing') return w.type
  if (w.status === 'demolish') return 'demolish'
  return w.material ? `new-${w.material}` : 'new'
}
/** Drawing order (bottom first). Zone lines are drawn separately. */
export const WALL_GROUPS: WallGroup[] = ['demolish', 'parapet', 'partition', 'interior', 'exterior', 'new', ...MATERIALS.map((m) => `new-${m}` as const)]
/**
 * Hatching per wall group: line angle (degrees, SVG rotate) and spacing as a multiple of the base
 * spacing; null = solid fill.
 */
export const WALL_HATCH: Record<WallGroup, { angle: number; k: number } | null> = {
  exterior: { angle: 45, k: 1 },
  interior: { angle: 45, k: 1.6 },
  partition: { angle: -45, k: 1.6 },
  parapet: { angle: -45, k: 2.6 },
  zone: null,
  demolish: { angle: 45, k: 2.2 },
  new: null,
  ...(Object.fromEntries(MATERIALS.map((m) => [`new-${m}`, MATERIAL_STYLE[m].hatch])) as Record<`new-${WallMaterial}`, { angle: number; k: number } | null>),
}
/** Colour of a wall group in print and export (screen colours of existing walls follow the theme). */
export function wallGroupPrintColor(g: WallGroup): string {
  if (g.startsWith('new-')) return MATERIAL_STYLE[g.slice(4) as WallMaterial].color
  return ({ exterior: '#111111', interior: '#333333', partition: '#555555', parapet: '#777777', zone: '#64748b', new: '#b45309', demolish: '#cc0000' } as Record<string, string>)[g]!
}

/** New partition materials offered by the partition tool, with default thicknesses (spec 7.1). */
export const PARTITION_MATERIALS: { id: WallMaterial; label: string; ru: string; thickness: number }[] = [
  { id: 'gypsumBlock', label: 'Gypsum block (ПГП)', ru: 'ПГП', thickness: 80 },
  { id: 'foamBlock', label: 'Foam / aerated block', ru: 'Пеноблок', thickness: 100 },
  { id: 'brick', label: 'Brick', ru: 'Кирпич', thickness: 120 },
  { id: 'drywall', label: 'Plasterboard on frame', ru: 'Гипсокартон', thickness: 100 },
  { id: 'glass', label: 'Glass', ru: 'Стеклянная', thickness: 10 },
  { id: 'slats', label: 'Slatted', ru: 'Реечная', thickness: 40 },
  { id: 'cladding', label: 'Cladding on an existing wall', ru: 'Обшивка', thickness: 40 },
]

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

const NO_AUTO_DIMS: AutoDimLayers = { overall: false, exterior: false, interior: false, openings: false, heights: false, thickness: false, furniture: false, arcs: false }
/** Default automatic dimensions per sheet (spec 11.1); the base plan's come from `autoDimLayers`. */
export const SHEET_AUTO_DIMS: Record<Exclude<SheetId, 'base'>, AutoDimLayers> = {
  partitions: { ...NO_AUTO_DIMS, overall: true, interior: true, thickness: true },
  furniture: { ...NO_AUTO_DIMS, furniture: true },
  plumbing: { ...NO_AUTO_DIMS, furniture: true },
  flooring: { ...NO_AUTO_DIMS },
  estimate: { ...NO_AUTO_DIMS },
}
/** Automatic dimension categories shown on a sheet. */
export function autoDimLayersFor(s: Pick<DocSettings, 'autoDimLayers' | 'autoDimBySheet'>, sheet: SheetId): AutoDimLayers {
  if (sheet === 'base') return s.autoDimLayers
  return { ...SHEET_AUTO_DIMS[sheet], ...s.autoDimBySheet?.[sheet] }
}
/** Settings with a sheet's automatic dimension categories replaced. */
export function withAutoDimLayers<S extends Pick<DocSettings, 'autoDimLayers' | 'autoDimBySheet'>>(s: S, sheet: SheetId, layers: AutoDimLayers): S {
  if (sheet === 'base') return { ...s, autoDimLayers: layers }
  return { ...s, autoDimBySheet: { ...s.autoDimBySheet, [sheet]: layers } }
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
