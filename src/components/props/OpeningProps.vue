<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '../NumberField.vue'
import { useDocumentStore } from '../../stores/document'
import { clampOffset, overlapsOpening } from '../../model/openings'
import { openingHeight, openingSill } from '../../model/defaults'
import type { Opening } from '../../model/types'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const o = computed(() => doc.openings[props.id])
const wallLength = computed(() => {
  const w = o.value && doc.walls[o.value.wallId]
  const a = w && doc.nodes[w.a]
  const b = w && doc.nodes[w.b]
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0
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
function setField(label: string, p: Partial<Pick<Opening, 'height' | 'sill' | 'reveal'>>) {
  doc.transact(label, (tx) => tx.patch('openings', props.id, p))
}
function setHinge(h: 'start' | 'end') {
  doc.transact('Flip hinge', (tx) => tx.patch('openings', props.id, { hinge: h }))
}
function flipSide() {
  doc.transact('Flip swing side', (tx) => tx.patch('openings', props.id, { side: o.value!.side === 1 ? -1 : 1 }))
}
</script>

<template>
  <div v-if="o">
    <div class="panel-title">{{ o.kind === 'door' ? 'Door' : 'Window' }}</div>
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
    <template v-if="o.kind === 'window'">
      <div class="field">
        <span class="field-label">Sill height</span>
        <NumberField :model-value="openingSill(o)" :units="units" :min="0" @update:model-value="(v) => setField('Set sill height', { sill: v })" />
      </div>
      <div class="field" title="Depth from the interior wall face to the window frame (0 = none)">
        <span class="field-label">Reveal</span>
        <NumberField :model-value="o.reveal ?? 0" :units="units" :min="0" @update:model-value="(v) => setField('Set reveal depth', { reveal: v || undefined })" />
      </div>
    </template>
    <template v-if="o.kind === 'door'">
      <div class="field">
        <span class="field-label">Hinge</span>
        <select class="input" :value="o.hinge" @change="setHinge(($event.target as HTMLSelectElement).value as 'start' | 'end')">
          <option value="start">Start</option>
          <option value="end">End</option>
        </select>
      </div>
      <div class="field">
        <span class="field-label">Swing</span>
        <button class="input" type="button" @click="flipSide">Flip side</button>
      </div>
    </template>
  </div>
</template>
