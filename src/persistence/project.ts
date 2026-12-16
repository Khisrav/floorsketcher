import { ref, watch } from 'vue'
import { useDocumentStore } from '../stores/document'
import { useHistoryStore, type HistoryEntry } from '../stores/history'
import { useViewStore } from '../stores/view'
import { newId } from '../model/ids'
import type { FloorDocument } from '../model/types'
import { createProject, type Project } from '../model/project'
import { polygonBounds } from '../geometry/polygon'
import { idb, type StoredProject } from './idb'
import { parseProjectJson } from './schema'
import { FPLAN_EXT, FPLAN_MIME, packFplan, readProjectFile } from './fplan'

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'

const LAST_KEY = 'floorsketch:last-project'
/** Autosave delay after the last change (spec ST-1). */
export const AUTOSAVE_MS = 1000

export function documentBounds(d: Pick<FloorDocument, 'nodes' | 'blocks' | 'texts' | 'rooms'>) {
  const pts = [
    ...Object.values(d.nodes),
    ...Object.values(d.blocks),
    ...Object.values(d.texts),
    ...Object.values(d.rooms).flatMap((r) => r.points),
  ]
  return pts.length ? polygonBounds(pts) : null
}

/**
 * Wires autosave to IndexedDB (debounced) and exposes project-level actions.
 */
let instance: ReturnType<typeof createPersistence> | null = null
export function useProjectPersistence() {
  if (!instance) instance = createPersistence()
  return instance
}

function createPersistence() {
  const doc = useDocumentStore()
  const history = useHistoryStore()
  const view = useViewStore()
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving = Promise.resolve()
  let ready = false
  let askedPersist = false
  const state = ref<SaveState>('idle')
  const error = ref('')

  /** Ask the browser not to evict our storage (spec ST-3); once, after the first save. */
  function askPersistence() {
    if (askedPersist) return
    askedPersist = true
    void navigator.storage?.persist?.().catch(() => undefined)
  }

  async function saveNow() {
    clearTimeout(timer)
    timer = undefined
    const p = doc.projectSnapshot()
    const json = JSON.stringify(p)
    const rec: StoredProject = { id: doc.projectId, name: p.name, updatedAt: Date.now(), size: json.length, data: p }
    const steps = history.persisted()
    state.value = 'saving'
    saving = saving
      .then(() => idb.put(rec))
      .then(() => idb.putHistory({ id: rec.id, undo: steps.undo, redo: steps.redo }))
      .then(() => {
        state.value = 'saved'
        error.value = ''
        askPersistence()
      })
      .catch((e) => {
        console.error('Autosave failed', e)
        state.value = 'error'
        error.value = (e as Error)?.message ?? String(e)
      })
    localStorage.setItem(LAST_KEY, doc.projectId)
    await saving
  }

  watch(
    () => [doc.revision, history.undoStack, history.redoStack],
    () => {
      if (!ready) return
      clearTimeout(timer)
      timer = setTimeout(saveNow, AUTOSAVE_MS)
    },
  )
  window.addEventListener('beforeunload', () => {
    if (timer) void saveNow()
  })

  async function openRecord(rec: StoredProject) {
    const p = parseProjectJson(rec.data)
    doc.loadProject(p, rec.id)
    const h = await idb.getHistory(rec.id).catch(() => undefined)
    if (h) history.restore({ undo: h.undo as HistoryEntry[], redo: h.redo as HistoryEntry[] })
    localStorage.setItem(LAST_KEY, rec.id)
  }

  async function restore() {
    try {
      const id = localStorage.getItem(LAST_KEY)
      const rec = id ? await idb.get(id) : undefined
      if (rec) {
        await openRecord(rec)
        requestAnimationFrame(() => view.fitBounds(documentBounds(doc.snapshot())))
      } else {
        const p = createProject()
        doc.loadProject(p, p.id)
        requestAnimationFrame(() => view.fitBounds(null))
      }
    } catch (e) {
      console.error('Restore failed', e)
      const p = createProject()
      doc.loadProject(p, p.id)
    }
    ready = true
  }

  async function newProject() {
    await saveNow()
    const p = createProject()
    doc.loadProject(p, p.id)
    view.fitBounds(null)
    await saveNow()
  }

  async function openStored(id: string) {
    await saveNow()
    const rec = await idb.get(id)
    if (!rec) return
    await openRecord(rec)
    view.fitBounds(documentBounds(doc.snapshot()))
  }

  async function listStored() {
    const all = await idb.list()
    return all.sort((a, b) => b.updatedAt - a.updatedAt).map(({ id, name, updatedAt, size }) => ({ id, name, updatedAt, size }))
  }

  async function deleteStored(id: string) {
    await idb.delete(id)
  }

  /** Copy a stored project under a new id (spec ST-2). */
  async function duplicateStored(id: string) {
    if (id === doc.projectId) await saveNow()
    const rec = await idb.get(id)
    if (!rec) return
    const p = parseProjectJson(rec.data)
    const copy: Project = { ...p, id: newId('p'), name: `${p.name} (copy)`, createdAt: new Date().toISOString() }
    await idb.put({ id: copy.id, name: copy.name, updatedAt: Date.now(), size: rec.size, data: copy })
  }

  /** Rename a stored project that is not open (the open one is renamed through the document). */
  async function renameStored(id: string, name: string) {
    const rec = await idb.get(id)
    if (!rec) return
    const p = parseProjectJson(rec.data)
    await idb.put({ ...rec, name, data: { ...p, name } })
  }

  /** Download the project as a `.fplan` file (spec 16.2). */
  function exportFile() {
    const p = doc.projectSnapshot()
    downloadBlob(new Blob([packFplan(p) as BlobPart], { type: FPLAN_MIME }), safeName(p.name) + FPLAN_EXT)
  }

  /** Open a `.fplan` or FloorSketch `.json` file as a new project. Throws with a readable reason. */
  async function importFile(file: File) {
    const p = await readProjectFile(file)
    await saveNow()
    const id = newId('p')
    doc.loadProject({ ...p, id }, id)
    view.fitBounds(documentBounds(doc.snapshot()))
    await saveNow()
  }

  return {
    state,
    error,
    restore,
    saveNow,
    newProject,
    openStored,
    listStored,
    deleteStored,
    duplicateStored,
    renameStored,
    exportFile,
    importFile,
  }
}

export function safeName(s: string) {
  return (s || 'plan').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'plan'
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
