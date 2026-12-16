<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '../NumberField.vue'
import { useDocumentStore } from '../../stores/document'
import { clampOffset, overlapsOpening } from '../../model/openings'
import { wallLength as wallLengthOf } from '../../model/ops'
import { toggleOpeningDemolish } from '../../model/demolish'
import { BALCONY_DOOR_WIDTH, DOOR_STYLES, WINDOW_STYLES, doorHasHinge, doorHasSide, doorStyle, nicheDepth, openingHeight, openingSill, windowStyle } from '../../model/defaults'
import type { DoorStyle, Opening, WindowStyle } from '../../model/types'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const o = computed(() => doc.openings[props.id])
// arc length on a curved wall
const wallLength = computed(() => {
  const w = o.value && doc.walls[o.value.wallId]
  return w ? wallLengthOf(doc.graph, w) : 0
})
const offset = computed(() => (o.value ? clampOffset(o.value.offset, o.value.width, wallLength.value) : 0))
const fromStart = computed(() => offset.value - (o.value?.width ?? 0) / 2)
const fromEnd = computed(() => wallLength.value - offset.value - (o.value?.width ?? 0) / 2)

function apply(label: string, width: number, off: number) {
  if (!o.value || width <= 0) return
  const c = clampOffset(off, width, wallLength.value)
  if (overlapsOpening(doc.openings, o.value.wallId, c, width, wallLength.value, props.id)) return
  doc.transact(label, (tx) => tx.patch('openings', props.id, { width, offset: c }))
}
const setWidth = (w: number) => apply('Set opening width', w, offset.value)
const setOffset = (v: number) => apply('Move opening', o.value!.width, v)
const setFromStart = (v: number) => apply('Move opening', o.value!.width, v + o.value!.width / 2)
const setFromEnd = (v: number) => apply('Move opening', o.value!.width, wallLength.value - v - o.value!.width / 2)
const thickness = computed(() => (o.value ? (doc.walls[o.value.wallId]?.thickness ?? 0) : 0))
const style = computed(() => (o.value ? doorStyle(o.value) : 'single'))
const TITLE = { door: 'Door', window: 'Window', niche: 'Niche' }
const newWall = computed(() => (o.value ? doc.walls[o.value.wallId]?.status === 'new' : false))
function setField(label: string, p: Partial<Pick<Opening, 'height' | 'sill' | 'reveal' | 'revealAngle' | 'sillDepth' | 'depth' | 'style' | 'windowStyle' | 'panels' | 'doorWidth'>>) {
  doc.transact(label, (tx) => tx.patch('openings', props.id, p))
}
function setHinge(h: 'start' | 'end') {
  doc.transact('Flip hinge', (tx) => tx.patch('openings', props.id, { hinge: h }))
}
function flipSide() {
  doc.transact('Flip side', (tx) => tx.patch('openings', props.id, { side: o.value!.side === 1 ? -1 : 1 }))
}
</script>

