<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '../NumberField.vue'
import { useDocumentStore } from '../../stores/document'
import { add, angle, deg, dist, fromAngle, rad } from '../../geometry/vec'
import { formatLength } from '../../model/units'
import type { WallMaterial, WallStatus, WallType } from '../../model/types'
import { WALL_MATERIALS, WALL_STATUSES, WALL_TYPES, wallHeight } from '../../model/defaults'
import { makeArc, maxSagitta } from '../../geometry/arc'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const wall = computed(() => doc.walls[props.id])
const a = computed(() => (wall.value ? doc.nodes[wall.value.a] : undefined))
const b = computed(() => (wall.value ? doc.nodes[wall.value.b] : undefined))
const length = computed(() => (a.value && b.value ? dist(a.value, b.value) : 0))
// math-style angle (counter-clockwise, y up)
const ang = computed(() => {
  if (!a.value || !b.value) return 0
  let d = -deg(angle({ x: b.value.x - a.value.x, y: b.value.y - a.value.y }))
  if (d < 0) d += 360
  return Math.round(d * 1000) / 1000
})

/** Move node b (connected walls follow because they share the node). */
function moveB(p: { x: number; y: number }, label: string) {
  if (!wall.value || !b.value) return
  doc.transact(label, (tx) => tx.patch('nodes', wall.value!.b, { x: p.x, y: p.y }))
}
function setLength(L: number) {
  if (!a.value || L <= 0) return
  moveB(add(a.value, fromAngle(-rad(ang.value), L)), 'Set wall length')
}
function setAngle(d: number) {
  if (!a.value) return
  moveB(add(a.value, fromAngle(-rad(d), length.value)), 'Set wall angle')
}
function setNode(which: 'a' | 'b', axis: 'x' | 'y', v: number) {
  if (!wall.value) return
  const id = wall.value[which]
  // display y is upward
  doc.transact('Move wall end', (tx) => tx.patch('nodes', id, { [axis]: axis === 'y' ? -v : v }))
}
function setThickness(t: number) {
  doc.transact('Set wall thickness', (tx) => tx.patch('walls', props.id, { thickness: t }))
}
function setType(t: WallType) {
  doc.transact('Set wall type', (tx) => tx.patch('walls', props.id, { type: t }))
}
function setMaterial(m: WallMaterial | undefined) {
  doc.transact('Set wall material', (tx) => tx.patch('walls', props.id, { material: m }))
}
function setLoadBearing(on: boolean) {
  doc.transact(on ? 'Mark wall load-bearing' : 'Mark wall not load-bearing', (tx) => tx.patch('walls', props.id, { loadBearing: on || undefined }))
}
const arc = computed(() => (wall.value && a.value && b.value ? makeArc(a.value, b.value, wall.value.sagitta) : null))
/** Curve height (mm, 0 = straight) of the wall's arc, keeping the side it bows to. */
function setSagitta(v: number) {
  if (!a.value || !b.value || !wall.value) return
  const side = (wall.value.sagitta ?? 0) < 0 ? -1 : 1
  const s = Math.min(Math.abs(v), maxSagitta(a.value, b.value))
  doc.transact('Bend wall', (tx) => tx.patch('walls', props.id, { sagitta: s < 1 ? undefined : side * s }))
}
/** Radius of the (shorter) arc through both ends: R >= half the chord. */
function setRadius(r: number) {
  const c = length.value
  if (r < c / 2) r = c / 2
  setSagitta(r - Math.sqrt(Math.max(0, r * r - (c * c) / 4)))
}
function flipCurve() {
  if (!wall.value?.sagitta) return
  doc.transact('Flip wall curve', (tx) => tx.patch('walls', props.id, { sagitta: -wall.value!.sagitta! }))
}
function setStatus(st: WallStatus) {
  doc.transact('Set wall status', (tx) => tx.patch('walls', props.id, { status: st === 'existing' ? undefined : st }))
}
function setHeight(h: number | undefined) {
  doc.transact('Set wall height', (tx) => tx.patch('walls', props.id, { height: h }))
}
</script>

