import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowReactive, shallowRef, toRaw } from 'vue'
import { createEmptyDoc } from '../model/defaults'
import type { Collection, EntityOf, FloorDocument, Id, LayerId, LayerState, Underlay } from '../model/types'
import {
  clonePlanWithNewIds,
  createLevel,
  createProject,
  createVariant,
  defaultProjectSettings,
  emptyPlan,
  findLevel,
  levelKey,
  projectFromDocument,
  usedAssets,
  SCHEMA_VERSION,
  type Level,
  type LevelKind,
  type LevelPlan,
  type Project,
  type ProjectSettings,
  type Variant,
} from '../model/project'
import { newId } from '../model/ids'
import { computeWallOutlines, type WallGraph } from '../geometry/walls'
import { detectPlanRooms, detectRooms, type DetectedRoom } from '../geometry/rooms'
import { labelPoint, pointInPolygon } from '../geometry/polygon'
import { useHistoryStore, type Change, type MetaKey } from './history'
import { computeAutoAnnotations } from '../model/autodims'
import { findProblems } from '../model/problems'
import { autoDimLayersFor } from '../model/defaults'
import { blockCategory, isAfterView, isBeforeView, stateOf, viewKey, type PartitionsView, type SheetId, type ViewKey } from '../model/sheets'

const COLLECTIONS: Collection[] = ['nodes', 'walls', 'rooms', 'roomMeta', 'openings', 'dimensions', 'texts', 'blocks', 'groups']

/** Project fields the editor does not edit through transactions (yet). */
type ProjectExtras = Pick<Project, 'createdAt' | 'priceBook' | 'customItems' | 'components'>

type Records = { [C in Collection]: Record<string, EntityOf<C>> }
type MetaValues = { name: string; settings: ProjectSettings; layers: Record<LayerId, LayerState>; notes: string; underlay: Underlay | null }

/**
 * A transaction groups edits into one undoable history entry. Edits are applied to the
 * document immediately (live preview while dragging); `commit()` records them, `cancel()`
 * reverts them. Entities are immutable: always pass a new object to `set`.
 */
export interface Tx {
  readonly label: string
  get<C extends Collection>(coll: C, id: string): EntityOf<C> | undefined
  set<C extends Collection>(coll: C, id: string, value: EntityOf<C>): void
  /** Shallow-merge a patch into an existing entity (no-op if missing). */
  patch<C extends Collection>(coll: C, id: string, patch: Partial<EntityOf<C>>): void
  remove(coll: Collection, id: string): void
  setMeta<K extends MetaKey>(key: K, value: MetaValues[K]): void
  /** Ids of entities in `coll` written or removed by this transaction so far. */
  touched(coll: Collection): string[]
  /** Revert everything done so far in this tx but keep it open (useful for drag tools). */
  rollback(): void
  commit(label?: string): void
  cancel(): void
  readonly open: boolean
}

