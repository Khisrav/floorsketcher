<script setup lang="ts">
// Screen-space edit handles for the current selection: wall endpoints (drag to move / connect),
// wall midpoint (drag to offset the wall parallel), the bend knob beside it, and a rotate handle above the selection bounds.
// Hit testing of these handles lives in tools/select.ts (computeHandles), so this layer is display-only.
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { useSelectionStore } from '../../stores/selection'
import { useViewStore } from '../../stores/view'
import { useToolStore } from '../../stores/tool'
import { computeHandles, selectDragMode, HANDLE_PX } from '../../tools/select'

const doc = useDocumentStore()
const sel = useSelectionStore()
const view = useViewStore()
const tools = useToolStore()

const set = computed(() => {
  if (tools.active !== 'select' || sel.isEmpty) return null
  const mode = selectDragMode.value
  if (mode && mode !== 'box') return null
  void doc.revision
  return computeHandles(doc, sel.items, view)
})

const shapes = computed(() => {
  const s = set.value
  if (!s) return null
  const S = (p: { x: number; y: number }) => view.toScreen(p)
  const nodes: { key: string; x: number; y: number; on: boolean }[] = []
  const mids: { key: string; x: number; y: number }[] = []
  let rotate: { x: number; y: number; sx: number; sy: number } | null = null
  let bend: { x: number; y: number; sx: number; sy: number } | null = null
  for (const h of s.handles) {
    const p = S(h.at)
    if (h.kind === 'node') nodes.push({ key: h.nodeId, x: p.x, y: p.y, on: sel.has({ kind: 'nodes', id: h.nodeId }) })
    else if (h.kind === 'wallMid') mids.push({ key: h.wallId, x: p.x, y: p.y })
    else if (h.kind === 'wallBend') {
      const st = S(h.stem)
      bend = { x: p.x, y: p.y, sx: st.x, sy: st.y }
    } else {
      const st = S(h.stem)
      rotate = { x: p.x, y: p.y, sx: st.x, sy: st.y }
    }
  }
  let frame: { x: number; y: number; w: number; h: number } | null = null
  if (s.bounds && (sel.items.length > 1 || rotate)) {
    const a = S({ x: s.bounds.minX, y: s.bounds.minY })
    const b = S({ x: s.bounds.maxX, y: s.bounds.maxY })
    frame = { x: a.x - 4, y: a.y - 4, w: b.x - a.x + 8, h: b.y - a.y + 8 }
  }
  return { nodes, mids, rotate, bend, frame }
})

const H = HANDLE_PX
</script>

<template>
  <g v-if="shapes" class="pointer-events-none">
    <rect
      v-if="shapes.frame"
      :x="shapes.frame.x"
      :y="shapes.frame.y"
      :width="shapes.frame.w"
      :height="shapes.frame.h"
      fill="none"
      stroke="var(--select)"
      stroke-width="1"
      stroke-dasharray="4 3"
      opacity="0.7"
    />
    <g v-if="shapes.rotate">
      <line
        :x1="shapes.rotate.sx"
        :y1="shapes.rotate.sy - 4"
        :x2="shapes.rotate.x"
        :y2="shapes.rotate.y + 6"
        stroke="var(--select)"
        stroke-width="1"
      />
      <circle :cx="shapes.rotate.x" :cy="shapes.rotate.y" r="6" fill="var(--canvas-bg)" stroke="var(--select)" stroke-width="1.5" />
      <path
        :transform="`translate(${shapes.rotate.x},${shapes.rotate.y})`"
        d="M-2.6 -1.5A3 3 0 1 1 -1.5 2.6"
        fill="none"
        stroke="var(--select)"
        stroke-width="1.2"
      />
    </g>
    <g v-if="shapes.bend">
      <line :x1="shapes.bend.sx" :y1="shapes.bend.sy" :x2="shapes.bend.x" :y2="shapes.bend.y" stroke="var(--select)" stroke-width="1" stroke-dasharray="2 2" />
      <!-- bend knob: a small arc inside a circle -->
      <circle :cx="shapes.bend.x" :cy="shapes.bend.y" r="6" fill="var(--canvas-bg)" stroke="var(--select)" stroke-width="1.5" />
      <path :transform="`translate(${shapes.bend.x},${shapes.bend.y})`" d="M-3 1Q0 -3 3 1" fill="none" stroke="var(--select)" stroke-width="1.2" />
    </g>
    <rect
      v-for="m in shapes.mids"
      :key="'m' + m.key"
      :x="m.x - H / 2"
      :y="m.y - H / 2"
      :width="H"
      :height="H"
      :transform="`rotate(45 ${m.x} ${m.y})`"
      fill="var(--select)"
      stroke="var(--canvas-bg)"
      stroke-width="1.5"
    />
    <rect
      v-for="n in shapes.nodes"
      :key="'n' + n.key"
      :x="n.x - H / 2"
      :y="n.y - H / 2"
      :width="H"
      :height="H"
      :fill="n.on ? 'var(--select)' : 'var(--canvas-bg)'"
      stroke="var(--select)"
      stroke-width="1.5"
    />
  </g>
</template>
