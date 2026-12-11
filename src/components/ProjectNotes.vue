<script setup lang="ts">
// Document panel section: project-wide notes plus a list of every item note (click to go there).
import { computed } from 'vue'
import { useDocumentStore } from '../stores/document'
import { useSelectionStore } from '../stores/selection'
import { useViewStore } from '../stores/view'
import { itemLabel, notedItems } from '../model/notes'
import { selectionCenter } from '../model/edit'
import type { SelRef } from '../model/types'

const doc = useDocumentStore()
const sel = useSelectionStore()
const view = useViewStore()
const items = computed(() => notedItems(doc).map((n) => ({ ...n, label: itemLabel(doc, n.ref) })))

function saveNotes(v: string) {
  const text = v.replace(/\s+$/, '')
  if (text !== doc.notes) doc.transact('Edit project notes', (tx) => tx.setMeta('notes', text))
}
/** Select an item and bring it to the middle of the view (zoom unchanged). */
function goTo(r: SelRef) {
  sel.set([r])
  const c = selectionCenter(doc, [r])
  if (!c) return
  const s = view.toScreen(c)
  view.panBy(view.size.width / 2 - s.x, view.size.height / 2 - s.y)
}
</script>

<template>
  <div>
    <div class="panel-title">Notes</div>
    <div class="field">
      <textarea
        class="input !h-auto py-1 leading-snug"
        rows="3"
        placeholder="Project notes: client wishes, materials, questions…"
        aria-label="Project notes"
        :value="doc.notes"
        @change="saveNotes(($event.target as HTMLTextAreaElement).value)"
        @keydown.esc="($event.target as HTMLTextAreaElement).blur()"
      />
    </div>
    <ul v-if="items.length" class="px-3 pt-1" aria-label="Item notes">
      <li v-for="n in items" :key="n.ref.kind + n.ref.id">
        <button
          class="flex w-full items-baseline gap-1.5 rounded px-1 py-0.5 text-left text-[12px] hover:bg-slate-100 dark:hover:bg-slate-800"
          :title="n.note"
          @click="goTo(n.ref)"
        >
          <span class="shrink-0 font-medium text-slate-700 dark:text-slate-200">{{ n.label }}</span>
          <span class="truncate text-slate-500 dark:text-slate-400">{{ n.note }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
