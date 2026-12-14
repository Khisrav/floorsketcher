<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { formatArea, formatLength } from '../../model/units'
import { autoRoomName } from '../../model/rooms'
import { roomQuantities } from '../../model/quantities'
import { ROOM_TYPES, roomAreaFactor } from '../../model/defaults'
import type { RoomProps, RoomType } from '../../model/types'
import NumberField from '../NumberField.vue'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)

const manual = computed(() => doc.rooms[props.id])
const auto = computed(() => (manual.value ? undefined : doc.detectedRooms.find((r) => r.key === props.id)))
const found = computed(() => !!manual.value || !!auto.value)
/** The editable per-room fields, wherever they are stored. */
const own = computed<RoomProps>(() => (manual.value ? manual.value : (doc.roomMeta[props.id] ?? {})))

const name = computed(() => {
  if (manual.value) return manual.value.name
  return autoRoomName(
    props.id,
    doc.detectedRooms.map((r) => r.key),
    doc.roomMeta,
  )
})
const polygon = computed(() => (manual.value ? manual.value.points : (auto.value?.innerPolygon ?? [])))
const height = computed(() => own.value.height ?? doc.settings.ceilingHeight)
const ownHeight = computed(() => own.value.height !== undefined)
const type = computed<RoomType>(() => own.value.type ?? 'room')
const types = computed(() => (manual.value ? ROOM_TYPES : ROOM_TYPES.filter((t) => t.id !== 'zone')))

const q = computed(() => {
  void doc.revision
  return roomQuantities(polygon.value, height.value, doc.graph, doc.openings, doc.blocks)
})
const factor = computed(() => roomAreaFactor(type.value))

/** Write some of the per-room fields (to the room itself, or to the detected room's metadata). */
function patch(label: string, p: RoomProps & { name?: string }) {
  if (manual.value) {
    doc.transact(label, (tx) => tx.patch('rooms', props.id, p))
  } else if (auto.value) {
    const cur = doc.roomMeta[props.id] ?? { name: '' }
    doc.transact(label, (tx) => tx.set('roomMeta', props.id, { ...cur, ...p, name: p.name ?? cur.name }))
  }
}
function setName(v: string) {
  const n = v.trim()
  patch('Rename room', { name: manual.value ? n || 'Room' : n })
}
const setHeight = (v: number | undefined) => patch('Room height', { height: v })
const setType = (t: RoomType) => patch('Room type', { type: t === 'room' ? undefined : t })
const setLevel = (v: number) => patch('Floor level', { floorLevel: v || undefined })

/** Make this room's height the default for every room (clearing per-room overrides). */
function heightForAll() {
  const v = height.value
  doc.transact('Ceiling height for all rooms', (tx) => {
    tx.setMeta('settings', { ...doc.settings, ceilingHeight: v })
    for (const id in doc.rooms) if (doc.rooms[id].height !== undefined) tx.patch('rooms', id, { height: undefined })
    for (const k in doc.roomMeta) if (doc.roomMeta[k].height !== undefined) tx.set('roomMeta', k, { ...doc.roomMeta[k], height: undefined })
  })
}
const m2 = (v: number) => formatArea(v)
</script>

<template>
  <div v-if="found">
    <div class="panel-title">Room</div>
    <div class="field">
      <span class="field-label">Name</span>
      <input class="input" type="text" list="room-name-suggestions" title="Name (double-click the room on the plan or press F2 to rename it there)" :value="name" @change="setName(($event.target as HTMLInputElement).value)" />
    </div>
    <div class="field">
      <span class="field-label">Type</span>
      <select class="input" :value="type" @change="setType(($event.target as HTMLSelectElement).value as RoomType)">
        <option v-for="t in types" :key="t.id" :value="t.id">{{ t.label }}</option>
      </select>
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
    <div class="field" title="Floor level relative to the rest of the apartment, e.g. +150 for a podium or -20 for a bathroom">
      <span class="field-label">Floor level</span>
      <NumberField :model-value="own.floorLevel ?? 0" :units="units" @update:model-value="setLevel" />
    </div>

    <div class="panel-title">Areas</div>
    <div class="field">
      <span class="field-label">Floor</span>
      <span class="tabular-nums">{{ m2(q.floor) }}</span>
    </div>
    <div v-if="factor !== 1 && type !== 'zone'" class="field" title="Balconies count at 0.3 and loggias at 0.5 of their area in the total">
      <span class="field-label">Counted</span>
      <span class="tabular-nums">{{ m2(q.floor * factor) }} <span class="text-slate-400">× {{ factor }}</span></span>
    </div>
    <div class="field">
      <span class="field-label">Ceiling</span>
      <span class="tabular-nums">{{ m2(q.ceiling) }}</span>
    </div>
    <div class="field" title="Perimeter × ceiling height, minus doors and windows">
      <span class="field-label">Walls</span>
      <span class="tabular-nums">{{ m2(q.wallNet) }}</span>
    </div>
    <div class="field">
      <span class="field-label">Openings</span>
      <span class="tabular-nums"
        >{{ m2(q.openings) }} <span class="text-slate-400">{{ q.doors }}D {{ q.windows }}W</span></span
      >
    </div>
    <div class="field">
      <span class="field-label">Perimeter</span>
      <span class="tabular-nums">{{ formatLength(q.perimeter, units, true) }}</span>
    </div>
    <div class="field" title="Perimeter minus door openings">
      <span class="field-label">Skirting</span>
      <span class="tabular-nums">{{ formatLength(q.skirting, units, true) }}</span>
    </div>
    <div v-if="manual" class="field">
      <span class="field-label">Vertices</span>
      <span>{{ manual.points.length }}</span>
    </div>
    <p v-else class="mt-2 px-3 text-[12px] text-slate-500">Detected from walls: the outline follows the walls.</p>
  </div>
</template>
