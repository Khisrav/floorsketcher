<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '../NumberField.vue'
import { formatLength } from '../../model/units'
import { useDocumentStore } from '../../stores/document'
import { BLOCK_DEFAULTS, blockHeight, canDeduct, deductsFloor, isStructural } from '../../model/defaults'
import type { Block, BlockKind } from '../../model/types'
import { CATALOG, CATEGORIES, KIND_CATEGORY, blockName } from '../../model/catalog'
import { blockCategory } from '../../model/sheets'
import { DEFAULT_STAIR_LIMITS, stairsCalc } from '../../model/blocks'

const STAIR_SHAPES = [
  { id: 'straight', label: 'Straight' },
  { id: 'lLanding', label: '90° with landing' },
  { id: 'lWinder', label: '90° with winders' },
  { id: 'uLanding', label: '180° with landing' },
  { id: 'uWinder', label: '180° with winders' },
  { id: 'spiral', label: 'Spiral' },
  { id: 'ladder', label: 'Attic ladder' },
  { id: 'lift', label: 'Lift (symbol)' },
  { id: 'hatch', label: 'Floor hatch (symbol)' },
]

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const block = computed(() => doc.blocks[props.id])
const structural = computed(() => !!block.value && isStructural(block.value))
const category = computed(() => (block.value ? blockCategory(block.value) : 'furniture'))
/** Building elements, risers and boxes have a height of their own. */
const hasHeight = computed(() => structural.value || category.value === 'structure' || category.value === 'utilities')
// furniture, fixtures and building elements are not interchangeable: offer kinds of the same family
const kinds = computed(() => (Object.keys(BLOCK_DEFAULTS) as BlockKind[]).filter((k) => blockCategory({ kind: k }) === category.value))
const param = (k: string) => block.value?.params?.[k]
function setParam(label: string, k: string, v: number | string | boolean | undefined) {
  const params = { ...block.value?.params }
  if (v === undefined || v === '') delete params[k]
  else params[k] = v
  patch(label, { params: Object.keys(params).length ? params : undefined })
}
const ceiling = computed(() => doc.settings.ceilingHeight)
/** Stairs: total rise from the level above when there is one, else ceiling plus a 200 mm slab. */
const defaultRise = computed(() => {
  const lv = doc.activeLevel
  const above = doc.activeVariant?.levels.filter((l) => lv && l.order > lv.order).sort((a, b) => a.order - b.order)[0]
  return lv && above ? above.elevation - lv.elevation : ceiling.value + 200
})
const rise = computed(() => Number(param('rise')) || defaultRise.value)
const limits = computed(() => doc.settings.stairLimits ?? DEFAULT_STAIR_LIMITS)
const stairs = computed(() => (block.value?.kind === 'stairs' && !['lift', 'hatch'].includes(String(param('shape') ?? 'straight')) ? stairsCalc(block.value, rise.value, limits.value) : null))
function setLimit(k: 'riserMin' | 'riserMax' | 'goingMin', v: number) {
  doc.transact('Stair comfort limits', (tx) => tx.setMeta('settings', { ...doc.settings, stairLimits: { ...limits.value, [k]: v } }))
}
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
  if (it) patch('Change size', { name: it.name, width: it.width, depth: it.depth, ...(it.params ? { params: { ...block.value?.params, ...it.params } } : {}) })
}
</script>

