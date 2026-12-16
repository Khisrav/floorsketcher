<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { OPEN_FOOTPRINT, blockSymbol, blockTransform } from '../../model/blocks'
import { blockLayer, isStructural } from '../../model/defaults'
import { DIM_OPACITY, blockCategory, stateOf } from '../../model/sheets'

const doc = useDocumentStore()
/**
 * Items drawn with their symbol: furniture, fixtures, stairs, beams, risers and utilities (columns and
 * boxes are drawn with the walls). Hidden on sheets that hide them, dimmed where they are background.
 */
const items = computed(() =>
  Object.values(doc.blocks)
    .filter((b) => !isStructural(b) && doc.layers[blockLayer(b)].visible)
    .map((b) => ({ b, st: stateOf(doc.view, blockCategory(b)) }))
    .filter((x) => x.st !== 'hide')
    .map(({ b, st }) => {
      const [footprint, ...paths] = blockSymbol(b.kind, b.width, b.depth, b.params)
      return {
        id: b.id,
        transform: blockTransform(b),
        footprint: footprint!,
        open: OPEN_FOOTPRINT.has(b.kind),
        paths,
        opacity: st === 'dim' ? DIM_OPACITY : undefined,
        // marked red on Перегородки; still an ordinary item on the base plan
        demolish: !!b.demolish && doc.view === 'partitions',
      }
    }),
)
</script>

<template>
  <g pointer-events="none">
    <g v-for="b in items" :key="b.id" :transform="b.transform" :opacity="b.opacity">
      <path
        :d="b.footprint.d"
        :fill="b.open ? 'none' : 'var(--canvas-bg)'"
        :stroke="b.demolish ? 'var(--wall-demolish)' : 'var(--furniture)'"
        vector-effect="non-scaling-stroke"
        stroke-width="1.25"
        :stroke-dasharray="b.footprint.dash || b.demolish ? '6 4' : undefined"
      />
      <path
        v-for="(p, i) in b.paths"
        :key="i"
        :d="p.d"
        :fill="p.fill === 'stroke' ? (b.demolish ? 'var(--wall-demolish)' : 'var(--furniture)') : 'none'"
        :stroke="b.demolish ? 'var(--wall-demolish)' : 'var(--furniture)'"
        stroke-width="1"
        stroke-linejoin="round"
        vector-effect="non-scaling-stroke"
        :stroke-dasharray="p.dash || b.demolish ? '6 4' : undefined"
      />
    </g>
  </g>
</template>
