<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { blockSymbol, blockTransform } from '../../model/blocks'
import { isStructural } from '../../model/defaults'

const doc = useDocumentStore()
const items = computed(() =>
  Object.values(doc.blocks).filter((b) => !isStructural(b)).map((b) => {
    const [footprint, ...paths] = blockSymbol(b.kind, b.width, b.depth)
    return { id: b.id, transform: blockTransform(b), footprint: footprint!.d, paths }
  }),
)
</script>

<template>
  <g v-if="doc.layers.furniture.visible" pointer-events="none">
    <g v-for="b in items" :key="b.id" :transform="b.transform">
      <path :d="b.footprint" fill="var(--canvas-bg)" stroke="var(--furniture)" vector-effect="non-scaling-stroke" stroke-width="1.25" />
      <path
        v-for="(p, i) in b.paths"
        :key="i"
        :d="p.d"
        :fill="p.fill === 'stroke' ? 'var(--furniture)' : 'none'"
        stroke="var(--furniture)"
        stroke-width="1"
        stroke-linejoin="round"
        vector-effect="non-scaling-stroke"
      />
    </g>
  </g>
</template>
