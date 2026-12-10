<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { openingSymbol } from '../../model/openings'

const doc = useDocumentStore()
const r = (n: number) => Math.round(n * 100) / 100

const paths = computed(() => {
  void doc.graphRevision
  const g = doc.graph
  const cut: string[] = []
  const lines: string[] = []
  const arcs: string[] = []
  for (const id in doc.openings) {
    const s = openingSymbol(g, doc.openings[id])
    if (!s) continue
    cut.push('M' + s.cut.map((p) => `${r(p.x)} ${r(p.y)}`).join('L') + 'Z')
    for (const l of s.lines) lines.push(`M${r(l.a.x)} ${r(l.a.y)}L${r(l.b.x)} ${r(l.b.y)}`)
    for (const a of s.arcs)
      arcs.push(`M${r(a.from.x)} ${r(a.from.y)}A${r(a.radius)} ${r(a.radius)} 0 0 ${a.end > a.start ? 1 : 0} ${r(a.to.x)} ${r(a.to.y)}`)
  }
  return { cut: cut.join(''), lines: lines.join(''), arcs: arcs.join('') }
})
</script>

<template>
  <g class="openings">
    <!-- the cut's stroke also erases the (hatched) walls' outline running across the opening -->
    <path :d="paths.cut" fill="var(--canvas-bg)" stroke="var(--canvas-bg)" stroke-width="3" vector-effect="non-scaling-stroke" />
    <path :d="paths.lines" fill="none" stroke="var(--opening)" stroke-width="1" vector-effect="non-scaling-stroke" />
    <path :d="paths.arcs" fill="none" stroke="var(--opening)" stroke-width="0.75" vector-effect="non-scaling-stroke" />
  </g>
</template>
