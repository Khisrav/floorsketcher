<script setup lang="ts">
// Перегородки view switch (spec 7.4): the plan before the works, after them, or the changes overlaid
// (existing walls behind, demolition in red, new work on top). Plus the sheet legend (spec 7.1).
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { useToolEngine } from '../../tools/engine'
import { MATERIAL_STYLE, PARTITION_MATERIALS, WALL_MATERIALS } from '../../model/defaults'
import type { PartitionsView } from '../../model/sheets'
import type { WallMaterial } from '../../model/types'

const doc = useDocumentStore()
const engine = useToolEngine()
const VIEWS: { id: PartitionsView; label: string; title: string }[] = [
  { id: 'before', label: 'Before', title: 'The apartment before the works (read only)' },
  { id: 'after', label: 'After', title: 'The apartment after the works' },
  { id: 'changes', label: 'Changes', title: 'Existing walls behind, demolition in red, new work on top' },
]
/** Materials of the new walls in the plan, for the legend. */
const legend = computed(() => {
  void doc.revision
  const used = new Set<WallMaterial | 'none'>()
  let demolish = false
  let zones = false
  for (const id in doc.walls) {
    const w = doc.walls[id]
    if (w.type === 'zone') zones = true
    else if (w.status === 'new') used.add(w.material ?? 'none')
    else if (w.status === 'demolish') demolish = true
  }
  const label = (m: WallMaterial) => PARTITION_MATERIALS.find((p) => p.id === m)?.label ?? WALL_MATERIALS.find((p) => p.id === m)?.label ?? m
  const rows: { key: string; label: string; color: string; kind: 'fill' | 'dash' }[] = [...used].map((m) => ({
    key: m,
    label: m === 'none' ? 'New wall' : label(m),
    color: m === 'none' ? 'var(--wall-new)' : MATERIAL_STYLE[m].color,
    kind: 'fill',
  }))
  if (demolish && doc.planView !== 'after') rows.push({ key: 'demolish', label: 'To demolish', color: 'var(--wall-demolish)', kind: 'dash' })
  if (zones) rows.push({ key: 'zone', label: 'Zone line', color: 'var(--zone)', kind: 'dash' })
  return rows
})
</script>

<template>
  <template v-if="doc.sheet === 'partitions'">
    <div
      class="absolute top-2 right-2 z-10 flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white/95 p-0.5 text-[12px] shadow-md backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
      role="group"
      aria-label="Partitions view"
      data-testid="plan-view"
      @pointerdown.stop
    >
      <button
        v-for="v in VIEWS"
        :key="v.id"
        class="h-7 rounded-md px-2.5"
        :class="doc.planView === v.id ? 'bg-sky-100 font-medium text-sky-800 dark:bg-sky-500/20 dark:text-sky-200' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'"
        :aria-pressed="doc.planView === v.id"
        :title="v.title"
        @click="engine.setPlanView(v.id)"
      >
        {{ v.label }}
      </button>
    </div>
    <div
      v-if="legend.length"
      class="absolute top-12 right-2 z-10 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[11px] shadow-md backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
      aria-label="Legend"
      data-testid="sheet-legend"
      @pointerdown.stop
    >
      <div v-for="r in legend" :key="r.key" class="flex items-center gap-2 py-0.5 text-slate-600 dark:text-slate-300">
        <svg width="22" height="10" aria-hidden="true">
          <rect v-if="r.kind === 'fill'" x="1" y="1" width="20" height="8" :fill="r.color" opacity="0.85" />
          <line v-else x1="1" y1="5" x2="21" y2="5" :stroke="r.color" stroke-width="2" stroke-dasharray="5 3" />
        </svg>
        {{ r.label }}
      </div>
    </div>
  </template>
</template>
