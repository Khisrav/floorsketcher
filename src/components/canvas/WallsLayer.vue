<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import type { WallType } from '../../model/types'
import { signedArea } from '../../geometry/polygon'

const doc = useDocumentStore()

const FILL: Record<WallType, string> = {
  exterior: 'var(--wall-fill)',
  interior: 'var(--wall-fill-interior)',
  partition: 'var(--wall-fill-partition)',
}

/** One path per wall type: fewer DOM nodes, and no seams between joined walls of a type. */
const paths = computed(() => {
  const byType: Record<WallType, string[]> = { exterior: [], interior: [], partition: [] }
  const outlines = doc.outlines
  for (const [id, o] of outlines) {
    const w = doc.walls[id]
    if (!w || o.polygon.length < 3) continue
    // normalise winding so overlapping subpaths never cancel under the nonzero rule
    const pts = signedArea(o.polygon) < 0 ? [...o.polygon].reverse() : o.polygon
    const d = 'M' + pts.map((p) => `${round(p.x)} ${round(p.y)}`).join('L') + 'Z'
    byType[w.type].push(d)
  }
  return (Object.keys(byType) as WallType[]).map((t) => ({ type: t, d: byType[t].join('') }))
})

function round(n: number) {
  return Math.round(n * 100) / 100
}
</script>

<template>
  <g class="walls">
    <path
      v-for="p in paths"
      :key="p.type"
      :d="p.d"
      :fill="FILL[p.type]"
      :stroke="FILL[p.type]"
      stroke-width="0.75"
      vector-effect="non-scaling-stroke"
      stroke-linejoin="round"
      fill-rule="nonzero"
    />
  </g>
</template>
