<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { blockSymbol, blockTransform } from '../../model/blocks'
import { isStructural } from '../../model/defaults'

const doc = useDocumentStore()
const items = computed(() =>
  Object.values(doc.blocks).filter((b) => !isStructural(b)).map((b) => ({
    id: b.id,
    transform: blockTransform(b),
    hx: b.width / 2,
    hy: b.depth / 2,
    w: b.width,
    d: b.depth,
    paths: blockSymbol(b.kind, b.width, b.depth).slice(1),
  })),
)
</script>

<template>
  <g v-if="doc.layers.furniture.visible" pointer-events="none">
    <g v-for="b in items" :key="b.id" :transform="b.transform">
      <rect :x="-b.hx" :y="-b.hy" :width="b.w" :height="b.d" fill="var(--canvas-bg)" stroke="var(--furniture)" vector-effect="non-scaling-stroke" stroke-width="1.25" />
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
