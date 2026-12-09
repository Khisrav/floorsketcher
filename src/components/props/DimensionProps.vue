<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '../NumberField.vue'
import { useDocumentStore } from '../../stores/document'
import { dimensionGeometry } from '../../model/dimensions'
import { formatLength } from '../../model/units'
import type { DimensionKind } from '../../model/types'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const dim = computed(() => doc.dimensions[props.id])
const values = computed(() => (dim.value ? dimensionGeometry(dim.value).labels.map((l) => l.value) : []))
const total = computed(() => values.value.reduce((a, b) => a + b, 0))

function setKind(k: DimensionKind) {
  doc.transact('Set dimension kind', (tx) => tx.patch('dimensions', props.id, { kind: k }))
}
function setOffset(v: number) {
  doc.transact('Set dimension offset', (tx) => tx.patch('dimensions', props.id, { offset: v }))
}
</script>

<template>
  <div v-if="dim">
    <div class="panel-title">Dimension</div>
    <div class="field">
      <span class="field-label">Kind</span>
      <select class="input" :value="dim.kind" @change="setKind(($event.target as HTMLSelectElement).value as DimensionKind)">
        <option value="aligned">Aligned</option>
        <option value="horizontal">Horizontal</option>
        <option value="vertical">Vertical</option>
      </select>
    </div>
    <div class="field">
      <span class="field-label">Offset</span>
      <NumberField :model-value="dim.offset" :units="units" @update:model-value="setOffset" />
    </div>
    <div class="panel-title">Measured</div>
    <div v-for="(v, i) in values" :key="i" class="field">
      <span class="field-label">{{ i + 1 }}</span>
      <span class="text-sm">{{ formatLength(v, units) }} {{ units }}</span>
    </div>
    <div v-if="values.length > 1" class="field">
      <span class="field-label">Total</span>
      <span class="text-sm">{{ formatLength(total, units) }} {{ units }}</span>
    </div>
  </div>
</template>
