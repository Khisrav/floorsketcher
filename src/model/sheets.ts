// Sheets (spec 5.6): one plan seen through six views. A sheet decides which objects can be edited,
// which are drawn dimmed in the background and which are hidden. Pure: no Vue, no DOM.
import type { Block, BlockKind, Dimension, Id, Opening, SelRef, TextNote, Wall } from './types'

/** Opacity of objects drawn dimmed in the background of a sheet. */
export const DIM_OPACITY = 0.32

export type SheetId = 'base' | 'partitions' | 'furniture' | 'plumbing' | 'flooring' | 'estimate'

export interface SheetDef {
  id: SheetId
  label: string
  /** Russian name used by Remplanner and in the spec. */
  ru: string
  /** Not built yet: the tab is shown but cannot be opened. */
  pending?: string
}

export const SHEETS: SheetDef[] = [
  { id: 'base', label: 'Base plan', ru: 'Исходный план' },
  { id: 'partitions', label: 'Partitions', ru: 'Перегородки' },
  { id: 'furniture', label: 'Furniture', ru: 'Мебель' },
  { id: 'plumbing', label: 'Plumbing', ru: 'Сантехника' },
  { id: 'flooring', label: 'Floors', ru: 'Напольные покрытия', pending: 'Floor coverings arrive in a later stage' },
  { id: 'estimate', label: 'Estimate', ru: 'Смета', pending: 'The estimate arrives in a later stage' },
]
export const SHEET_IDS = SHEETS.map((s) => s.id)
export const openSheets = () => SHEETS.filter((s) => !s.pending)

/** Partitions sheet view switch (spec 7.4): the plan before the works, after them, or both overlaid. */
export type PartitionsView = 'before' | 'after' | 'changes'
/** A sheet as it is being viewed: the Partitions sheet has three views. */
export type ViewKey = SheetId | 'partitionsBefore' | 'partitionsAfter'
export const viewKey = (sheet: SheetId, pv: PartitionsView): ViewKey =>
  sheet !== 'partitions' || pv === 'changes' ? sheet : pv === 'before' ? 'partitionsBefore' : 'partitionsAfter'
export const sheetOfView = (v: ViewKey): SheetId => (v === 'partitionsBefore' || v === 'partitionsAfter' ? 'partitions' : v)
/** Views showing the plan before the works: rooms bounded by the existing walls, demolition not applied. */
export const isBeforeView = (v: ViewKey) => v === 'base' || v === 'partitionsBefore'
/** Views of the plan after the works: demolished walls and items are gone, demolished openings are holes. */
export const isAfterView = (v: ViewKey) => !isBeforeView(v) && v !== 'partitions'

/** How an object appears on a sheet. 'show' = drawn normally but not editable there. */
export type SheetState = 'edit' | 'show' | 'dim' | 'hide'

/** What kind of thing an object is, for the sheet matrix. */
export type SheetCategory =
  | 'wallsBase' // existing walls and their openings
  | 'wallsDemolish' // existing walls marked for demolition
  | 'wallsNew' // new walls and their openings
  | 'structure' // columns, beams, stairs, floor openings
  | 'utilities' // risers, ducts, radiators, panels
  | 'boxes' // plasterboard boxes
  | 'zones' // zone lines dividing a room (Перегородки)
  | 'demolished' // risers, radiators and panels marked for demolition
  | 'furniture'
  | 'plumbing'
  | 'rooms'

