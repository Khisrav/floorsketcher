import { defineStore } from 'pinia'
import { computed, shallowRef } from 'vue'
import type { Collection } from '../model/types'

export type MetaKey = 'name' | 'settings' | 'layers' | 'notes' | 'underlay'

/** One atomic change. `before`/`after` undefined = entity absent. Entities are immutable values. */
export type Change =
  | { coll: Collection; id: string; before: unknown; after: unknown }
  | { coll: 'meta'; id: MetaKey; before: unknown; after: unknown }

export interface HistoryEntry {
  label: string
  changes: Change[]
  time: number
}

const LIMIT = 500

/**
 * Command stack. Entries are produced by document transactions (see stores/document.ts):
 * every user action is one entry holding before/after values of each touched entity, so
 * undo/redo are exact and cheap regardless of which tool produced them.
 */
export const useHistoryStore = defineStore('history', () => {
  const undoStack = shallowRef<HistoryEntry[]>([])
  const redoStack = shallowRef<HistoryEntry[]>([])

  const canUndo = computed(() => undoStack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)
  const undoLabel = computed(() => undoStack.value.at(-1)?.label ?? '')
  const redoLabel = computed(() => redoStack.value.at(-1)?.label ?? '')

  function push(entry: HistoryEntry) {
    const next = undoStack.value.slice(-(LIMIT - 1))
    next.push(entry)
    undoStack.value = next
    redoStack.value = []
  }

  function popUndo(): HistoryEntry | undefined {
    const s = undoStack.value
    if (!s.length) return
    const e = s[s.length - 1]
    undoStack.value = s.slice(0, -1)
    redoStack.value = [...redoStack.value, e]
    return e
  }

  function popRedo(): HistoryEntry | undefined {
    const s = redoStack.value
    if (!s.length) return
    const e = s[s.length - 1]
    redoStack.value = s.slice(0, -1)
    undoStack.value = [...undoStack.value, e]
    return e
  }

  function clear() {
    undoStack.value = []
    redoStack.value = []
  }

  return { undoStack, redoStack, canUndo, canRedo, undoLabel, redoLabel, push, popUndo, popRedo, clear }
})
