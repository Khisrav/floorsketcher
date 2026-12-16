// Project model (spec section 4): a project holds plan variants, each variant holds levels, and each
// level holds one plan (`FloorDocument` minus the project-wide fields). The editor works on one level
// at a time; the document store keeps the other levels here, untouched, until they are opened.
import type { DocSettings, FloorDocument, Group, Id, LayerId, LayerState, Underlay } from './types'
import { CEILING_HEIGHT, createEmptyDoc } from './defaults'
import { newId } from './ids'
import { faceKey } from '../geometry/rooms'

export const SCHEMA_VERSION = 2

export type LevelKind = 'basement' | 'semiBasement' | 'storey' | 'mezzanine' | 'mansard' | 'attic'

export interface MezzanineProps {
  hostLevelId: Id
  /** Host floor to platform underside (mm). */
  clearHeightBelow: number
  platformThickness: number
}

/** Entity collections of one level. */
export type LevelPlan = Pick<FloorDocument, 'nodes' | 'walls' | 'rooms' | 'roomMeta' | 'openings' | 'dimensions' | 'texts' | 'blocks' | 'groups'> & {
  underlay?: Underlay | null
}

export interface Level {
  id: Id
  name: string
  kind: LevelKind
  order: number
  /** Finished floor relative to project zero (mm). */
  elevation: number
  /** Default ceiling height of rooms on this level (mm). */
  ceilingHeight: number
  mezzanine?: MezzanineProps
  plan: LevelPlan
}

export interface Variant {
  id: Id
  name: string
  notes: string
  levels: Level[]
}

export interface ProjectSettings extends DocSettings {
  currency: string
  defaultPartitionThickness: number
  balconyAreaFactor: number
  loggiaAreaFactor: number
}

export interface CustomEstimateLine {
  id: Id
  section: string
  kind: 'work' | 'material'
  title: string
  unit: string
  quantity: number
  price: number
}

export interface PriceBook {
  /** Estimate rule id to unit price. */
  prices: Record<string, number>
  /** Estimate line key to quantity. */
  quantityOverrides: Record<string, number>
  customLines: CustomEstimateLine[]
}

/** A group saved to the project library (section 14, GR-8). */
export interface ComponentDef {
  id: Id
  name: string
  plan: Partial<LevelPlan>
}

export interface Project {
  schemaVersion: typeof SCHEMA_VERSION
  id: Id
  name: string
  createdAt: string
  updatedAt: string
  notes: string
  settings: ProjectSettings
  /** Visibility and lock of the drawing layers (interface state saved with the project). */
  layers: Record<LayerId, LayerState>
  variants: Variant[]
  activeVariantId: Id
  activeLevelId: Id
  priceBook: PriceBook
  /** User-made catalogue items (section 8.1, CT-4). Shape defined with the catalogue. */
  customItems: unknown[]
  components: ComponentDef[]
  /** Images by asset id, as data: URLs (underlays). Stored as files in a `.fplan`. */
  assets: Record<Id, string>
}

export const LEVEL_KIND_LABEL: Record<LevelKind, string> = {
  basement: 'Подвал',
  semiBasement: 'Цокольный этаж',
  storey: 'Этаж',
  mezzanine: 'Антресоль',
  mansard: 'Мансарда',
  attic: 'Чердак',
}

export function emptyPlan(): LevelPlan {
  return { nodes: {}, walls: {}, rooms: {}, roomMeta: {}, openings: {}, dimensions: {}, texts: {}, blocks: {}, groups: {} }
}

export function defaultProjectSettings(base: DocSettings = createEmptyDoc().settings): ProjectSettings {
  return {
    ...base,
    currency: 'TJS',
    defaultPartitionThickness: 100,
    balconyAreaFactor: 0.3,
    loggiaAreaFactor: 0.5,
  }
}