// prettier-ignore
const MATRIX: Record<ViewKey, Record<SheetCategory, SheetState>> = {
  base:             { wallsBase: 'edit', wallsDemolish: 'edit', wallsNew: 'hide', structure: 'edit', utilities: 'edit', demolished: 'edit', boxes: 'hide', zones: 'hide', furniture: 'hide', plumbing: 'hide', rooms: 'edit' },
  // Перегородки, "Changes": existing walls behind, demolition marks and new work on top
  partitions:       { wallsBase: 'dim',  wallsDemolish: 'edit', wallsNew: 'edit', structure: 'dim',  utilities: 'dim',  demolished: 'show', boxes: 'edit', zones: 'edit', furniture: 'hide', plumbing: 'hide', rooms: 'edit' },
  partitionsBefore: { wallsBase: 'show', wallsDemolish: 'show', wallsNew: 'hide', structure: 'show', utilities: 'show', demolished: 'show', boxes: 'hide', zones: 'hide', furniture: 'hide', plumbing: 'hide', rooms: 'show' },
  partitionsAfter:  { wallsBase: 'show', wallsDemolish: 'hide', wallsNew: 'edit', structure: 'show', utilities: 'show', demolished: 'hide', boxes: 'edit', zones: 'edit', furniture: 'hide', plumbing: 'hide', rooms: 'edit' },
  furniture:        { wallsBase: 'dim',  wallsDemolish: 'hide', wallsNew: 'dim',  structure: 'dim',  utilities: 'dim',  demolished: 'hide', boxes: 'dim',  zones: 'dim',  furniture: 'edit', plumbing: 'dim',  rooms: 'show' },
  plumbing:         { wallsBase: 'dim',  wallsDemolish: 'hide', wallsNew: 'dim',  structure: 'dim',  utilities: 'edit', demolished: 'hide', boxes: 'dim',  zones: 'dim',  furniture: 'dim',  plumbing: 'edit', rooms: 'show' },
  flooring:         { wallsBase: 'dim',  wallsDemolish: 'hide', wallsNew: 'dim',  structure: 'dim',  utilities: 'dim',  demolished: 'hide', boxes: 'dim',  zones: 'dim',  furniture: 'dim',  plumbing: 'dim',  rooms: 'edit' },
  estimate:         { wallsBase: 'show', wallsDemolish: 'hide', wallsNew: 'show', structure: 'show', utilities: 'show', demolished: 'hide', boxes: 'show', zones: 'show', furniture: 'show', plumbing: 'show', rooms: 'show' },
}

/** Sheet where a category is edited (the first sheet that edits it). */
export const HOME_SHEET: Record<SheetCategory, SheetId> = {
  wallsBase: 'base',
  wallsDemolish: 'base',
  wallsNew: 'partitions',
  structure: 'base',
  utilities: 'base',
  boxes: 'partitions',
  zones: 'partitions',
  demolished: 'base',
  furniture: 'furniture',
  plumbing: 'plumbing',
  rooms: 'base',
}

export const PLUMBING_KINDS: ReadonlySet<BlockKind> = new Set(['toilet', 'bidet', 'sink', 'bath', 'shower', 'showerQuadrant', 'washer', 'kitchenSink'])
/** Building elements placed like items but drawn with the walls. */
export const STRUCTURE_KINDS: ReadonlySet<BlockKind> = new Set(['column', 'beam', 'stairs', 'floorHole'])
export const UTILITY_KINDS: ReadonlySet<BlockKind> = new Set([
  'shaft',
  'waterRiser',
  'sewerRiser',
  'heatingRiser',
  'gasRiser',
  'ventDuct',
  'ventOutlet',
  'radiator',
  'electricPanel',
  'gasHeater',
  'gasMeter',
])

export function blockCategory(b: Pick<Block, 'kind'> & { demolish?: boolean }): SheetCategory {
  if (b.kind === 'box') return 'boxes'
  if (STRUCTURE_KINDS.has(b.kind)) return 'structure'
  if (UTILITY_KINDS.has(b.kind)) return b.demolish ? 'demolished' : 'utilities'
  if (PLUMBING_KINDS.has(b.kind)) return 'plumbing'
  return 'furniture'
}

export function wallCategory(w: Pick<Wall, 'status' | 'type'>): SheetCategory {
  if (w.type === 'zone') return 'zones'
  return w.status === 'new' ? 'wallsNew' : w.status === 'demolish' ? 'wallsDemolish' : 'wallsBase'
}

export const stateOf = (view: ViewKey, cat: SheetCategory): SheetState => MATRIX[view][cat]

/** Sheet of a manual dimension or note: unset = every sheet. */
export const annotationSheet = (a: Pick<Dimension | TextNote, 'sheet'>): SheetId | 'all' => a.sheet ?? 'all'

