<script setup lang="ts">
// Note of the selected item, below its property editor. Saved (one undo step) when the field loses focus.
import { computed, nextTick, ref, watch } from 'vue'
import { useDocumentStore } from '../stores/document'
import { useToolStore } from '../stores/tool'
import { noteOf, setNote } from '../model/notes'
import type { SelRef } from '../model/types'

const props = defineProps<{ item: SelRef }>()
const doc = useDocumentStore()
const tools = useToolStore()
const el = ref<HTMLTextAreaElement | null>(null)
const note = computed(() => noteOf(doc, props.item))

function focus() {
  void nextTick(() => {
    el.value?.focus()
    el.value?.scrollIntoView({ block: 'nearest' })
  })
}
// the context menu's "Add note…" selects the item, waits a tick for this field to mount, then bumps noteFocus
watch(() => tools.noteFocus, focus)
</script>

<template>
  <div>
    <div class="panel-title">Note</div>
    <div class="field">
      <textarea
        ref="el"
        class="input !h-auto py-1 leading-snug"
        rows="3"
        placeholder="Add a note for this item…"
        aria-label="Item note"
        :value="note"
        @change="setNote(doc, item, ($event.target as HTMLTextAreaElement).value)"
        @keydown.esc="($event.target as HTMLTextAreaElement).blur()"
      />
    </div>
  </div>
</template>
