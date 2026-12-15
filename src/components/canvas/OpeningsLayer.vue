<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { openingSymbol } from '../../model/openings'
import { DIM_OPACITY, openingCategory, stateOf } from '../../model/sheets'

const doc = useDocumentStore()
const r = (n: number) => Math.round(n * 100) / 100

const paths = computed(() => {
  void doc.graphRevision
  const g = doc.graph
  // the wall cut of every visible opening; its symbol full or dimmed as the sheet says
  const cut: string[] = []
  const sym = { on: { lines: [] as string[], arcs: [] as string[] }, dim: { lines: [] as string[], arcs: [] as string[] } }
  for (const id in doc.openings) {
    const o = doc.openings[id]
    const st = stateOf(doc.sheet, openingCategory(doc, o))
    if (st === 'hide') continue
    const s = openingSymbol(g, o)
    if (!s) continue
    const t = sym[st === 'dim' ? 'dim' : 'on']
    cut.push('M' + s.cut.map((p) => `${r(p.x)} ${r(p.y)}`).join('L') + 'Z')
    for (const l of s.lines) t.lines.push(`M${r(l.a.x)} ${r(l.a.y)}L${r(l.b.x)} ${r(l.b.y)}`)
    for (const a of s.arcs)
      t.arcs.push(`M${r(a.from.x)} ${r(a.from.y)}A${r(a.radius)} ${r(a.radius)} 0 0 ${a.end > a.start ? 1 : 0} ${r(a.to.x)} ${r(a.to.y)}`)
  }
  return {
    cut: cut.join(''),
    sets: (['dim', 'on'] as const).map((k) => ({ key: k, lines: sym[k].lines.join(''), arcs: sym[k].arcs.join(''), opacity: k === 'dim' ? DIM_OPACITY : undefined })),
  }
})
</script>

<template>
  <g class="openings">
    <!-- the cut's stroke also erases the (hatched) walls' outline running across the opening -->
    <path :d="paths.cut" fill="var(--canvas-bg)" stroke="var(--canvas-bg)" stroke-width="3" vector-effect="non-scaling-stroke" />
    <g v-for="s in paths.sets" :key="s.key" :opacity="s.opacity">
      <path :d="s.lines" fill="none" stroke="var(--opening)" stroke-width="1" vector-effect="non-scaling-stroke" />
      <path :d="s.arcs" fill="none" stroke="var(--opening)" stroke-width="0.75" vector-effect="non-scaling-stroke" />
    </g>
  </g>
</template>