<template>
  <div v-if="o">
    <div class="panel-title">{{ TITLE[o.kind] }}</div>
    <p v-if="o.status === 'new'" class="mx-3 mb-1 rounded bg-sky-50 px-2 py-1 text-[11px] text-sky-800 dark:bg-sky-500/10 dark:text-sky-300">
      New opening cut into an existing wall (part of the works).
    </p>
    <label v-else-if="o.kind !== 'niche' && !newWall" class="field" title="Remove the door or window; the hole stays in the wall">
      <span class="field-label">Demolish</span>
      <input type="checkbox" class="accent-sky-600" :checked="!!o.demolish" @change="toggleOpeningDemolish(doc, o.id)" />
    </label>
    <div v-if="o.kind === 'door'" class="field">
      <span class="field-label">Type</span>
      <select class="input" :value="style" @change="setField('Door type', { style: ($event.target as HTMLSelectElement).value as DoorStyle })">
        <option v-for="d in DOOR_STYLES" :key="d.id" :value="d.id">{{ d.label }}</option>
      </select>
    </div>
    <div class="field">
      <span class="field-label">Width</span>
      <NumberField :model-value="o.width" :units="units" :min="100" @update:model-value="setWidth" />
    </div>
    <div class="field">
      <span class="field-label">Offset</span>
      <NumberField :model-value="offset" :units="units" @update:model-value="setOffset" />
    </div>
    <div class="field">
      <span class="field-label">From start</span>
      <NumberField :model-value="fromStart" :units="units" @update:model-value="setFromStart" />
    </div>
    <div class="field">
      <span class="field-label">From end</span>
      <NumberField :model-value="fromEnd" :units="units" @update:model-value="setFromEnd" />
    </div>
    <div class="field">
      <span class="field-label">Height</span>
      <NumberField :model-value="openingHeight(o)" :units="units" :min="100" @update:model-value="(v) => setField('Set opening height', { height: v })" />
    </div>
    <div v-if="o.kind !== 'door'" class="field">
      <span class="field-label">{{ o.kind === 'window' ? 'Sill height' : 'From floor' }}</span>
      <NumberField :model-value="openingSill(o)" :units="units" :min="0" @update:model-value="(v) => setField('Set sill height', { sill: v })" />
    </div>
    <template v-if="o.kind === 'window'">
      <div class="field">
        <span class="field-label">Type</span>
        <select class="input" :value="windowStyle(o)" @change="setField('Window type', { windowStyle: (($event.target as HTMLSelectElement).value as WindowStyle) === 'standard' ? undefined : (($event.target as HTMLSelectElement).value as WindowStyle) })">
          <option v-for="ws in WINDOW_STYLES" :key="ws.id" :value="ws.id">{{ ws.label }}</option>
        </select>
      </div>
      <div v-if="windowStyle(o) === 'standard' || windowStyle(o) === 'balconyBlock'" class="field">
        <span class="field-label">Panels</span>
        <NumberField :model-value="o.panels ?? 1" kind="number" :min="1" :max="8" @update:model-value="(v) => setField('Window panels', { panels: v > 1 ? Math.round(v) : undefined })" />
      </div>
      <template v-if="windowStyle(o) === 'balconyBlock'">
        <div class="field" title="Width of the balcony door; the door reaches the floor">
          <span class="field-label">Door width</span>
          <NumberField :model-value="o.doorWidth ?? BALCONY_DOOR_WIDTH" :units="units" :min="400" :max="o.width - 100" @update:model-value="(v) => setField('Balcony door width', { doorWidth: v })" />
        </div>
        <div class="field">
          <span class="field-label">Door on</span>
          <select class="input" :value="o.hinge" @change="setHinge(($event.target as HTMLSelectElement).value as 'start' | 'end')">
            <option value="start">Wall start side</option>
            <option value="end">Wall end side</option>
          </select>
        </div>
      </template>
      <div class="field" title="Depth from the interior wall face to the window frame (0 = frame centred in the wall)">
        <span class="field-label">Reveal</span>
        <NumberField :model-value="o.reveal ?? 0" :units="units" :min="0" @update:model-value="(v) => setField('Set reveal depth', { reveal: v || undefined })" />
      </div>
      <div class="field" title="Splay of the interior reveals (0° = square)">
        <span class="field-label">Reveal angle</span>
        <NumberField :model-value="o.revealAngle ?? 0" kind="number" suffix="°" :min="0" :max="60" @update:model-value="(v) => setField('Set reveal angle', { revealAngle: v || undefined })" />
      </div>
      <div class="field" title="How far the window sill board projects into the room past the wall face (0 = none)">
        <span class="field-label">Sill board</span>
        <NumberField :model-value="o.sillDepth ?? 0" :units="units" :min="0" @update:model-value="(v) => setField('Set sill board', { sillDepth: v || undefined })" />
      </div>
      <div class="field">
        <span class="field-label">Room side</span>
        <button class="input" type="button" title="Which side of the wall faces the room (where the sill board is)" @click="flipSide">Flip side</button>
      </div>
    </template>
    <template v-if="o.kind === 'niche'">
      <div class="field">
        <span class="field-label">Depth</span>
        <NumberField :model-value="nicheDepth(o, thickness)" :units="units" :min="10" :max="thickness - 10" @update:model-value="(v) => setField('Set niche depth', { depth: v })" />
      </div>
      <div class="field">
        <span class="field-label">Face</span>
        <button class="input" type="button" title="Move the niche to the other face of the wall" @click="flipSide">Flip side</button>
      </div>
    </template>
    <template v-if="o.kind === 'door'">
      <div v-if="doorHasHinge(style)" class="field">
        <span class="field-label">{{ style === 'sliding' || style === 'pocket' ? 'Opens to' : 'Hinge' }}</span>
        <select class="input" :value="o.hinge" @change="setHinge(($event.target as HTMLSelectElement).value as 'start' | 'end')">
          <option value="start">Start</option>
          <option value="end">End</option>
        </select>
      </div>
      <div v-if="doorHasSide(style)" class="field">
        <span class="field-label">{{ style === 'sliding' ? 'Track' : 'Swing' }}</span>
        <button class="input" type="button" @click="flipSide">Flip side</button>
      </div>
    </template>
  </div>
</template>
