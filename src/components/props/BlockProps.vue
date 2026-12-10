<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '../NumberField.vue'
import { useDocumentStore } from '../../stores/document'
import { BLOCK_DEFAULTS, blockHeight, isStructural } from '../../model/defaults'
import type { Block, BlockKind } from '../../model/types'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const block = computed(() => doc.blocks[props.id])
const structural = computed(() => !!block.value && isStructural(block.value))
// furniture and building elements are not interchangeable: offer kinds of the same family
const kinds = computed(() => (Object.keys(BLOCK_DEFAULTS) as BlockKind[]).filter((k) => isStructural({ kind: k }) === structural.value))
const title = computed(() => (structural.value ? BLOCK_DEFAULTS[block.value!.kind].label : 'Furniture'))
// UI angle is counter-clockwise (math style), the model rotates clockwise on screen.
const uiRotation = computed(() => {
  const r = block.value ? (((-block.value.rotation % 360) + 360) % 360) : 0
  return Math.round(r * 1000) / 1000
})

function patch(label: string, p: Partial<Block>) {
  doc.transact(label, (tx) => tx.patch('blocks', props.id, p))
}
</script>

<template>
  <div v-if="block">
    <div class="panel-title">{{ title }}</div>
    <div class="field">
      <span class="field-label">Kind</span>
      <select class="input" :value="block.kind" @change="patch('Change furniture type', { kind: ($event.target as HTMLSelectElement).value as BlockKind })">
        <option v-for="k in kinds" :key="k" :value="k">{{ BLOCK_DEFAULTS[k].label }}</option>
      </select>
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