export function createLevel(opts: Partial<Omit<Level, 'plan'>> & { plan?: LevelPlan } = {}): Level {
  return {
    id: opts.id ?? newId('lv'),
    name: opts.name ?? '1-й этаж',
    kind: opts.kind ?? 'storey',
    order: opts.order ?? 0,
    elevation: opts.elevation ?? 0,
    ceilingHeight: opts.ceilingHeight ?? CEILING_HEIGHT,
    ...(opts.mezzanine ? { mezzanine: opts.mezzanine } : {}),
    plan: opts.plan ?? emptyPlan(),
  }
}

export function createVariant(name = 'Планировка 1', levels: Level[] = [createLevel()]): Variant {
  return { id: newId('va'), name, notes: '', levels }
}

export function createProject(name = 'Untitled plan'): Project {
  const now = new Date().toISOString()
  const base = createEmptyDoc(name)
  const variant = createVariant()
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId('p'),
    name,
    createdAt: now,
    updatedAt: now,
    notes: '',
    settings: defaultProjectSettings(base.settings),
    layers: base.layers,
    variants: [variant],
    activeVariantId: variant.id,
    activeLevelId: variant.levels[0].id,
    priceBook: { prices: {}, quantityOverrides: {}, customLines: [] },
    customItems: [],
    components: [],
    assets: {},
  }
}

/** Split a single-plan document (schema 1, FloorSketch files) into its plan and project fields. */
export function planOf(d: Partial<FloorDocument>): LevelPlan {
  return {
    nodes: { ...d.nodes },
    walls: { ...d.walls },
    rooms: { ...d.rooms },
    roomMeta: { ...d.roomMeta },
    openings: { ...d.openings },
    dimensions: { ...d.dimensions },
    texts: { ...d.texts },
    blocks: { ...d.blocks },
    groups: { ...d.groups },
    underlay: d.underlay ?? null,
  }
}

/** Turn a FloorSketch document (schema 1) into a project with one variant and one level. */
export function projectFromDocument(d: FloorDocument, name = d.name): Project {
  const p = createProject(name)
  const base = createEmptyDoc()
  p.notes = d.notes ?? ''
  p.settings = defaultProjectSettings({ ...base.settings, ...d.settings, autoDimLayers: { ...base.settings.autoDimLayers, ...d.settings?.autoDimLayers } })
  p.layers = { ...base.layers, ...d.layers }
  const plan = planOf(d)
  p.assets = { ...d.assets }
  plan.underlay = migrateUnderlay(d.underlay, p.assets)
  const level = p.variants[0].levels[0]
  level.plan = plan
  level.ceilingHeight = p.settings.ceilingHeight
  return p
}

/**
 * Underlays used to hold the image itself (`src`); they now point at an asset. Moves a legacy
 * image into `assets` and returns the underlay with an `assetId`. Drops broken underlays.
 */
export function migrateUnderlay(u: unknown, assets: Record<Id, string>): Underlay | null {
  if (!u || typeof u !== 'object') return null
  const raw = u as Partial<Underlay> & { src?: unknown }
  if (typeof raw.assetId === 'string') return assets[raw.assetId] ? (raw as Underlay) : null
  if (typeof raw.src !== 'string') return null
  const assetId = newId('as')
  assets[assetId] = raw.src
  const { src: _src, ...rest } = raw
  return { ...(rest as Omit<Underlay, 'assetId'>), assetId }
}

export function findLevel(p: Pick<Project, 'variants'>, variantId: Id, levelId: Id): Level | undefined {
  return p.variants.find((v) => v.id === variantId)?.levels.find((l) => l.id === levelId)
}

/** Level key used to tag history entries: undoing an entry first opens the level it belongs to. */
export const levelKey = (variantId: Id, levelId: Id) => `${variantId}/${levelId}`

/** Asset ids referenced by any level of any variant (others can be dropped on save). */
export function usedAssets(p: Pick<Project, 'variants'>): Set<Id> {
  const out = new Set<Id>()
  for (const v of p.variants) for (const l of v.levels) if (l.plan.underlay?.assetId) out.add(l.plan.underlay.assetId)
  return out
}

