<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '../NumberField.vue'
import { useDocumentStore } from '../../stores/document'
import { add, angle, deg, dist, fromAngle, rad } from '../../geometry/vec'
import type { WallType } from '../../model/types'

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
</script>

<template>
  <div v-if="wall && a && b">
    <div class="panel-title">Wall</div>
    <div class="field">
      <span class="field-label">Type</span>
      <select class="input" :value="wall.type" @change="setType(($event.target as HTMLSelectElement).value as WallType)">
        <option value="exterior">Exterior</option>
        <option value="interior">Interior</option>
        <option value="partition">Partition</option>
      </select>
    </div>
    <div class="field">
      <span class="field-label">Length</span>
      <NumberField :model-value="length" :units="units" :min="1" @update:model-value="setLength" />
    </div>
    <div class="field">
      <span class="field-label">Thickness</span>
      <NumberField :model-value="wall.thickness" :units="units" :min="10" @update:model-value="setThickness" />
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
