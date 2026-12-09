// Minimal promise wrapper over IndexedDB (no dependencies). Data never leaves the device.
const DB_NAME = 'floorsketch'
const DB_VERSION = 1
const STORE = 'projects'

export interface StoredProject {
  id: string
  name: string
  updatedAt: number
  data: unknown
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return dbPromise
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode)
        const req = fn(t.objectStore(STORE))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      }),
  )
}

export const idb = {
  put: (p: StoredProject) => tx('readwrite', (s) => s.put(p)),
  get: (id: string) => tx<StoredProject | undefined>('readonly', (s) => s.get(id)),
  delete: (id: string) => tx('readwrite', (s) => s.delete(id)),
  list: () => tx<StoredProject[]>('readonly', (s) => s.getAll()),
}