/** Deep copy of a plan with fresh ids for every entity (used when copying a level or variant). */
export function clonePlanWithNewIds(plan: LevelPlan, filter?: (coll: keyof LevelPlan) => boolean): LevelPlan {
  const map = new Map<string, string>()
  const id = (old: string | undefined, prefix: string) => {
    if (!old) return old
    let n = map.get(old)
    if (!n) map.set(old, (n = newId(prefix)))
    return n
  }
  const out = emptyPlan()
  const keep = (c: keyof LevelPlan) => !filter || filter(c)
  if (keep('nodes')) for (const n of Object.values(plan.nodes)) out.nodes[id(n.id, 'n')!] = { ...n, id: id(n.id, 'n')! }
  if (keep('walls'))
    for (const w of Object.values(plan.walls)) {
      const nid = id(w.id, 'w')!
      out.walls[nid] = { ...w, id: nid, a: id(w.a, 'n')!, b: id(w.b, 'n')!, groupId: id(w.groupId, 'g') }
      if (!out.nodes[id(w.a, 'n')!] && plan.nodes[w.a]) out.nodes[id(w.a, 'n')!] = { ...plan.nodes[w.a], id: id(w.a, 'n')! }
      if (!out.nodes[id(w.b, 'n')!] && plan.nodes[w.b]) out.nodes[id(w.b, 'n')!] = { ...plan.nodes[w.b], id: id(w.b, 'n')! }
    }
  if (keep('openings'))
    for (const o of Object.values(plan.openings)) {
      if (!out.walls[id(o.wallId, 'w')!]) continue
      const nid = id(o.id, 'o')!
      out.openings[nid] = { ...o, id: nid, wallId: id(o.wallId, 'w')!, groupId: id(o.groupId, 'g') }
    }
  if (keep('roomMeta'))
    for (const [key, meta] of Object.entries(plan.roomMeta)) {
      // auto-room keys are made of node ids (plus wall ids when two faces share nodes)
      const [nodePart, wallPart] = key.split('|')
      const nodes = nodePart.split(',').map((n) => map.get(n))
      if (nodes.some((n) => !n)) continue
      let k = faceKey(nodes as string[])
      if (wallPart) k += '|' + wallPart.split(',').map((w) => map.get(w) ?? w).sort().join(',')
      out.roomMeta[k] = structuredClone(meta)
    }
  if (keep('rooms')) for (const r of Object.values(plan.rooms)) { const nid = id(r.id, 'r')!; out.rooms[nid] = { ...r, id: nid, groupId: id(r.groupId, 'g') } }
  if (keep('dimensions')) for (const d of Object.values(plan.dimensions)) { const nid = id(d.id, 'd')!; out.dimensions[nid] = { ...d, id: nid, groupId: id(d.groupId, 'g') } }
  if (keep('texts')) for (const t of Object.values(plan.texts)) { const nid = id(t.id, 't')!; out.texts[nid] = { ...t, id: nid, groupId: id(t.groupId, 'g') } }
  if (keep('blocks')) for (const b of Object.values(plan.blocks)) { const nid = id(b.id, 'b')!; out.blocks[nid] = { ...b, id: nid, groupId: id(b.groupId, 'g') } }
  if (keep('groups'))
    for (const g of Object.values(plan.groups) as Group[]) {
      const nid = id(g.id, 'g')!
      out.groups[nid] = { ...g, id: nid, parentId: id(g.parentId, 'g') }
    }
  // drop group references to groups that were not copied
  for (const c of ['walls', 'rooms', 'openings', 'dimensions', 'texts', 'blocks'] as const) {
    const rec = out[c] as Record<string, { groupId?: string }>
    for (const [k, e] of Object.entries(rec)) {
      if (e.groupId && !out.groups[e.groupId]) { const { groupId: _g, ...rest } = e; rec[k] = rest }
      else if ('groupId' in e && e.groupId === undefined) { const { groupId: _g, ...rest } = e; rec[k] = rest }
    }
  }
  if (keep('underlay' as keyof LevelPlan) && plan.underlay) out.underlay = { ...plan.underlay }
  return out
}
