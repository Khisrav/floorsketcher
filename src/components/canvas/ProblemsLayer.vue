<script setup lang="ts">
// Open wall ends that nearly meet (spec RM-2): a red marker at each end, the gap in millimetres and a
// "Close gap" button. Shown on the sheets where walls are drawn (base plan, partitions).
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { useViewStore } from '../../stores/view'
import { closeGap } from '../../model/edit'
import { formatLength } from '../../model/units'

const doc = useDocumentStore()
const view = useViewStore()
const gaps = computed(() =>
  doc.sheet === 'base' || doc.sheet === 'partitions'
    ? doc.problems
        .filter((p) => p.kind === 'gap' && p.gap)
        .map((p) => {
          const from = doc.nodes[p.gap!.nodeId]!
          return { id: p.id, gap: p.gap!, a: view.toScreen(from), b: view.toScreen(p.gap!.to), mid: view.toScreen(p.at) }
        })
    : [],
)
</script>

<template>
  <g v-if="gaps.length" class="problems">
    <g v-for="g in gaps" :key="g.id">
      <line :x1="g.a.x" :y1="g.a.y" :x2="g.b.x" :y2="g.b.y" stroke="var(--danger, #dc2626)" stroke-width="1.5" stroke-dasharray="4 3" pointer-events="none" />
      <circle :cx="g.a.x" :cy="g.a.y" r="5" fill="none" stroke="var(--danger, #dc2626)" stroke-width="2" pointer-events="none" />
      <circle :cx="g.b.x" :cy="g.b.y" r="5" fill="none" stroke="var(--danger, #dc2626)" stroke-width="2" pointer-events="none" />
      <g
        :transform="`translate(${g.mid.x} ${g.mid.y - 22})`"
        class="cursor-pointer"
        role="button"
        :aria-label="`Close the ${Math.round(g.gap.size)} mm gap`"
        data-testid="close-gap"
        @pointerdown.stop
        @click.stop="closeGap(doc, g.gap)"
      >
        <rect x="-62" y="-11" width="124" height="22" rx="11" fill="#dc2626" />
        <text text-anchor="middle" y="4" font-size="11" fill="#fff" font-weight="600">
          {{ formatLength(g.gap.size, doc.settings.units) }} {{ doc.settings.units }} · Close gap
        </text>
      </g>
    </g>
  </g>
</template>
