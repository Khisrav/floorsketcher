<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { formatArea, formatLength } from '../../model/units'
import { autoRoomName, polygonPerimeter } from '../../model/rooms'
import { polygonArea } from '../../geometry/polygon'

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

function setName(v: string) {
  const n = v.trim()
  if (manual.value) {
    doc.transact('Rename room', (tx) => tx.patch('rooms', props.id, { name: n || 'Room' }))
  } else if (auto.value) {
    doc.transact('Rename room', (tx) => tx.set('roomMeta', props.id, { name: n }))
  }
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
    <div v-if="manual" class="field">
      <span class="field-label">Vertices</span>
      <span>{{ manual.points.length }}</span>
    </div>
    <p v-else class="mt-2 text-[12px] text-slate-500">Detected from walls: the outline follows the walls.</p>
  </div>
</template>