function annotationState(view: ViewKey, a: Pick<Dimension | TextNote, 'sheet'> | undefined): SheetState {
  if (!a) return 'hide'
  const s = annotationSheet(a)
  return s === 'all' || s === sheetOfView(view) ? 'edit' : 'hide'
}

/** The document data the sheet rules read (a document store satisfies it). */
export interface SheetDoc {
  walls: Record<Id, Wall>
  openings: Record<Id, Opening>
  blocks: Record<Id, Block>
  dimensions: Record<Id, Dimension>
  texts: Record<Id, TextNote>
  /** Node id → ids of the walls using it (optional speed-up). */
  nodeWalls?: (nodeId: Id) => Id[]
}

/** Openings go with their wall; a new opening cut into an existing wall is new work (spec DM-7). */
export function openingCategory(doc: Pick<SheetDoc, 'walls'>, o: Pick<Opening, 'wallId' | 'status'>): SheetCategory {
  const w = doc.walls[o.wallId]
  if (o.status === 'new') return w && w.type === 'zone' ? 'zones' : 'wallsNew'
  return w ? wallCategory(w) : 'wallsBase'
}

/** Category of any selectable object, or null for annotations (they use their own sheet field). */
export function refCategory(doc: SheetDoc, r: SelRef): SheetCategory | null {
  switch (r.kind) {
    case 'walls':
      return doc.walls[r.id] ? wallCategory(doc.walls[r.id]) : null
    case 'openings':
      return doc.openings[r.id] ? openingCategory(doc, doc.openings[r.id]) : null
    case 'blocks':
      return doc.blocks[r.id] ? blockCategory(doc.blocks[r.id]) : null
    case 'rooms':
    case 'autoRoom':
      return 'rooms'
    default:
      return null
  }
}

function nodeWalls(doc: SheetDoc, nodeId: Id): Wall[] {
  if (doc.nodeWalls) return doc.nodeWalls(nodeId).map((id) => doc.walls[id]).filter(Boolean)
  return Object.values(doc.walls).filter((w) => w.a === nodeId || w.b === nodeId)
}

const RANK: Record<SheetState, number> = { edit: 3, show: 2, dim: 1, hide: 0 }

/** How an object appears on a sheet. */
export function refState(doc: SheetDoc, sheet: ViewKey, r: SelRef): SheetState {
  if (r.kind === 'dimensions') return annotationState(sheet, doc.dimensions[r.id])
  if (r.kind === 'texts') return annotationState(sheet, doc.texts[r.id])
  if (r.kind === 'autoDim') return 'edit'
  if (r.kind === 'nodes') {
    // a corner is as editable as the most editable wall using it
    let best: SheetState = 'hide'
    for (const w of nodeWalls(doc, r.id)) {
      const s = stateOf(sheet, wallCategory(w))
      if (RANK[s] > RANK[best]) best = s
    }
    return best
  }
  const cat = refCategory(doc, r)
  return cat ? stateOf(sheet, cat) : 'edit'
}

export const canEditOn = (doc: SheetDoc, view: ViewKey, r: SelRef) => refState(doc, view, r) === 'edit'

/** Sheet to open to edit an object that is dimmed or hidden on the current one. */
export function homeSheetOf(doc: SheetDoc, r: SelRef): SheetId {
  if (r.kind === 'dimensions' || r.kind === 'texts') {
    const a = r.kind === 'dimensions' ? doc.dimensions[r.id] : doc.texts[r.id]
    const s = a ? annotationSheet(a) : 'all'
    return s === 'all' ? 'base' : s
  }
  if (r.kind === 'nodes') {
    const w = nodeWalls(doc, r.id)[0]
    return w ? HOME_SHEET[wallCategory(w)] : 'base'
  }
  const cat = refCategory(doc, r)
  return cat ? HOME_SHEET[cat] : 'base'
}

/** Previous / next openable sheet (wrapping). */
export function stepSheet(sheet: SheetId, dir: 1 | -1): SheetId {
  const list = openSheets().map((s) => s.id)
  const i = list.indexOf(sheet)
  return list[(i + dir + list.length) % list.length]
}
