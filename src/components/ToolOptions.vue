<script setup lang="ts">
// Options bar for the opening tools: size and type of the next door / window / niche, set before
// clicking (typing a width while hovering a wall still works and updates the width here).
import { computed } from 'vue'
import NumberField from './NumberField.vue'
import { useToolStore } from '../stores/tool'
import { useDocumentStore } from '../stores/document'
import { DOOR_STYLES, DOOR_WIDTH, DOUBLE_DOOR_WIDTH } from '../model/defaults'
import type { DoorStyle, OpeningKind } from '../model/types'

const tools = useToolStore()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const kind = computed<OpeningKind | null>(() =>
  tools.active === 'door' || tools.active === 'window' || tools.active === 'niche' ? tools.active : null,
)
const p = computed(() => (kind.value ? tools.openingPresets[kind.value] : null))

function setStyle(s: DoorStyle) {
  const pr = tools.openingPresets.door
  // swap between the usual single and double widths unless the user picked their own
  if ((s === 'double' || s === 'bifold') && pr.width === DOOR_WIDTH) pr.width = DOUBLE_DOOR_WIDTH
  else if (s !== 'double' && s !== 'bifold' && pr.width === DOUBLE_DOOR_WIDTH) pr.width = DOOR_WIDTH
  pr.style = s
}
</script>

<template>
  <div
    v-if="kind && p"
    class="absolute top-2 left-2 z-10 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 py-1 pr-2 text-[12px] shadow-md backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
    role="toolbar"
    :aria-label="`${kind} options`"
    @pointerdown.stop
  >
    <label v-if="kind === 'door'" class="field !py-0">
      <span class="text-slate-500">Type</span>
      <select class="input !w-auto" :value="p.style" @change="setStyle(($event.target as HTMLSelectElement).value as DoorStyle)">
        <option v-for="d in DOOR_STYLES" :key="d.id" :value="d.id">{{ d.label }}</option>
      </select>
    </label>
    <label class="field !px-1 !py-0">
      <span class="text-slate-500">W</span>
      <NumberField class="!w-20" :model-value="p.width" :units="units" :min="100" @update:model-value="(v) => (p!.width = v)" />
    </label>
    <label class="field !px-1 !py-0">
      <span class="text-slate-500">H</span>
      <NumberField class="!w-20" :model-value="p.height" :units="units" :min="100" @update:model-value="(v) => (p!.height = v)" />
    </label>
    <label v-if="kind !== 'door'" class="field !px-1 !py-0">
      <span class="text-slate-500">{{ kind === 'window' ? 'Sill' : 'From floor' }}</span>
      <NumberField class="!w-20" :model-value="p.sill" :units="units" :min="0" @update:model-value="(v) => (p!.sill = v)" />
    </label>
    <label v-if="kind === 'niche'" class="field !px-1 !py-0" title="0 = half the wall thickness">
      <span class="text-slate-500">Depth</span>
      <NumberField class="!w-20" :model-value="p.depth" :units="units" :min="0" @update:model-value="(v) => (p!.depth = v)" />
    </label>
  </div>
</template>
