<script setup lang="ts">
// Options bar for the opening tools: size and type of the next door / window / niche, set before
// clicking (typing a width while hovering a wall still works and updates the width here); for the
// furniture tool, the chosen catalogue item and its size.
import { computed } from 'vue'
import NumberField from './NumberField.vue'
import { demolitionCount, restoreAll } from '../model/demolish'
import { formatLength } from '../model/units'
import { useToolStore } from '../stores/tool'
import { useDocumentStore } from '../stores/document'
import { DOOR_STYLES, DOOR_WIDTH, DOUBLE_DOOR_WIDTH, MATERIAL_STYLE, PARTITION_MATERIALS, WINDOW_STYLES, WALL_MATERIALS, WALL_THICKNESS, WALL_THICKNESS_PRESETS, WALL_TYPES } from '../model/defaults'
import type { DoorStyle, OpeningKind, WallMaterial, WallType, WindowStyle } from '../model/types'

const tools = useToolStore()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const kind = computed<OpeningKind | null>(() =>
  tools.active === 'door' || tools.active === 'window' || tools.active === 'niche' ? tools.active : null,
)
const p = computed(() => (kind.value ? tools.openingPresets[kind.value] : null))

/** Tools that draw walls: wall, rooms (and the parapet, which has fixed settings). */
const wallTool = computed(() => tools.active === 'wall' || tools.active === 'room-rect' || tools.active === 'room-poly')
const pp = tools.partitionPresets
const marked = computed(() => {
  void doc.revision
  return demolitionCount(doc)
})
/** A partition material comes with its usual thickness (spec 7.1). */
function setPartitionMaterial(m: WallMaterial) {
  pp.material = m
  pp.thickness = PARTITION_MATERIALS.find((x) => x.id === m)!.thickness
}
const roomTool = computed(() => tools.active === 'room-rect' || tools.active === 'room-poly')
const placeTool = computed(() => ['block', 'column', 'beam', 'stairs', 'floor-hole', 'box'].includes(tools.active))
const s = computed(() => doc.settings)
const thickness = computed(() => s.value.defaultWallThickness || WALL_THICKNESS[s.value.defaultWallType])
/** Wall tool options are remembered in the project settings (last values are kept, spec UI-2). */
function setWall(p: Partial<Pick<typeof doc.settings, 'defaultWallThickness' | 'defaultWallType' | 'defaultWallMaterial' | 'defaultLoadBearing'>>) {
  doc.transact('Wall tool options', (tx) => tx.setMeta('settings', { ...doc.settings, ...p }))
}
function setType(t: WallType) {
  setWall({ defaultWallType: t, defaultWallThickness: WALL_THICKNESS[t] })
}