export const useDocumentStore = defineStore('document', () => {
  const history = useHistoryStore()

  // Collections: shallow-reactive maps of immutable entity objects (fast reads, key-level tracking).
  const records = {} as Records
  for (const c of COLLECTIONS) (records as Record<string, unknown>)[c] = shallowReactive({})
  const name = shallowRef('Untitled plan')
  const settings = shallowRef<ProjectSettings>(defaultProjectSettings())
  const layers = shallowRef<Record<LayerId, LayerState>>(createEmptyDoc().layers)
  /** Project-wide notes. */
  const notes = shallowRef('')
  /** Scanned plan under the drawing (see Underlay). */
  const underlay = shallowRef<Underlay | null>(null)
  /** Monotonic change counter; bumps on every write. Watch this for autosave. */
  const revision = ref(0)
  /** Bumps only when nodes or walls change (drives wall outlines / room detection). */
  const graphRevision = ref(0)
  /** Unique id of the loaded project (changes on New/Open). */
  const projectId = ref('default')
  /** Images by asset id (underlays). Not part of undo history: assets are only ever added. */
  const assets = shallowReactive<Record<Id, string>>({})
  /** Variants and levels. The active level's `plan` is stale while it is open: `records` hold it. */
  const variants = shallowRef<Variant[]>([])
  const activeVariantId = ref('')
  const activeLevelId = ref('')
  /** Bumps when the open level or the variant/level structure changes. */
  const levelRevision = ref(0)
  let extras: ProjectExtras = { createdAt: new Date().toISOString(), priceBook: { prices: {}, quantityOverrides: {}, customLines: [] }, customItems: [], components: [] }
  const currentLevelKey = () => levelKey(activeVariantId.value, activeLevelId.value)
  /** Sheet the plan is viewed through (spec 5.6). Interface state: not part of undo history. */
  const sheet = ref<SheetId>('base')

  const nodes = records.nodes
  const walls = records.walls
  const rooms = records.rooms
  const roomMeta = records.roomMeta
  const openings = records.openings
  const dimensions = records.dimensions
  const texts = records.texts
  const blocks = records.blocks

  // ---- raw writes (no history) ----
  function rawSet(coll: Collection | 'meta', id: string, value: unknown) {
    if (coll === 'meta') {
      if (id === 'name') name.value = value as string
      else if (id === 'settings') settings.value = value as ProjectSettings
      else if (id === 'layers') layers.value = value as Record<LayerId, LayerState>
      else if (id === 'notes') notes.value = (value as string | undefined) ?? ''
      else if (id === 'underlay') underlay.value = (value as Underlay | null | undefined) ?? null
    } else {
      const rec = records[coll] as Record<string, unknown>
      if (value === undefined) delete rec[id]
      else rec[id] = Object.freeze(value)
      if (coll === 'nodes' || coll === 'walls') graphRevision.value++
    }
    revision.value++
  }
  function rawGet(coll: Collection | 'meta', id: string): unknown {
    if (coll === 'meta') {
      if (id === 'notes') return notes.value
      if (id === 'underlay') return underlay.value
      return id === 'name' ? name.value : id === 'settings' ? settings.value : layers.value
    }
    return (records[coll] as Record<string, unknown>)[id]
  }

  // ---- transactions ----
  let active: TxImpl | null = null

  class TxImpl implements Tx {
    changes = new Map<string, Change>()
    open = true
    /** Rooms of both plan versions when the transaction began (used to carry room names over). */
    roomsAtStart: [DetectedRoom[], DetectedRoom[]] | null = null
    constructor(public label: string) {
      // only worth capturing when some room has a custom name
      if (Object.keys(roomMeta).length) this.roomsAtStart = [roomsBeforeWorks.value, roomsAfterWorks.value]
    }
    private touch(coll: Collection | 'meta', id: string) {
      const key = coll + '\u0000' + id
      if (!this.changes.has(key))
        this.changes.set(key, { coll, id, before: rawGet(coll, id), after: undefined } as Change)
      return this.changes.get(key)!
    }
    get<C extends Collection>(coll: C, id: string) {
      return records[coll][id] as EntityOf<C> | undefined
    }
    set<C extends Collection>(coll: C, id: string, value: EntityOf<C>) {
      this.touch(coll, id)
      rawSet(coll, id, value)
      if (coll === 'nodes') this.followNode(id)
      else if (coll === 'dimensions') this.checkAnchors(id)
    }
    /** A dimension point moved away from its corner is no longer attached to it. */
    private checkAnchors(id: string) {
      const d = records.dimensions[id]
      if (!d?.anchors) return
      let changed = false
      const anchors = d.anchors.map((nid, i) => {
        const n = nid ? records.nodes[nid] : null
        const p = d.points[i]
        if (nid && (!n || !p || Math.abs(n.x - p.x) > 0.5 || Math.abs(n.y - p.y) > 0.5)) {
          changed = true
          return null
        }
        return nid ?? null
      })
      if (changed) rawSet('dimensions', id, { ...d, anchors: anchors.some(Boolean) ? anchors : undefined })
    }
    /** Dimension points attached to a wall corner move with it (spec MS-3). */
    private followNode(nodeId: string) {
      const n = records.nodes[nodeId]
      if (!n) return
      for (const did in records.dimensions) {
        const d = records.dimensions[did]
        if (!d.anchors?.includes(nodeId)) continue
        const points = d.points.map((p, k) => (d.anchors![k] === nodeId ? { x: n.x, y: n.y } : p))
        if (points.every((p, k) => p.x === d.points[k].x && p.y === d.points[k].y)) continue
        this.touch('dimensions', did)
        rawSet('dimensions', did, { ...d, points })
      }
    }
    patch<C extends Collection>(coll: C, id: string, p: Partial<EntityOf<C>>) {
      const cur = records[coll][id]
      if (!cur) return
      this.set(coll, id, { ...cur, ...p } as EntityOf<C>)
    }
    remove(coll: Collection, id: string) {
      if (!(id in records[coll])) return
      this.touch(coll, id)
      rawSet(coll, id, undefined)
    }
    setMeta<K extends MetaKey>(key: K, value: MetaValues[K]) {
      this.touch('meta', key)
      rawSet('meta', key, value)
    }
    touched(coll: Collection) {
      const out: string[] = []
      for (const c of this.changes.values()) if (c.coll === coll) out.push(c.id)
      return out
    }
    rollback() {
      for (const c of [...this.changes.values()].reverse()) rawSet(c.coll, c.id, c.before)
      this.changes.clear()
    }
    commit(label?: string) {
      if (!this.open) return
      this.carryRoomNames()
      this.open = false
      if (active === this) active = null
      const changes: Change[] = []
      for (const c of this.changes.values()) {
        const after = rawGet(c.coll, c.id)
        if (after !== c.before) changes.push({ ...c, after } as Change)
      }
      if (changes.length) history.push({ label: label ?? this.label, changes, time: Date.now(), level: currentLevelKey() })
    }
    /**
     * Auto-room names are keyed by the room's node loop, which changes whenever a wall on its
     * outline is split or moved. Re-attach each orphaned name to the new room that contains the
     * old room's label point (when a room is split in two, the part holding the label keeps it).
     */
    private carryRoomNames() {
      const start = this.roomsAtStart
      if (!start) return
      let graphTouched = false
      for (const c of this.changes.values()) if (c.coll === 'nodes' || c.coll === 'walls') { graphTouched = true; break }
      if (!graphTouched) return
      // both plan versions share room data: a name is dropped only when its room is gone from both
      const now = [roomsBeforeWorks.value, roomsAfterWorks.value]
      const alive = new Set(now.flat().map((r) => r.key))
      for (let v = 0; v < 2; v++) {
        const keys = new Set(now[v].map((r) => r.key))
        // when rooms merge, the larger one keeps its data (spec 4.3): it claims the merged room first
        for (const old of [...start[v]].sort((a, b) => b.area - a.area)) {
          const meta = roomMeta[old.key]
          if (!meta || keys.has(old.key)) continue
          const p = labelPoint(old.innerPolygon)
          const target = now[v].find((r) => !roomMeta[r.key] && pointInPolygon(p, r.innerPolygon))
          if (target) this.set('roomMeta', target.key, meta)
          if (!alive.has(old.key)) this.remove('roomMeta', old.key)
        }
      }
    }
    cancel() {
      if (!this.open) return
      this.rollback()
      this.open = false
      if (active === this) active = null
    }
  }

  /** Start a transaction. An already-open transaction is committed first. */
  function begin(label: string): Tx {
    if (active) active.commit()
    active = new TxImpl(label)
    return active
  }

  /** Run `fn` in a transaction and commit it (convenience for one-shot edits). */
  function transact<T>(label: string, fn: (tx: Tx) => T): T {
    const tx = begin(label)
    try {
      const r = fn(tx)
      tx.commit()
      return r
    } catch (e) {
      tx.cancel()
      throw e
    }
  }

  function activeTx(): Tx | null {
    return active
  }

  /**
   * Open the level a history entry was made on. Returns false when that level no longer exists
   * (the entry can't be applied and is dropped).
   */
  function enterLevelOf(level: string | undefined): boolean {
    if (!level || level === currentLevelKey()) return true
    const [v, l] = level.split('/')
    if (!findLevel({ variants: variants.value }, v, l)) return false
    switchLevel(v, l)
    return true
  }
  function undo() {
    if (active) active.cancel()
    for (;;) {
      const e = history.popUndo()
      if (!e) return
      if (!enterLevelOf(e.level)) { history.dropRedoTop(); continue }
      for (let i = e.changes.length - 1; i >= 0; i--) rawSet(e.changes[i].coll, e.changes[i].id, e.changes[i].before)
      return
    }
  }
  function redo() {
    if (active) active.cancel()
    for (;;) {
      const e = history.popRedo()
      if (!e) return
      if (!enterLevelOf(e.level)) { history.dropUndoTop(); continue }
      for (const c of e.changes) rawSet(c.coll, c.id, c.after)
      return
    }
  }

  // ---- whole-document I/O ----
  /** The open level as a single-plan document (what export, bounds and the tests work on). */
  function snapshot(): FloorDocument {
    const d = createEmptyDoc(name.value)
    d.settings = { ...settings.value }
    d.layers = structuredClone(layers.value)
    if (notes.value) d.notes = notes.value
    if (underlay.value) d.underlay = underlay.value
    for (const c of COLLECTIONS) (d as unknown as Records)[c] = { ...(records[c] as object) } as never
    return d
  }

  /** The open level's plan, read from the live records. */
  function currentPlan(): LevelPlan {
    const plan = emptyPlan()
    for (const c of COLLECTIONS) (plan as unknown as Records)[c] = { ...(records[c] as object) } as never
    plan.underlay = underlay.value
    return plan
  }

  /** Write the live records back into the open level (call before reading `variants`). */
  function storeOpenLevel() {
    const lv = findLevel({ variants: variants.value }, activeVariantId.value, activeLevelId.value)
    if (!lv) return
    lv.plan = currentPlan()
    lv.ceilingHeight = settings.value.ceilingHeight
  }

  function fillRecords(plan: LevelPlan) {
    for (const c of COLLECTIONS) {
      const rec = records[c] as Record<string, unknown>
      for (const k of Object.keys(rec)) delete rec[k]
      const src = (plan as unknown as Records)[c] ?? {}
      for (const [k, val] of Object.entries(src)) rec[k] = Object.freeze({ ...(val as object) })
    }
    const u = plan.underlay
    underlay.value = u && typeof u.assetId === 'string' && assets[u.assetId] ? Object.freeze({ ...u }) : null
  }

  /** The whole project: every variant and level, with the open level's live content. */
  function projectSnapshot(): Project {
    storeOpenLevel()
    const used = usedAssets({ variants: variants.value })
    const keptAssets: Record<Id, string> = {}
    for (const id of used) if (assets[id]) keptAssets[id] = assets[id]
    return {
      schemaVersion: SCHEMA_VERSION,
      id: projectId.value,
      name: name.value,
      createdAt: extras.createdAt,
      updatedAt: new Date().toISOString(),
      notes: notes.value,
      settings: { ...settings.value },
      layers: structuredClone(layers.value),
      variants: variants.value.map((v) => ({ ...v, levels: v.levels.map((l) => ({ ...l, plan: { ...l.plan } })) })),
      activeVariantId: activeVariantId.value,
      activeLevelId: activeLevelId.value,
      priceBook: structuredClone(extras.priceBook),
      customItems: structuredClone(extras.customItems),
      components: structuredClone(extras.components),
      assets: keptAssets,
    }
  }

  function loadProject(p: Project, id = p.id) {
    if (active) active.cancel()
    const base = createEmptyDoc()
    for (const k of Object.keys(assets)) delete assets[k]
    Object.assign(assets, p.assets)
    variants.value = p.variants.map((v) => ({ ...v, levels: v.levels.map((l) => ({ ...l })) }))
    let lv = findLevel(p, p.activeVariantId, p.activeLevelId)
    let vid = p.activeVariantId
    if (!lv) {
      vid = variants.value[0].id
      lv = variants.value[0].levels[0]
    }
    activeVariantId.value = vid
    activeLevelId.value = lv.id
    name.value = p.name ?? base.name
    settings.value = {
      ...defaultProjectSettings(),
      ...p.settings,
      autoDimLayers: { ...base.settings.autoDimLayers, ...p.settings?.autoDimLayers },
      ceilingHeight: lv.ceilingHeight,
    }
    layers.value = { ...base.layers, ...p.layers }
    notes.value = typeof p.notes === 'string' ? p.notes : ''
    extras = { createdAt: p.createdAt, priceBook: p.priceBook, customItems: p.customItems, components: p.components }
    fillRecords(lv.plan)
    projectId.value = id
    history.clear()
    revision.value++
    graphRevision.value++
    levelRevision.value++
  }

  /** Load a single-plan document as a project with one level (FloorSketch files, tests). */
  function load(d: FloorDocument, id = 'default') {
    loadProject(projectFromDocument(d), id)
  }

  // ---- levels and variants ----
  /** Open another level. Undo history is kept: undoing an edit made elsewhere reopens its level. */
  function switchLevel(variantId: Id, levelId: Id) {
    if (variantId === activeVariantId.value && levelId === activeLevelId.value) return
    const target = findLevel({ variants: variants.value }, variantId, levelId)
    if (!target) return
    if (active) active.commit()
    storeOpenLevel()
    activeVariantId.value = variantId
    activeLevelId.value = levelId
    settings.value = { ...settings.value, ceilingHeight: target.ceilingHeight }
    fillRecords(target.plan)
    revision.value++
    graphRevision.value++
    levelRevision.value++
  }

  const activeVariant = computed(() => {
    void levelRevision.value
    return variants.value.find((v) => v.id === activeVariantId.value)!
  })
  const activeLevel = computed(() => activeVariant.value?.levels.find((l) => l.id === activeLevelId.value))

  function replaceVariants(next: Variant[]) {
    variants.value = next
    levelRevision.value++
    revision.value++
  }

  /** Add a level to the open variant and open it. `copy` copies the open level's content. */
  function addLevel(opts: { name?: string; kind?: LevelKind; copy?: 'empty' | 'full'; mezzanine?: Level['mezzanine'] } = {}): Level {
    storeOpenLevel()
    const v = activeVariant.value
    const cur = activeLevel.value!
    const top = v.levels.reduce((a, l) => (l.order > a.order ? l : a), v.levels[0])
    const level = createLevel({
      name: opts.name ?? `${v.levels.length + 1}-й этаж`,
      kind: opts.kind ?? 'storey',
      order: top.order + 1,
      elevation: top.elevation + top.ceilingHeight + 300,
      ceilingHeight: cur.ceilingHeight,
      mezzanine: opts.mezzanine,
      plan: opts.copy === 'full' ? clonePlanWithNewIds(currentPlan()) : emptyPlan(),
    })
    replaceVariants(variants.value.map((x) => (x.id === v.id ? { ...x, levels: [...x.levels, level] } : x)))
    switchLevel(v.id, level.id)
    return level
  }

  /** Delete a level of the open variant (never the last one). */
  function removeLevel(levelId: Id) {
    const v = activeVariant.value
    if (v.levels.length < 2 || !v.levels.some((l) => l.id === levelId)) return
    if (levelId === activeLevelId.value) {
      const other = v.levels.find((l) => l.id !== levelId)!
      switchLevel(v.id, other.id)
    }
    replaceVariants(variants.value.map((x) => (x.id === v.id ? { ...x, levels: x.levels.filter((l) => l.id !== levelId) } : x)))
  }

  function patchLevel(levelId: Id, p: Partial<Pick<Level, 'name' | 'kind' | 'order' | 'elevation' | 'ceilingHeight' | 'mezzanine'>>) {
    const v = activeVariant.value
    replaceVariants(variants.value.map((x) => (x.id === v.id ? { ...x, levels: x.levels.map((l) => (l.id === levelId ? { ...l, ...p } : l)) } : x)))
    if (levelId === activeLevelId.value && p.ceilingHeight !== undefined) settings.value = { ...settings.value, ceilingHeight: p.ceilingHeight }
  }

  /** Add a plan variant. `copy: 'full'` copies every level of the open variant; else one empty level. */
  function addVariant(opts: { name?: string; copy?: 'empty' | 'full' } = {}): Variant {
    storeOpenLevel()
    const src = activeVariant.value
    const levels =
      opts.copy === 'full'
        ? src.levels.map((l) => ({ ...l, id: newId('lv'), plan: clonePlanWithNewIds(l.plan) }))
        : [createLevel({ ceilingHeight: settings.value.ceilingHeight })]
    const v = createVariant(opts.name ?? `Планировка ${variants.value.length + 1}`, levels)
    replaceVariants([...variants.value, v])
    switchLevel(v.id, levels[0].id)
    return v
  }

  function removeVariant(variantId: Id) {
    if (variants.value.length < 2) return
    if (variantId === activeVariantId.value) {
      const other = variants.value.find((v) => v.id !== variantId)!
      switchLevel(other.id, other.levels[0].id)
    }
    replaceVariants(variants.value.filter((v) => v.id !== variantId))
  }

  function patchVariant(variantId: Id, p: Partial<Pick<Variant, 'name' | 'notes'>>) {
    replaceVariants(variants.value.map((v) => (v.id === variantId ? { ...v, ...p } : v)))
  }

  /** Store an image and return its asset id (assets are never undone, only dropped when unused on save). */
  function addAsset(dataUrl: string): Id {
    for (const [k, v] of Object.entries(assets)) if (v === dataUrl) return k
    const id = newId('as')
    assets[id] = dataUrl
    return id
  }

  // ---- derived geometry ----
  // Raw (untracked) view of the wall graph for fast geometry; dependency is graphRevision.
  const graph: WallGraph = markRaw({ nodes: toRaw(nodes), walls: toRaw(walls) })
  /** Wall outlines with every wall joined in (the plan after the works, with demolition marks). */
  const outlinesAll = computed(() => {
    void graphRevision.value
    return computeWallOutlines(graph)
  })
  /** The plan before the works: without new walls and zone lines. Same object as `graph` when there are none. */
  const graphBefore = computed<WallGraph>(() => {
    void graphRevision.value
    let any = false
    for (const id in walls) if (walls[id].status === 'new' || walls[id].type === 'zone') { any = true; break }
    if (!any) return graph
    const kept: WallGraph['walls'] = {}
    for (const id in walls) if (walls[id].status !== 'new' && walls[id].type !== 'zone') kept[id] = toRaw(walls[id])
    return markRaw({ nodes: graph.nodes, walls: kept })
  })
  /** The plan after the works, without walls to demolish (for views that no longer show them). */
  const graphAfter = computed<WallGraph>(() => {
    void graphRevision.value
    let any = false
    for (const id in walls) if (walls[id].status === 'demolish') { any = true; break }
    if (!any) return graph
    const kept: WallGraph['walls'] = {}
    for (const id in walls) if (walls[id].status !== 'demolish') kept[id] = toRaw(walls[id])
    return markRaw({ nodes: graph.nodes, walls: kept })
  })
  const outlinesBefore = computed(() => (graphBefore.value === graph ? outlinesAll.value : computeWallOutlines(graphBefore.value)))
  /** Rooms after the works: walls to demolish do not bound rooms (spec DM-4). */
  const roomsAfterWorks = computed(() => detectPlanRooms(graph, outlinesAll.value))
  /** Rooms before the works: existing walls, including those that will be demolished. */
  const roomsBeforeWorks = computed(() => {
    let demolish = false
    for (const id in walls) if (walls[id].status === 'demolish') { demolish = true; break }
    if (graphBefore.value === graph && !demolish) return roomsAfterWorks.value
    return detectRooms(graphBefore.value, outlinesBefore.value)
  })
  /** Sheet as viewed: the Перегородки sheet has Before / After / Changes views (spec 7.4). */
  const planView = ref<PartitionsView>('changes')
  const view = computed<ViewKey>(() => viewKey(sheet.value, planView.value))
  const beforeView = computed(() => isBeforeView(view.value))
  /** Outlines and rooms of the plan the open view shows. */
  const outlines = computed(() => (beforeView.value ? outlinesBefore.value : outlinesAll.value))
  const detectedRooms = computed(() => (beforeView.value ? roomsBeforeWorks.value : roomsAfterWorks.value))
  /** Plan problems: gaps between walls, overlaps, openings that do not fit (spec RM-2, RM-7, UI-8). */
  const problems = computed(() => {
    void graphRevision.value
    void revision.value
    return findProblems(graph, openings)
  })
  /** Openings that exist in the open view: before the works, new openings are not cut yet. */
  const viewOpenings = computed(() => {
    void revision.value
    if (!beforeView.value) return openings
    const out: Record<string, EntityOf<'openings'>> = {}
    for (const id in openings) {
      const o = openings[id]
      const w = walls[o.wallId]
      if (o.status !== 'new' && w && w.status !== 'new') out[id] = o
    }
    return out
  })
  /** Blocks editable on the open sheet (their size tags are the ones worth showing there). */
  const sheetBlocks = computed(() => {
    void revision.value
    const out: Record<string, EntityOf<'blocks'>> = {}
    for (const id in blocks) if (stateOf(view.value, blockCategory(blocks[id])) === 'edit') out[id] = blocks[id]
    return out
  })
  /** Automatic dimensions and tags of the open sheet (empty when switched off). */
  const autoAnnotations = computed(() =>
    computeAutoAnnotations({
      graph: beforeView.value ? graphBefore.value : isAfterView(view.value) ? graphAfter.value : graph,
      outlines: outlines.value,
      detectedRooms: detectedRooms.value,
      openings: viewOpenings.value,
      blocks: sheetBlocks.value,
      settings: { ...settings.value, autoDimLayers: autoDimLayersFor(settings.value, sheet.value) },
    }),
  )

  // start with an empty project so the store is usable before persistence restores one
  loadProject(createProject(), 'default')

  return {
    // state
    nodes,
    walls,
    rooms,
    roomMeta,
    openings,
    dimensions,
    texts,
    blocks,
    name,
    settings,
    layers,
    notes,
    underlay,
    revision,
    graphRevision,
    projectId,
    sheet,
    planView,
    view,
    groups: records.groups,
    assets,
    variants,
    activeVariantId,
    activeLevelId,
    activeVariant,
    activeLevel,
    levelRevision,
    graph,
    // derived
    outlines,
    outlinesAll,
    detectedRooms,
    roomsBeforeWorks,
    roomsAfterWorks,
    graphBefore,
    problems,
    autoAnnotations,
    // edits
    begin,
    transact,
    activeTx,
    undo,
    redo,
    // io
    snapshot,
    load,
    projectSnapshot,
    loadProject,
    // levels and variants
    switchLevel,
    addLevel,
    removeLevel,
    patchLevel,
    addVariant,
    removeVariant,
    patchVariant,
    addAsset,
  }
})

export type DocumentStore = ReturnType<typeof useDocumentStore>
