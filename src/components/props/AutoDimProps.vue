<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { dimensionGeometry } from '../../model/dimensions'
import { formatLength } from '../../model/units'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const dim = computed(() => doc.autoAnnotations.dims.find((d) => d.id === props.id))
const values = computed(() => (dim.value ? dimensionGeometry(dim.value).labels.map((l) => l.value) : []))
const total = computed(() => values.value.reduce((a, b) => a + b, 0))
const KIND: [string, string][] = [
  ['auto-ext:', 'Outer wall face'],
  ['auto-room:', 'Room wall face'],
  ['auto-reveal:', 'Window reveal'],
  ['auto-', 'Overall size'],
]
const kind = computed(() => KIND.find(([p]) => props.id.startsWith(p))?.[1] ?? 'Automatic')
</script>

<template>
  <div v-if="dim">
    <div class="panel-title">Automatic dimension</div>
    <div class="field">
      <span class="field-label">Measures</span>
      <span>{{ kind }}</span>
    </div>
    <div v-for="(v, i) in values" :key="i" class="field">
      <span class="field-label">{{ values.length > 1 ? `Span ${i + 1}` : 'Length' }}</span>
      <span class="tabular-nums">{{ formatLength(v, units, true) }}</span>
    </div>
    <div v-if="values.length > 1" class="field">
      <span class="field-label">Total</span>
      <span class="tabular-nums">{{ formatLength(total, units, true) }}</span>
    </div>
    <p class="px-3 pt-2 text-[12px] leading-relaxed text-slate-400">
      Follows the walls automatically. Hide it with Delete; bring hidden ones back from
      <span class="font-medium">Dims</span> in the status bar.
    </p>
  </div>
</template>
