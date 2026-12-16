// Minimal promise wrapper over IndexedDB (no dependencies). Data never leaves the device.
const DB_NAME = 'floorsketch'
const DB_VERSION = 2
const STORE = 'projects'
/** Undo history per project (spec 5.5: the last 200 steps survive a reload). */
const HISTORY = 'history'

export interface StoredProject {
  id: string
  name: string
  updatedAt: number
  /** Approximate size of the saved project in bytes (shown in the project list). */
  size?: number
  data: unknown
}

export interface StoredHistory {
  id: string
  undo: unknown[]
  redo: unknown[]
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(HISTORY)) db.createObjectStore(HISTORY, { keyPath: 'id' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return dbPromise
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode)
        const req = fn(t.objectStore(store))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      }),
  )
}

export const idb = {
  put: (p: StoredProject) => tx('readwrite', (s) => s.put(p)),
  get: (id: string) => tx<StoredProject | undefined>('readonly', (s) => s.get(id)),
  delete: (id: string) => Promise.all([tx('readwrite', (s) => s.delete(id)), tx('readwrite', (s) => s.delete(id), HISTORY)]),
  list: () => tx<StoredProject[]>('readonly', (s) => s.getAll()),
  putHistory: (h: StoredHistory) => tx('readwrite', (s) => s.put(h), HISTORY),
  getHistory: (id: string) => tx<StoredHistory | undefined>('readonly', (s) => s.get(id), HISTORY),
}
