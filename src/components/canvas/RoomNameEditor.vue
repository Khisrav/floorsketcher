<script setup lang="ts">
// In-place room name editor over the room's label (double-click a room or its label, or F2 with a
// room selected). Enter / clicking elsewhere saves, Esc cancels. Offers common names as suggestions.
import { computed, nextTick, ref, watch } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { useToolStore } from '../../stores/tool'
import { useViewStore } from '../../stores/view'
import { useRoomLabels } from '../../composables/roomLabels'
import { renameRoom } from '../../model/edit'
import { ROOM_NAME_SUGGESTIONS } from '../../model/rooms'

const doc = useDocumentStore()
const tools = useToolStore()
const view = useViewStore()
const labels = useRoomLabels()
const input = ref<HTMLInputElement>()
const draft = ref('')

const room = computed(() => {
  const e = tools.roomEdit
  return e ? (labels.value.find((l) => l.kind === e.kind && l.id === e.id) ?? null) : null
})
/** The stored name ('' for a detected room still called "Room N"). */
const stored = computed(() => {
  const e = tools.roomEdit
  if (!e) return ''
  return e.kind === 'rooms' ? (doc.rooms[e.id]?.name ?? '') : (doc.roomMeta[e.id]?.name ?? '')
})

const box = computed(() => {
  const r = room.value
  if (!r) return null
  const px = Math.max(14, Math.min(28, r.size.name * view.zoom))
  // centred on the name line (its baseline sits 0.15 em above the label anchor)
  const c = view.toScreen({ x: r.at.x, y: r.at.y - r.size.name * 0.5 })
  const w = Math.max(200, (draft.value.length + 2) * px * 0.62)
  return { left: c.x - w / 2, top: c.y - px * 0.85, width: w, height: px * 1.7, font: px }
})

watch(
  () => tools.roomEdit,
  async (e) => {
    if (!e) return
    // a detected room without a name of its own starts empty, showing "Room N" as the placeholder
    draft.value = stored.value
    await nextTick()
    input.value?.focus()
    input.value?.select()
  },
)
// the room went away (undo, wall deleted ...): stop editing
watch(room, (r) => {
  if (!r && tools.roomEdit) tools.roomEdit = null
})

function save() {
  const e = tools.roomEdit
  if (!e) return
  tools.roomEdit = null
  renameRoom(doc, e, draft.value)
}
function cancel() {
  tools.roomEdit = null
}
function onKey(e: KeyboardEvent) {
  e.stopPropagation()
  if (e.key === 'Enter') {
    e.preventDefault()
    save()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    cancel()
  }
}
</script>

<template>
  <datalist id="room-name-suggestions">
    <option v-for="n in ROOM_NAME_SUGGESTIONS" :key="n" :value="n" />
  </datalist>
  <input
    v-if="room && box"
    ref="input"
    v-model="draft"
    type="text"
    class="input absolute z-40 text-center font-bold shadow-lg"
    list="room-name-suggestions"
    data-room-name-editor
    :placeholder="room.name"
    :style="{ left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px', fontSize: box.font + 'px' }"
    @keydown="onKey"
    @blur="save"
  />
</template>
