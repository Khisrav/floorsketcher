<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '../NumberField.vue'
import { useDocumentStore } from '../../stores/document'
import { dimensionGeometry } from '../../model/dimensions'
import { formatLength } from '../../model/units'
import type { DimensionKind, Dimension } from '../../model/types'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const dim = computed(() => doc.dimensions[props.id])
// one value per span (a shown chain total is an extra label after them)
const values = computed(() => (dim.value ? dimensionGeometry(dim.value).labels.slice(0, dim.value.points.length - 1).map((l) => l.value) : []))
const attached = computed(() => dim.value?.anchors?.filter(Boolean).length ?? 0)
function patch(label: string, p: Partial<Dimension>) {
  doc.transact(label, (tx) => tx.patch('dimensions', props.id, p))
}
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
    <div v-if="values.length > 1" class="field" title="Write the overall length of the chain too">
      <span class="field-label">Show total</span>
      <input type="checkbox" class="accent-sky-600" :checked="!!dim.showTotal" @change="patch('Chain total', { showTotal: ($event.target as HTMLInputElement).checked || undefined })" />
    </div>
    <div class="field">
      <span class="field-label">Colour</span>
      <input type="color" class="h-6 w-10 cursor-pointer rounded border border-slate-200 dark:border-slate-700" :value="dim.color ?? '#2563eb'" @change="patch('Dimension colour', { color: ($event.target as HTMLInputElement).value })" />
      <button v-if="dim.color" class="btn px-1.5 text-[12px]" @click="patch('Dimension colour', { color: undefined })">Reset</button>
    </div>
    <label class="field" title="Show this dimension on every sheet, not only the one it was drawn on">
      <span class="field-label">All sheets</span>
      <input type="checkbox" class="accent-sky-600" :checked="(dim.sheet ?? 'all') === 'all'" @change="patch('Dimension sheets', { sheet: ($event.target as HTMLInputElement).checked ? 'all' : doc.sheet })" />
    </label>
    <p v-if="attached" class="px-3 pb-1 text-[11px] text-slate-500">Attached to {{ attached }} wall {{ attached === 1 ? 'corner' : 'corners' }}: it follows them when they move.</p>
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