/** A window type comes with its usual size (spec 6.2). */
function setWindowStyle(id: WindowStyle) {
  const ws = WINDOW_STYLES.find((w) => w.id === id)!
  Object.assign(tools.openingPresets.window, { windowStyle: id, width: ws.width, height: ws.height, sill: ws.sill })
}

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
    v-if="tools.active === 'demolish'"
    class="absolute top-2 left-2 z-10 flex items-center gap-2 rounded-lg border border-slate-200 bg-white/95 py-1 pr-1 pl-3 text-[12px] shadow-md backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
    role="toolbar"
    aria-label="demolish options"
    @pointerdown.stop
  >
    <span class="text-slate-500">{{ marked }} marked for demolition</span>
    <button class="btn h-7 px-2 text-[12px]" :disabled="!marked" data-testid="restore-all" @click="restoreAll(doc)">Restore all</button>
  </div>
  <div
    v-else-if="tools.active === 'partition'"
    class="absolute top-2 left-2 z-10 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 py-1 pr-2 text-[12px] shadow-md backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
    role="toolbar"
    aria-label="partition options"
    @pointerdown.stop
  >
    <label class="field !py-0">
      <span class="h-3 w-3 shrink-0 rounded-sm" :style="{ background: MATERIAL_STYLE[pp.material].color }" aria-hidden="true" />
      <select class="input !w-auto" :value="pp.material" data-testid="partition-material" @change="setPartitionMaterial(($event.target as HTMLSelectElement).value as WallMaterial)">
        <option v-for="m in PARTITION_MATERIALS" :key="m.id" :value="m.id">{{ m.label }} ({{ m.ru }})</option>
      </select>
    </label>
    <label class="field !px-1 !py-0">
      <span class="text-slate-500">Thickness</span>
      <NumberField class="!w-20" :model-value="pp.thickness" :units="units" :min="5" @update:model-value="(v) => (pp.thickness = v)" />
    </label>
    <label class="field !px-1 !py-0" title="Lower than the ceiling for half-height walls and bar counters; 0 = up to the ceiling">
      <span class="text-slate-500">Height</span>
      <NumberField class="!w-20" :model-value="pp.height" :units="units" :min="0" @update:model-value="(v) => (pp.height = v)" />
    </label>
  </div>
  <div
    v-else-if="wallTool"
    class="absolute top-2 left-2 z-10 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 py-1 pr-2 text-[12px] shadow-md backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
    role="toolbar"
    aria-label="wall options"
    @pointerdown.stop
  >
    <label class="field !py-0" title="Wall thickness: pick a preset or type any value">
      <span class="text-slate-500">Thickness</span>
      <NumberField class="!w-20" :model-value="thickness" :units="units" :min="10" @update:model-value="(v) => setWall({ defaultWallThickness: v })" />
      <select
        class="input !w-6 !px-0.5"
        title="Thickness presets"
        aria-label="Thickness presets"
        :value="''"
        @change="setWall({ defaultWallThickness: Number(($event.target as HTMLSelectElement).value) }); ($event.target as HTMLSelectElement).value = ''"
      >
        <option value="" disabled hidden>▾</option>
        <option v-for="t in WALL_THICKNESS_PRESETS" :key="t" :value="t">{{ formatLength(t, units) }} {{ units }}</option>
      </select>
    </label>
    <label class="field !px-1 !py-0">
      <span class="text-slate-500">Type</span>
      <select class="input !w-auto" :value="s.defaultWallType" @change="setType(($event.target as HTMLSelectElement).value as WallType)">
        <option v-for="t in WALL_TYPES.filter((x) => x.id !== 'parapet')" :key="t.id" :value="t.id">{{ t.label }}</option>
      </select>
    </label>
    <label class="field !px-1 !py-0">
      <span class="text-slate-500">Material</span>
      <select class="input !w-auto" :value="s.defaultWallMaterial ?? ''" @change="setWall({ defaultWallMaterial: (($event.target as HTMLSelectElement).value || undefined) as WallMaterial | undefined })">
        <option value="">—</option>
        <option v-for="m in WALL_MATERIALS" :key="m.id" :value="m.id">{{ m.label }}</option>
      </select>
    </label>
    <label class="flex items-center gap-1 px-1 text-slate-600 dark:text-slate-300" title="Load-bearing (несущая) wall">
      <input type="checkbox" class="accent-sky-600" :checked="!!s.defaultLoadBearing" @change="setWall({ defaultLoadBearing: ($event.target as HTMLInputElement).checked || undefined })" />
      Load-bearing
    </label>
    <template v-if="roomTool">
      <span class="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
      <label class="field !px-1 !py-0" title="What the sizes you draw or type measure">
        <span class="text-slate-500">Size</span>
        <select v-model="tools.roomPresets.size" class="input !w-auto" data-testid="room-size-mode">
          <option value="inside">Inside faces</option>
          <option value="outside">Outside faces</option>
          <option value="axis">Wall centre lines</option>
        </select>
      </label>
      <label class="flex items-center gap-1 px-1 text-slate-600 dark:text-slate-300" title="Build walls, or only draw a room outline over existing walls">
        <input v-model="tools.roomPresets.walls" type="checkbox" class="accent-sky-600" />
        Build walls
      </label>
    </template>
  </div>
  <div
    v-else-if="placeTool"
    class="absolute top-2 left-2 z-10 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 py-1 pr-2 pl-1 text-[12px] shadow-md backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
    role="toolbar"
    aria-label="furniture options"
    @pointerdown.stop
  >
    <button class="rounded-md px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800" title="Choose from the library" @click="tools.libraryOpen = true">
      {{ tools.blockItem.name }} ▾
    </button>
    <label class="field !px-1 !py-0">
      <span class="text-slate-500">W</span>
      <NumberField class="!w-20" :model-value="tools.blockItem.width" :units="units" :min="10" @update:model-value="(v) => (tools.blockItem = { ...tools.blockItem, width: v })" />
    </label>
    <label class="field !px-1 !py-0">
      <span class="text-slate-500">D</span>
      <NumberField class="!w-20" :model-value="tools.blockItem.depth" :units="units" :min="10" @update:model-value="(v) => (tools.blockItem = { ...tools.blockItem, depth: v })" />
    </label>
  </div>
  <div
    v-else-if="kind && p"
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
    <label v-if="kind === 'window'" class="field !py-0">
      <span class="text-slate-500">Type</span>
      <select class="input !w-auto" :value="p.windowStyle" @change="setWindowStyle(($event.target as HTMLSelectElement).value as WindowStyle)">
        <option v-for="ws in WINDOW_STYLES" :key="ws.id" :value="ws.id">{{ ws.label }}</option>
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
