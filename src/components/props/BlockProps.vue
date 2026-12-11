<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '../NumberField.vue'
import { formatLength } from '../../model/units'
import { useDocumentStore } from '../../stores/document'
import { BLOCK_DEFAULTS, blockHeight, isStructural } from '../../model/defaults'
import type { Block, BlockKind } from '../../model/types'
import { CATALOG, CATEGORIES, KIND_CATEGORY, blockName } from '../../model/catalog'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const block = computed(() => doc.blocks[props.id])
const structural = computed(() => !!block.value && isStructural(block.value))
// furniture and building elements are not interchangeable: offer kinds of the same family
const kinds = computed(() => (Object.keys(BLOCK_DEFAULTS) as BlockKind[]).filter((k) => isStructural({ kind: k }) === structural.value))
/** Kinds grouped by library category, for the Kind picker. */
const kindGroups = computed(() =>
  CATEGORIES.map((c) => ({ label: c.label, kinds: kinds.value.filter((k) => KIND_CATEGORY[k] === c.id) })).filter((g) => g.kinds.length),
)
/** Catalogue sizes of the same kind. */
const presets = computed(() => (block.value ? CATALOG.filter((i) => i.kind === block.value!.kind) : []))
const currentPreset = computed(() => {
  const b = block.value
  return presets.value.find((i) => i.name === b?.name && i.width === b.width && i.depth === b.depth)?.id ?? ''
})
const title = computed(() => (block.value ? blockName(block.value) : 'Furniture'))
// UI angle is counter-clockwise (math style), the model rotates clockwise on screen.
const uiRotation = computed(() => {
  const r = block.value ? (((-block.value.rotation % 360) + 360) % 360) : 0
  return Math.round(r * 1000) / 1000
})

function patch(label: string, p: Partial<Block>) {
  doc.transact(label, (tx) => tx.patch('blocks', props.id, p))
}
function applyPreset(id: string) {
  const it = CATALOG.find((i) => i.id === id)
  if (it) patch('Change furniture size', { name: it.name, width: it.width, depth: it.depth })
}
</script>

<template>
  <div v-if="block">
    <div class="panel-title">{{ title }}</div>
    <div class="field">
      <span class="field-label">Kind</span>
      <!-- a new kind drops the catalogue name, which described the old one -->
      <select class="input" :value="block.kind" @change="patch('Change furniture type', { kind: ($event.target as HTMLSelectElement).value as BlockKind, name: undefined })">
        <optgroup v-for="g in kindGroups" :key="g.label" :label="g.label">
          <option v-for="k in g.kinds" :key="k" :value="k">{{ BLOCK_DEFAULTS[k].label }}</option>
        </optgroup>
      </select>
    </div>
    <div v-if="presets.length > 1" class="field">
      <span class="field-label">Preset</span>
      <select class="input" :value="currentPreset" @change="applyPreset(($event.target as HTMLSelectElement).value)">
        <option value="" disabled>Custom</option>
        <option v-for="it in presets" :key="it.id" :value="it.id">{{ it.name }} ({{ formatLength(it.width, units) }} × {{ formatLength(it.depth, units) }})</option>
      </select>
    </div>
    <div class="field">
      <span class="field-label">Name</span>
      <input
        class="input"
        :value="block.name ?? ''"
        :placeholder="BLOCK_DEFAULTS[block.kind].label"
        @change="patch('Rename furniture', { name: ($event.target as HTMLInputElement).value.trim() || undefined })"
      />
    </div>
    <div class="field">
      <span class="field-label">Width</span>
      <NumberField :model-value="block.width" :units="units" :min="10" @update:model-value="(v) => patch('Set furniture width', { width: v })" />
    </div>
    <div class="field">
      <span class="field-label">Depth</span>
      <NumberField :model-value="block.depth" :units="units" :min="10" @update:model-value="(v) => patch('Set furniture depth', { depth: v })" />
    </div>
    <div v-if="structural" class="field" :title="block.kind === 'column' ? 'Defaults to the ceiling height' : ''">
      <span class="field-label">Height</span>
      <NumberField :model-value="blockHeight(block, doc.settings.ceilingHeight)" :units="units" :min="10" @update:model-value="(v) => patch('Set height', { height: v })" />
    </div>
    <div class="field">
      <span class="field-label">Rotation</span>
      <NumberField :model-value="uiRotation" kind="number" suffix="°" @update:model-value="(v) => patch('Rotate furniture', { rotation: -v })" />
    </div>
    <div v-if="!structural" class="field">
      <span class="field-label">Mirrored</span>
      <input type="checkbox" :checked="block.mirrored" @change="patch('Mirror furniture', { mirrored: ($event.target as HTMLInputElement).checked })" />
    </div>
    <div class="field">
      <span class="w-4 text-slate-400">X</span>
      <NumberField :model-value="block.x" :units="units" @update:model-value="(v) => patch('Move furniture', { x: v })" />
      <span class="w-4 text-slate-400">Y</span>
      <NumberField :model-value="-block.y" :units="units" @update:model-value="(v) => patch('Move furniture', { y: -v })" />
    </div>
  </div>
</template>
