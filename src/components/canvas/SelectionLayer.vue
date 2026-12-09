<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { selKey, useSelectionStore } from '../../stores/selection'
import type { SelRef } from '../../model/types'
import { refShapes } from '../../model/edit'

const doc = useDocumentStore()
const sel = useSelectionStore()

const r1 = (n: number) => Math.round(n * 10) / 10

/** Outline path (world coords) for any selectable entity (nodes are drawn by HandlesLayer). */
function outline(r: SelRef): string | null {
  if (r.kind === 'nodes') return null
  let d = ''
  for (const s of refShapes(doc, r)) {
    if (s.pts.length < 2) continue
    d += 'M' + s.pts.map((p) => `${r1(p.x)} ${r1(p.y)}`).join('L') + (s.closed ? 'Z' : '')
  }
  return d || null
}

const selected = computed(() => {
  const out: { key: string; d: string }[] = []
  for (const r of sel.items) {
    const d = outline(r)
    if (d) out.push({ key: selKey(r), d })
  }
  return out
})
const hovered = computed(() => {
  const h = sel.hover
  if (!h || sel.has(h)) return null
  return outline(h)
})
</script>

<template>
  <g class="pointer-events-none">
    <path
      v-if="hovered"
      :d="hovered"
      fill="none"
      stroke="var(--hover)"
      stroke-width="1.5"
      vector-effect="non-scaling-stroke"
    />
    <path
      v-for="s in selected"
      :key="s.key"
      :d="s.d"
      fill="var(--select-fill)"
      stroke="var(--select)"
      stroke-width="1.5"
      vector-effect="non-scaling-stroke"
    />
  </g>
</template>
