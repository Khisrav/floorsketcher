import { watch } from 'vue'
import { useDocumentStore } from '../stores/document'
import { useViewStore } from '../stores/view'
import { createEmptyDoc } from '../model/defaults'
import { newId } from '../model/ids'
import type { FloorDocument } from '../model/types'
import { polygonBounds } from '../geometry/polygon'
import { idb, type StoredProject } from './idb'

const LAST_KEY = 'floorsketch:last-project'
export const FILE_EXT = '.floorsketch.json'

/** Validate & normalise an unknown JSON value into a FloorDocument (throws on garbage). */
export function parseProject(json: unknown): FloorDocument {
  const raw = (json && typeof json === 'object' && 'document' in json ? (json as { document: unknown }).document : json) as
    | Partial<FloorDocument>
    | undefined
  if (!raw || typeof raw !== 'object' || raw.version !== 1 || typeof raw.nodes !== 'object' || typeof raw.walls !== 'object')
    throw new Error('Not a FloorSketch project file')
  const base = createEmptyDoc()
  return { ...base, ...raw, settings: { ...base.settings, ...raw.settings, autoDimLayers: { ...base.settings.autoDimLayers, ...raw.settings?.autoDimLayers } }, layers: { ...base.layers, ...raw.layers } } as FloorDocument
}

export function serializeProject(d: FloorDocument): string {
  return JSON.stringify({ app: 'FloorSketch', format: 1, savedAt: new Date().toISOString(), document: d }, null, 1)
}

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
  const view = useViewStore()
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving = Promise.resolve()
  let ready = false

  async function saveNow() {
    const d = doc.snapshot()
    const rec: StoredProject = { id: doc.projectId, name: d.name, updatedAt: Date.now(), data: d }
    saving = saving.then(() => idb.put(rec).then(() => undefined)).catch((e) => console.error('Autosave failed', e))
    localStorage.setItem(LAST_KEY, doc.projectId)
    await saving
  }

  watch(
    () => doc.revision,
    () => {
      if (!ready) return
      clearTimeout(timer)
      timer = setTimeout(saveNow, 400)
    },
  )
  window.addEventListener('beforeunload', () => {
    if (timer) {
      clearTimeout(timer)
      void saveNow()
    }
  })

  async function restore() {
    try {
      const id = localStorage.getItem(LAST_KEY)
      const rec = id ? await idb.get(id) : undefined
      if (rec) {
        doc.load(parseProject(rec.data), rec.id)
        requestAnimationFrame(() => view.fitBounds(documentBounds(doc.snapshot())))
      } else {
        doc.load(createEmptyDoc(), newId('p'))
        requestAnimationFrame(() => view.fitBounds(null))
      }
    } catch (e) {
      console.error('Restore failed', e)
      doc.load(createEmptyDoc(), newId('p'))
    }
    ready = true
  }

  async function newProject() {
    await saveNow()
    doc.load(createEmptyDoc(), newId('p'))
    view.fitBounds(null)
    await saveNow()
  }

  async function openStored(id: string) {
    await saveNow()
    const rec = await idb.get(id)
    if (!rec) return
    doc.load(parseProject(rec.data), rec.id)
    localStorage.setItem(LAST_KEY, rec.id)
    view.fitBounds(documentBounds(doc.snapshot()))
  }

  async function listStored() {
    const all = await idb.list()
    return all.sort((a, b) => b.updatedAt - a.updatedAt).map(({ id, name, updatedAt }) => ({ id, name, updatedAt }))
  }

  async function deleteStored(id: string) {
    await idb.delete(id)
  }

  function exportFile() {
    const d = doc.snapshot()
    downloadBlob(new Blob([serializeProject(d)], { type: 'application/json' }), safeName(d.name) + FILE_EXT)
  }

  async function importFile(file: File) {
    const json = JSON.parse(await file.text())
    const d = parseProject(json)
    await saveNow()
    doc.load(d, newId('p'))
    view.fitBounds(documentBounds(d))
    await saveNow()
  }

  return { restore, saveNow, newProject, openStored, listStored, deleteStored, exportFile, importFile }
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
