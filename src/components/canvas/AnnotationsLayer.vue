<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { useSelectionStore } from '../../stores/selection'
import { useViewStore } from '../../stores/view'
import { dimensionGeometry, dimensionLabels, dimensionTicks, type DimensionLabelPlacement } from '../../model/dimensions'
import { autoDimsReadable, furnitureClearanceDims, tagBaseline, visibleAutoAnnotations } from '../../model/autodims'
import { formatLength } from '../../model/units'
import type { Dimension, Units } from '../../model/types'

const doc = useDocumentStore()
const sel = useSelectionStore()
const view = useViewStore()

const r1 = (n: number) => Math.round(n * 10) / 10

/**
 * All dimensions of a group as two path strings (lines, ticks) plus labels: a few DOM nodes instead of
 * ~10 per dimension, which keeps large plans with hundreds of automatic dimensions fast to zoom and edit.
 */
function buildGroup(list: Dimension[], units: Units) {
  let segs = ''
  let ticks = ''
  const labels: (DimensionLabelPlacement & { key: string })[] = []
  for (const d of list) {
    if (d.points.length < 2) continue
    const g = dimensionGeometry(d)
    for (const s of g.segments) segs += `M${r1(s.a.x)} ${r1(s.a.y)}L${r1(s.b.x)} ${r1(s.b.y)}`
    for (const t of dimensionTicks(g)) ticks += `M${r1(t.a.x)} ${r1(t.a.y)}L${r1(t.b.x)} ${r1(t.b.y)}`
    dimensionLabels(g, (v) => formatLength(v, units)).forEach((l, i) => labels.push({ ...l, key: d.id + ':' + i }))
  }
  return { segs, ticks, labels }
}

const autoReadable = computed(() => autoDimsReadable(view.zoom))
const auto = computed(() =>
  autoReadable.value ? visibleAutoAnnotations(doc.autoAnnotations, (l) => doc.layers[l].visible) : { dims: [], tags: [] },
)
/** Manual dimensions shown on the open sheet, one group per colour (spec MS-6). */
const manualDims = computed(() => {
  const by = new Map<string, Dimension[]>()
  for (const d of Object.values(doc.dimensions)) {
    const s = d.sheet ?? 'all'
    if (s !== 'all' && s !== doc.sheet) continue
    const c = d.color ?? ''
    by.set(c, [...(by.get(c) ?? []), d])
  }
  return [...by].map(([color, list]) => ({ key: 'manual' + color, color: color || 'var(--dim)', ...buildGroup(list, doc.settings.units) }))
})
const autoDims = computed(() => buildGroup(auto.value.dims, doc.settings.units))
/** Distance-to-wall dimensions of the selected furniture (at most a few items, to stay readable). */
const clearance = computed(() => {
  const ids = sel.items.filter((r) => r.kind === 'blocks').map((r) => r.id)
  if (!ids.length || ids.length > 3 || !doc.layers.furniture.visible) return buildGroup([], doc.settings.units)
  const list: Dimension[] = []
  for (const id of ids) {
    const b = doc.blocks[id]
    if (b) list.push(...furnitureClearanceDims(b, doc.outlines))
  }
  return buildGroup(list, doc.settings.units)
})
const groups = computed(() => [
  ...manualDims.value,
  { key: 'auto', color: 'var(--dim)', ...autoDims.value },
  { key: 'clearance', color: 'var(--select)', ...clearance.value },
])
const tags = computed(() =>
  auto.value.tags.map((t) => {
    const at = tagBaseline(t)
    return { id: t.id, tf: `translate(${r1(at.x)} ${r1(at.y)}) rotate(${t.angle})`, size: t.size, text: t.text }
  }),
)
const texts = computed(() =>
  Object.values(doc.texts).filter((t) => (t.sheet ?? 'all') === 'all' || t.sheet === doc.sheet).map((t) => ({
    id: t.id,
    tf: `translate(${t.x} ${t.y}) rotate(${t.rotation})`,
    size: t.size,
    lines: t.text.split('\n'),
  })),
)
</script>

<template>
  <g class="annotations">
    <g v-for="g in groups" :key="g.key" :stroke="g.color" :fill="g.color">
      <path v-if="g.segs" :d="g.segs" fill="none" stroke-width="1" vector-effect="non-scaling-stroke" />
      <path v-if="g.ticks" :d="g.ticks" fill="none" stroke-width="1.75" vector-effect="non-scaling-stroke" />
      <!-- halo in the canvas colour keeps labels readable over walls and other lines -->
      <text
        v-for="l in g.labels"
        :key="l.key"
        :transform="`translate(${r1(l.at.x)} ${r1(l.at.y)}) rotate(${l.angle})`"
        :font-size="l.size"
        text-anchor="middle"
        stroke="var(--canvas-bg)"
        :stroke-width="l.size * 0.3"
        stroke-linejoin="round"
        paint-order="stroke"
        style="font-family: system-ui, sans-serif"
      >{{ l.text }}</text>
    </g>
    <text
      v-for="t in tags"
      :key="t.id"
      :transform="t.tf"
      :font-size="t.size"
      text-anchor="middle"
      fill="var(--dim)"
      stroke="var(--canvas-bg)"
      :stroke-width="t.size * 0.35"
      stroke-linejoin="round"
      paint-order="stroke"
      class="pointer-events-none"
      style="font-family: system-ui, sans-serif"
    >{{ t.text }}</text>
    <text
      v-for="t in texts"
      :key="t.id"
      :transform="t.tf"
      :font-size="t.size"
      fill="var(--annot)"
      style="font-family: system-ui, sans-serif; white-space: pre"
    >
      <tspan v-for="(ln, i) in t.lines" :key="i" x="0" :dy="i === 0 ? 0 : t.size * 1.2">{{ ln }}</tspan>
    </text>
  </g>
</template>
