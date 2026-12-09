<script setup lang="ts">
import { computed } from 'vue'
import { useViewStore } from '../../stores/view'
import { useToolStore } from '../../stores/tool'
import type { Vec2 } from '../../model/types'

const view = useViewStore()
const tools = useToolStore()

// Everything here is drawn in screen space so markers and labels keep a constant pixel size.
const S = (p: Vec2) => view.toScreen(p)

const lines = computed(() =>
  (tools.overlay.lines ?? []).map((l, i) => ({ i, a: S(l.a), b: S(l.b), kind: l.kind ?? 'preview' })),
)
const polys = computed(() =>
  (tools.overlay.polys ?? []).map((p, i) => ({
    i,
    d: 'M' + p.points.map((q) => { const s = S(q); return `${s.x} ${s.y}` }).join('L') + (p.closed === false ? '' : 'Z'),
    kind: p.kind ?? 'preview',
  })),
)
const arcs = computed(() =>
  (tools.overlay.arcs ?? []).map((a, i) => {
    const c = S(a.center)
    const r = a.radius * view.zoom
    const p1 = { x: c.x + Math.cos(a.start) * r, y: c.y + Math.sin(a.start) * r }
    const p2 = { x: c.x + Math.cos(a.end) * r, y: c.y + Math.sin(a.end) * r }
    const sweep = a.end - a.start
    const large = Math.abs(sweep) > Math.PI ? 1 : 0
    const dir = sweep > 0 ? 1 : 0
    return { i, d: `M${p1.x} ${p1.y}A${r} ${r} 0 ${large} ${dir} ${p2.x} ${p2.y}` }
  }),
)
const labels = computed(() =>
  (tools.overlay.labels ?? []).map((l, i) => {
    const s = S(l.at)
    return { i, x: s.x + (l.dx ?? 0), y: s.y + (l.dy ?? 0), text: l.text, kind: l.kind ?? 'default' }
  }),
)
const points = computed(() => (tools.overlay.points ?? []).map(S))
const box = computed(() => {
  const b = tools.overlay.box
  if (!b) return null
  const a = S(b.a)
  const c = S(b.b)
  return { x: Math.min(a.x, c.x), y: Math.min(a.y, c.y), w: Math.abs(a.x - c.x), h: Math.abs(a.y - c.y), crossing: b.crossing }
})
const snap = computed(() => {
  const s = tools.snap
  if (!s || s.kind === 'none') return null
  return { ...S(s.point), kind: s.kind, guide: s.guide ? { a: S(s.guide.a), b: S(s.guide.b) } : null }
})

const LINE_STYLE: Record<string, { stroke: string; dash?: string; width: number }> = {
  guide: { stroke: 'var(--guide)', dash: '4 4', width: 1 },
  preview: { stroke: 'var(--accent)', dash: '6 4', width: 1 },
  measure: { stroke: 'var(--accent-strong)', width: 1.5 },
  accent: { stroke: 'var(--accent)', width: 1.5 },
}

// Rough text width for label pills (12px font).
const textW = (t: string) => t.length * 7 + 14
</script>

<template>
  <g class="pointer-events-none">
    <path
      v-for="p in polys"
      :key="'p' + p.i"
      :d="p.d"
      :fill="p.kind === 'wall' || p.kind === 'preview' ? 'var(--preview-fill)' : p.kind === 'selection' ? 'var(--select-fill)' : 'none'"
      :stroke="p.kind === 'ghost' ? 'var(--ink-soft)' : 'var(--accent)'"
      :stroke-dasharray="p.kind === 'ghost' ? '4 3' : undefined"
      stroke-width="1.25"
    />
    <line
      v-for="l in lines"
      :key="'l' + l.i"
      :x1="l.a.x"
      :y1="l.a.y"
      :x2="l.b.x"
      :y2="l.b.y"
      :stroke="LINE_STYLE[l.kind].stroke"
      :stroke-dasharray="LINE_STYLE[l.kind].dash"
      :stroke-width="LINE_STYLE[l.kind].width"
    />
    <path v-for="a in arcs" :key="'a' + a.i" :d="a.d" fill="none" stroke="var(--accent)" stroke-width="1" stroke-dasharray="3 3" />
    <rect
      v-if="box"
      :x="box.x"
      :y="box.y"
      :width="box.w"
      :height="box.h"
      :fill="box.crossing ? 'rgba(34,197,94,0.08)' : 'var(--select-fill)'"
      :stroke="box.crossing ? '#22c55e' : 'var(--select)'"
      :stroke-dasharray="box.crossing ? '5 4' : undefined"
      stroke-width="1"
    />
    <rect
      v-for="(p, i) in points"
      :key="'pt' + i"
      :x="p.x - 3.5"
      :y="p.y - 3.5"
      width="7"
      height="7"
      fill="var(--canvas-bg)"
      stroke="var(--accent)"
      stroke-width="1.5"
    />

    <!-- snap indicator -->
    <g v-if="snap">
      <line
        v-if="snap.guide"
        :x1="snap.guide.a.x"
        :y1="snap.guide.a.y"
        :x2="snap.guide.b.x"
        :y2="snap.guide.b.y"
        stroke="var(--guide)"
        stroke-dasharray="4 4"
      />
      <g :transform="`translate(${snap.x},${snap.y})`" stroke="var(--snap)" stroke-width="2" fill="none">
        <rect v-if="snap.kind === 'endpoint'" x="-6" y="-6" width="12" height="12" />
        <path v-else-if="snap.kind === 'midpoint'" d="M0 -7L7 5H-7Z" />
        <path v-else-if="snap.kind === 'intersection'" d="M-6 -6L6 6M6 -6L-6 6" />
        <path v-else-if="snap.kind === 'perpendicular'" d="M-6 6H6M-6 6V-6M-6 0H0V6" />
        <path v-else-if="snap.kind === 'onwall'" d="M0 -7L7 0 0 7 -7 0Z" />
        <path v-else-if="snap.kind === 'grid'" d="M-5 0H5M0 -5V5" stroke-width="1.5" />
        <circle v-else r="4" />
      </g>
    </g>

    <g v-for="l in labels" :key="'t' + l.i" :transform="`translate(${l.x},${l.y})`">
      <rect
        :x="-textW(l.text) / 2"
        y="-11"
        :width="textW(l.text)"
        height="22"
        rx="6"
        :fill="l.kind === 'input' ? 'var(--accent-strong)' : 'var(--label-bg)'"
        opacity="0.92"
      />
      <text
        text-anchor="middle"
        dominant-baseline="central"
        font-size="12"
        font-family="var(--font-mono)"
        :fill="l.kind === 'input' ? '#fff' : 'var(--label-fg)'"
      >
        {{ l.text }}
      </text>
    </g>
  </g>
</template>
