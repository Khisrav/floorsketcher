<script setup lang="ts">
// Screen-space markers on items that carry a note; hovering one shows the note.
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { useViewStore } from '../../stores/view'
import { notedItems, itemLabel } from '../../model/notes'
import { selectionCenter } from '../../model/edit'

const doc = useDocumentStore()
const view = useViewStore()
const markers = computed(() =>
  notedItems(doc)
    .filter((n) => doc.layers[n.layer].visible)
    .flatMap((n) => {
      const c = selectionCenter(doc, [n.ref])
      if (!c) return []
      const s = view.toScreen(c)
      // rooms carry their label at the centre: sit the marker above it
      const dy = n.ref.kind === 'rooms' || n.ref.kind === 'autoRoom' ? -34 : -12
      return [{ key: n.ref.kind + n.ref.id, x: s.x + 8, y: s.y + dy, title: `${itemLabel(doc, n.ref)}: ${n.note}` }]
    }),
)
</script>

<template>
  <g class="note-markers">
    <g v-for="m in markers" :key="m.key" :transform="`translate(${m.x} ${m.y})`" style="cursor: help">
      <title>{{ m.title }}</title>
      <path d="M0 0h14v10H6l-3.5 3V10H0z" fill="#fbbf24" stroke="#b45309" stroke-width="1" stroke-linejoin="round" />
      <path d="M3 3.5h8M3 6.5h5" stroke="#78350f" stroke-width="1" stroke-linecap="round" />
    </g>
  </g>
</template>