<template>
  <div v-if="block">
    <div class="panel-title">{{ title }}</div>
    <div class="field">
      <span class="field-label">Kind</span>
      <!-- a new kind drops the catalogue name, which described the old one -->
      <select class="input" :value="block.kind" @change="patch('Change type', { kind: ($event.target as HTMLSelectElement).value as BlockKind, name: undefined })">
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
        @change="patch('Rename', { name: ($event.target as HTMLInputElement).value.trim() || undefined })"
      />
    </div>
    <div class="field">
      <span class="field-label">Width</span>
      <NumberField :model-value="block.width" :units="units" :min="10" @update:model-value="(v) => patch('Set width', { width: v })" />
    </div>
    <div class="field">
      <span class="field-label">Depth</span>
      <NumberField :model-value="block.depth" :units="units" :min="10" @update:model-value="(v) => patch('Set depth', { depth: v })" />
    </div>
    <div v-if="hasHeight && block.kind !== 'beam' && block.kind !== 'floorHole' && block.kind !== 'stairs'" class="field" :title="block.kind === 'box' ? '' : 'Defaults to the ceiling height'">
      <span class="field-label">Height</span>
      <NumberField :model-value="blockHeight(block, doc.settings.ceilingHeight)" :units="units" :min="10" @update:model-value="(v) => patch('Set height', { height: v })" />
    </div>
    <div v-if="block.kind === 'column'" class="field">
      <span class="field-label">Shape</span>
      <select class="input" :value="param('shape') ?? 'rect'" @change="setParam('Column shape', 'shape', ($event.target as HTMLSelectElement).value === 'round' ? 'round' : undefined)">
        <option value="rect">Rectangular</option>
        <option value="round">Round</option>
      </select>
    </div>
    <div v-if="block.kind === 'beam'" class="field" title="Distance from the ceiling down to the underside of the beam">
      <span class="field-label">Drop</span>
      <NumberField :model-value="Number(param('drop') ?? 300)" :units="units" :min="10" @update:model-value="(v) => setParam('Beam drop', 'drop', v)" />
    </div>
    <div v-if="block.kind === 'waterRiser'" class="field">
      <span class="field-label">Water</span>
      <select class="input" :value="param('use') ?? 'cold'" @change="setParam('Riser use', 'use', ($event.target as HTMLSelectElement).value)">
        <option value="cold">Cold</option>
        <option value="hot">Hot</option>
      </select>
    </div>
    <template v-if="block.kind === 'stairs'">
      <div class="field">
        <span class="field-label">Shape</span>
        <select class="input" :value="param('shape') ?? 'straight'" @change="setParam('Stairs shape', 'shape', ($event.target as HTMLSelectElement).value)">
          <option v-for="sh in STAIR_SHAPES" :key="sh.id" :value="sh.id">{{ sh.label }}</option>
        </select>
      </div>
      <template v-if="stairs">
        <div class="field">
          <span class="field-label">Steps</span>
          <NumberField :model-value="stairs.risers" kind="number" :min="2" @update:model-value="(v) => setParam('Stairs steps', 'treads', Math.round(v))" />
        </div>
        <div class="field" title="Height climbed. Defaults to the distance to the level above, or the ceiling plus a 200 mm floor slab">
          <span class="field-label">Total rise</span>
          <NumberField :model-value="rise" :units="units" :min="100" @update:model-value="(v) => setParam('Stairs rise', 'rise', v)" />
        </div>
        <div class="field">
          <span class="field-label">Riser</span>
          <span class="tabular-nums" data-testid="stair-riser">{{ formatLength(stairs.riser, units, true) }}</span>
        </div>
        <div class="field">
          <span class="field-label">Tread</span>
          <span class="tabular-nums" data-testid="stair-going">{{ formatLength(stairs.going, units, true) }}</span>
        </div>
        <p v-for="w in stairs.warnings" :key="w" class="mx-3 mb-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" role="status">{{ w }}</p>
        <details class="mx-3 mb-1 text-[11px] text-slate-500">
          <summary class="cursor-pointer">Comfort limits</summary>
          <div class="field !px-0">
            <span class="field-label">Riser min</span>
            <NumberField :model-value="limits.riserMin" :units="units" :min="50" @update:model-value="(v) => setLimit('riserMin', v)" />
          </div>
          <div class="field !px-0">
            <span class="field-label">Riser max</span>
            <NumberField :model-value="limits.riserMax" :units="units" :min="50" @update:model-value="(v) => setLimit('riserMax', v)" />
          </div>
          <div class="field !px-0">
            <span class="field-label">Tread min</span>
            <NumberField :model-value="limits.goingMin" :units="units" :min="50" @update:model-value="(v) => setLimit('goingMin', v)" />
          </div>
        </details>
      </template>
    </template>
    <label v-if="canDeduct(block)" class="field" title="Subtract this object's footprint from the floor area of the room it stands in">
      <span class="field-label">Subtract area</span>
      <input type="checkbox" class="accent-sky-600" :checked="deductsFloor(block, ceiling)" @change="patch('Area deduction', { deduct: ($event.target as HTMLInputElement).checked })" />
    </label>
    <label v-if="category === 'utilities'" class="field" title="Mark for demolition (drawn dashed in red)">
      <span class="field-label">Demolish</span>
      <input type="checkbox" class="accent-sky-600" :checked="!!block.demolish" @change="patch(($event.target as HTMLInputElement).checked ? 'Mark for demolition' : 'Keep', { demolish: ($event.target as HTMLInputElement).checked || undefined })" />
    </label>
    <div class="field">
      <span class="field-label">Rotation</span>
      <NumberField :model-value="uiRotation" kind="number" suffix="°" @update:model-value="(v) => patch('Rotate', { rotation: -v })" />
    </div>
    <div v-if="category === 'furniture' || category === 'plumbing' || block.kind === 'stairs'" class="field">
      <span class="field-label">Mirrored</span>
      <input type="checkbox" :checked="block.mirrored" @change="patch('Mirror furniture', { mirrored: ($event.target as HTMLInputElement).checked })" />
    </div>
    <div class="field">
      <span class="w-4 text-slate-400">X</span>
      <NumberField :model-value="block.x" :units="units" @update:model-value="(v) => patch('Move', { x: v })" />
      <span class="w-4 text-slate-400">Y</span>
      <NumberField :model-value="-block.y" :units="units" @update:model-value="(v) => patch('Move', { y: -v })" />
    </div>
  </div>
</template>