<template>
  <div v-if="wall && a && b">
    <div class="panel-title">Wall</div>
    <div class="field">
      <span class="field-label">Type</span>
      <select class="input" :value="wall.type" @change="setType(($event.target as HTMLSelectElement).value as WallType)">
        <option v-for="t in WALL_TYPES" :key="t.id" :value="t.id">{{ t.label }}</option>
      </select>
    </div>
    <div class="field">
      <span class="field-label">Material</span>
      <select class="input" :value="wall.material ?? ''" @change="setMaterial((($event.target as HTMLSelectElement).value || undefined) as WallMaterial | undefined)">
        <option value="">Not set</option>
        <option v-for="m in WALL_MATERIALS" :key="m.id" :value="m.id">{{ m.label }}</option>
      </select>
    </div>
    <label class="field" title="Load-bearing (несущая) wall">
      <span class="field-label">Load-bearing</span>
      <input type="checkbox" class="accent-sky-600" :checked="!!wall.loadBearing" @change="setLoadBearing(($event.target as HTMLInputElement).checked)" />
    </label>
    <p v-if="wall.loadBearing && wall.status === 'demolish'" class="mx-3 mb-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" role="status">
      Demolishing a load-bearing wall usually needs approval.
    </p>
    <div class="field" title="Walls to demolish are drawn dashed and do not bound rooms">
      <span class="field-label">Status</span>
      <select class="input" :value="wall.status ?? 'existing'" @change="setStatus(($event.target as HTMLSelectElement).value as WallStatus)">
        <option v-for="st in WALL_STATUSES" :key="st.id" :value="st.id">{{ st.label }}</option>
      </select>
    </div>
    <div class="field" :title="arc ? 'Straight distance between the ends' : ''">
      <span class="field-label">{{ arc ? 'Chord' : 'Length' }}</span>
      <NumberField :model-value="length" :units="units" :min="1" @update:model-value="setLength" />
    </div>
    <div class="field" title="How far the middle of the wall bows out from the straight line (0 = straight). Or hold Alt and drag the middle handle.">
      <span class="field-label">Curve</span>
      <NumberField :model-value="Math.abs(wall.sagitta ?? 0)" :units="units" :min="0" :max="length / 2" @update:model-value="setSagitta" />
      <button v-if="arc" class="btn px-1.5 text-[12px]" title="Bow to the other side" @click="flipCurve">Flip</button>
    </div>
    <template v-if="arc">
      <div class="field">
        <span class="field-label">Radius</span>
        <NumberField :model-value="arc.radius" :units="units" :min="length / 2" @update:model-value="setRadius" />
      </div>
      <div class="field">
        <span class="field-label">Arc length</span>
        <span class="tabular-nums">{{ formatLength(arc.length, units, true) }}</span>
      </div>
    </template>
    <div class="field">
      <span class="field-label">Thickness</span>
      <NumberField :model-value="wall.thickness" :units="units" :min="10" @update:model-value="setThickness" />
    </div>
    <div class="field" :title="wall.type === 'parapet' ? 'Parapets default to 1000 mm' : 'Defaults to the ceiling height'">
      <span class="field-label">Height</span>
      <NumberField :model-value="wallHeight(wall, doc.settings.ceilingHeight)" :units="units" :min="100" @update:model-value="setHeight" />
      <button v-if="wall.height !== undefined" class="btn px-1.5 text-[12px]" title="Use the ceiling height" @click="setHeight(undefined)">Reset</button>
    </div>
    <div class="field">
      <span class="field-label">Angle</span>
      <NumberField :model-value="ang" kind="number" suffix="°" @update:model-value="setAngle" />
    </div>
    <div class="panel-title">Start</div>
    <div class="field">
      <span class="w-4 text-slate-400">X</span>
      <NumberField :model-value="a.x" :units="units" @update:model-value="(v) => setNode('a', 'x', v)" />
      <span class="w-4 text-slate-400">Y</span>
      <NumberField :model-value="-a.y" :units="units" @update:model-value="(v) => setNode('a', 'y', v)" />
    </div>
    <div class="panel-title">End</div>
    <div class="field">
      <span class="w-4 text-slate-400">X</span>
      <NumberField :model-value="b.x" :units="units" @update:model-value="(v) => setNode('b', 'x', v)" />
      <span class="w-4 text-slate-400">Y</span>
      <NumberField :model-value="-b.y" :units="units" @update:model-value="(v) => setNode('b', 'y', v)" />
    </div>
  </div>
</template>
