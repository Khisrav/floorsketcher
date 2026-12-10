import { defineStore } from 'pinia'
import { computed, shallowRef, watch } from 'vue'
import type { SelRef, SelectableKind } from '../model/types'
import { useDocumentStore } from './document'

export const selKey = (r: SelRef) => `${r.kind}:${r.id}`

export const useSelectionStore = defineStore('selection', () => {
  const doc = useDocumentStore()
  /** Ordered selection. Replace the array (immutable updates) to trigger reactivity. */
  const items = shallowRef<SelRef[]>([])
  const hover = shallowRef<SelRef | null>(null)

  const keys = computed(() => new Set(items.value.map(selKey)))
  const isEmpty = computed(() => items.value.length === 0)
  const primary = computed(() => items.value[0] ?? null)

  function has(r: SelRef) {
    return keys.value.has(selKey(r))
  }
  function set(refs: SelRef[]) {
    items.value = dedupe(refs)
  }
  function add(refs: SelRef[]) {
    items.value = dedupe([...items.value, ...refs])
  }
  function toggle(r: SelRef) {
    items.value = has(r) ? items.value.filter((x) => selKey(x) !== selKey(r)) : [...items.value, r]
  }
  function clear() {
    if (items.value.length) items.value = []
  }
  function ofKind(kind: SelectableKind): string[] {
    return items.value.filter((r) => r.kind === kind).map((r) => r.id)
  }

  function exists(r: SelRef): boolean {
    if (r.kind === 'autoRoom') return doc.detectedRooms.some((d) => d.key === r.id)
    if (r.kind === 'autoDim') return doc.autoAnnotations.dims.some((d) => d.id === r.id)
    return r.id in (doc as unknown as Record<string, Record<string, unknown>>)[r.kind]
  }

  // Drop references to deleted entities (after undo, delete, etc.)
  watch(
    () => doc.revision,
    () => {
      const next = items.value.filter(exists)
      if (next.length !== items.value.length) items.value = next
      if (hover.value && !exists(hover.value)) hover.value = null
    },
  )

  return { items, hover, keys, isEmpty, primary, has, set, add, toggle, clear, ofKind }
})

function dedupe(refs: SelRef[]): SelRef[] {
  const seen = new Set<string>()
  return refs.filter((r) => {
    const k = selKey(r)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}
