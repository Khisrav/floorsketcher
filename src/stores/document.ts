import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowReactive, shallowRef, toRaw } from 'vue'
import { createEmptyDoc } from '../model/defaults'
import type { Collection, DocSettings, EntityOf, FloorDocument, LayerId, LayerState, Underlay } from '../model/types'
import { computeWallOutlines, type WallGraph } from '../geometry/walls'
import { detectPlanRooms, type DetectedRoom } from '../geometry/rooms'
import { labelPoint, pointInPolygon } from '../geometry/polygon'
import { useHistoryStore, type Change, type MetaKey } from './history'
import { computeAutoAnnotations } from '../model/autodims'

const COLLECTIONS: Collection[] = ['nodes', 'walls', 'rooms', 'roomMeta', 'openings', 'dimensions', 'texts', 'blocks']

type Records = { [C in Collection]: Record<string, EntityOf<C>> }
type MetaValues = { name: string; settings: DocSettings; layers: Record<LayerId, LayerState>; notes: string; underlay: Underlay | null }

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
  const settings = shallowRef<DocSettings>(createEmptyDoc().settings)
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
      else if (id === 'settings') settings.value = value as DocSettings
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
    /** Rooms as they were when the transaction began (used to carry room names over). */
    roomsBefore: DetectedRoom[] | null = null
    constructor(public label: string) {
      // only worth capturing when some room has a custom name
      if (Object.keys(roomMeta).length) this.roomsBefore = detectedRooms.value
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
      if (changes.length) history.push({ label: label ?? this.label, changes, time: Date.now() })
    }
    /**
     * Auto-room names are keyed by the room's node loop, which changes whenever a wall on its
     * outline is split or moved. Re-attach each orphaned name to the new room that contains the
     * old room's label point (when a room is split in two, the part holding the label keeps it).
     */
    private carryRoomNames() {
      const before = this.roomsBefore
      if (!before) return
      let graphTouched = false
      for (const c of this.changes.values()) if (c.coll === 'nodes' || c.coll === 'walls') { graphTouched = true; break }
      if (!graphTouched) return
      const after = detectedRooms.value
      const afterKeys = new Set(after.map((r) => r.key))
      for (const old of before) {
        const meta = roomMeta[old.key]
        if (!meta || afterKeys.has(old.key)) continue
        const p = labelPoint(old.innerPolygon)
        const target = after.find((r) => !roomMeta[r.key] && pointInPolygon(p, r.innerPolygon))
        if (target) this.set('roomMeta', target.key, meta)
        this.remove('roomMeta', old.key)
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

  function undo() {
    if (active) active.cancel()
    const e = history.popUndo()
    if (!e) return
    for (let i = e.changes.length - 1; i >= 0; i--) rawSet(e.changes[i].coll, e.changes[i].id, e.changes[i].before)
  }
  function redo() {
    if (active) active.cancel()
    const e = history.popRedo()
    if (!e) return
    for (const c of e.changes) rawSet(c.coll, c.id, c.after)
  }

  // ---- whole-document I/O ----
  function snapshot(): FloorDocument {
    const d = createEmptyDoc(name.value)
    d.settings = { ...settings.value }
    d.layers = structuredClone(layers.value)
    if (notes.value) d.notes = notes.value
    if (underlay.value) d.underlay = underlay.value
    for (const c of COLLECTIONS) (d as unknown as Records)[c] = { ...(records[c] as object) } as never
    return d
  }

  function load(d: FloorDocument, id = 'default') {
    if (active) active.cancel()
    const base = createEmptyDoc()
    for (const c of COLLECTIONS) {
      const rec = records[c] as Record<string, unknown>
      for (const k of Object.keys(rec)) delete rec[k]
      const src = (d as unknown as Records)[c] ?? {}
      for (const [k, val] of Object.entries(src)) rec[k] = Object.freeze({ ...(val as object) })
    }
    name.value = d.name ?? base.name
    settings.value = {
      ...base.settings,
      ...d.settings,
      autoDimLayers: { ...base.settings.autoDimLayers, ...d.settings?.autoDimLayers },
    }
    layers.value = { ...base.layers, ...d.layers }
    notes.value = typeof d.notes === 'string' ? d.notes : ''
    underlay.value = d.underlay && typeof d.underlay.src === 'string' ? Object.freeze({ ...d.underlay }) : null
    projectId.value = id
    history.clear()
    revision.value++
    graphRevision.value++
  }

  // ---- derived geometry ----
  // Raw (untracked) view of the wall graph for fast geometry; dependency is graphRevision.
  const graph: WallGraph = markRaw({ nodes: toRaw(nodes), walls: toRaw(walls) })
  const outlines = computed(() => {
    void graphRevision.value
    return computeWallOutlines(graph)
  })
  const detectedRooms = computed(() => detectPlanRooms(graph, outlines.value))
  /** Automatic dimensions and tags (empty when switched off). */
  const autoAnnotations = computed(() =>
    computeAutoAnnotations({
      graph,
      outlines: outlines.value,
      detectedRooms: detectedRooms.value,
      openings,
      blocks,
      settings: settings.value,
    }),
  )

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
    graph,
    // derived
    outlines,
    detectedRooms,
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
  }
})

export type DocumentStore = ReturnType<typeof useDocumentStore>
