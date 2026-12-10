<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { formatArea, formatLength } from '../../model/units'
import { autoRoomName, polygonPerimeter } from '../../model/rooms'
import { polygonArea } from '../../geometry/polygon'
import NumberField from '../NumberField.vue'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)

const manual = computed(() => doc.rooms[props.id])
const auto = computed(() => (manual.value ? undefined : doc.detectedRooms.find((r) => r.key === props.id)))
const found = computed(() => !!manual.value || !!auto.value)

const name = computed(() => {
  if (manual.value) return manual.value.name
  return autoRoomName(
    props.id,
    doc.detectedRooms.map((r) => r.key),
    doc.roomMeta,
  )
})
const area = computed(() =>
  manual.value ? polygonArea(manual.value.points) : (auto.value?.area ?? 0),
)
const perimeter = computed(() =>
  manual.value ? polygonPerimeter(manual.value.points) : auto.value ? polygonPerimeter(auto.value.innerPolygon) : 0,
)

const height = computed(() =>
  (manual.value ? manual.value.height : doc.roomMeta[props.id]?.height) ?? doc.settings.ceilingHeight,
)
const ownHeight = computed(() => (manual.value ? manual.value.height : doc.roomMeta[props.id]?.height) !== undefined)

function setName(v: string) {
  const n = v.trim()
  if (manual.value) {
    doc.transact('Rename room', (tx) => tx.patch('rooms', props.id, { name: n || 'Room' }))
  } else if (auto.value) {
    doc.transact('Rename room', (tx) => tx.set('roomMeta', props.id, { ...doc.roomMeta[props.id], name: n }))
  }
}
function setHeight(v: number | undefined) {
  if (manual.value) {
    doc.transact('Room height', (tx) => tx.patch('rooms', props.id, { height: v }))
  } else if (auto.value) {
    doc.transact('Room height', (tx) => tx.set('roomMeta', props.id, { name: doc.roomMeta[props.id]?.name ?? '', height: v }))
  }
}
/** Make this room's height the default for every room (clearing per-room overrides). */
function heightForAll() {
  const v = height.value
  doc.transact('Ceiling height for all rooms', (tx) => {
    tx.setMeta('settings', { ...doc.settings, ceilingHeight: v })
    for (const id in doc.rooms) if (doc.rooms[id].height !== undefined) tx.patch('rooms', id, { height: undefined })
    for (const k in doc.roomMeta) if (doc.roomMeta[k].height !== undefined) tx.set('roomMeta', k, { name: doc.roomMeta[k].name })
  })
}
</script>

<template>
  <div v-if="found">
    <div class="panel-title">Room</div>
    <div class="field">
      <span class="field-label">Name</span>
      <input class="input" type="text" :value="name" @change="setName(($event.target as HTMLInputElement).value)" />
    </div>
    <div class="field">
      <span class="field-label">Area</span>
      <span>{{ formatArea(area) }}</span>
    </div>
    <div class="field">
      <span class="field-label">Perimeter</span>
      <span>{{ formatLength(perimeter, units, true) }}</span>
    </div>
    <div class="field">
      <span class="field-label">Ceiling</span>
      <NumberField :model-value="height" :units="units" :min="1000" @update:model-value="setHeight" />
    </div>
    <div class="flex gap-1 px-3 pb-1">
      <button class="btn flex-1 justify-center text-[12px]" title="Use this height as the default for every room" @click="heightForAll">
        Use for all rooms
      </button>
      <button v-if="ownHeight" class="btn justify-center text-[12px]" title="Use the document's default height" @click="setHeight(undefined)">
        Reset
      </button>
    </div>
    <div v-if="manual" class="field">
      <span class="field-label">Vertices</span>
      <span>{{ manual.points.length }}</span>
    </div>
    <p v-else class="mt-2 text-[12px] text-slate-500">Detected from walls: the outline follows the walls.</p>
  </div>
</template>
