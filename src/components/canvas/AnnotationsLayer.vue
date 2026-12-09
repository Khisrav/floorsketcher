<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { dimensionGeometry, dimensionLabels, dimensionTicks } from '../../model/dimensions'
import { computeAutoDimensions } from '../../model/autodims'
import { formatLength } from '../../model/units'
import type { Dimension } from '../../model/types'

const doc = useDocumentStore()

function build(d: Dimension, units: 'mm' | 'cm' | 'm') {
  const g = dimensionGeometry(d)
  return {
    id: d.id,
    segs: g.segments,
    ticks: dimensionTicks(g),
    labels: dimensionLabels(g, (v) => formatLength(v, units)),
  }
}

const dims = computed(() => {
  const units = doc.settings.units
  const list = Object.values(doc.dimensions).filter((d) => d.points.length >= 2).map((d) => build(d, units))
  if (doc.settings.autoDimensions) {
    for (const d of computeAutoDimensions(doc.graph, doc.outlines)) list.push(build(d, units))
  }
  return list
})
const texts = computed(() =>
  Object.values(doc.texts).map((t) => ({
    id: t.id,
    tf: `translate(${t.x} ${t.y}) rotate(${t.rotation})`,
    size: t.size,
    lines: t.text.split('\n'),
  })),
)
</script>

<template>
  <g class="annotations">
    <g v-for="d in dims" :key="d.id" stroke="var(--dim)" fill="var(--dim)" stroke-width="1">
      <line
        v-for="(s, i) in d.segs"
        :key="'s' + i"
        :x1="s.a.x" :y1="s.a.y" :x2="s.b.x" :y2="s.b.y"
        vector-effect="non-scaling-stroke"
      />
      <line
        v-for="(t, i) in d.ticks"
        :key="'t' + i"
        :x1="t.a.x" :y1="t.a.y" :x2="t.b.x" :y2="t.b.y"
        stroke-width="1.75"
        vector-effect="non-scaling-stroke"
      />
      <text
        v-for="(l, i) in d.labels"
        :key="'l' + i"
        :transform="`translate(${l.at.x} ${l.at.y}) rotate(${l.angle})`"
        :font-size="l.size"
        text-anchor="middle"
        stroke="none"
        style="font-family: system-ui, sans-serif"
      >{{ l.text }}</text>
    </g>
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
