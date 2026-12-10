<script setup lang="ts">
import { computed } from 'vue'
import { useViewStore } from '../stores/view'
import { useDocumentStore } from '../stores/document'
import { useToolStore } from '../stores/tool'
import { formatLength } from '../model/units'
import type { Units } from '../model/types'

const view = useViewStore()
const doc = useDocumentStore()
const tools = useToolStore()

const units = computed(() => doc.settings.units)
const coords = computed(() => {
  const c = view.cursor
  if (!c) return '—'
  // display y upward (CAD convention)
  return `X ${formatLength(c.x, units.value)}   Y ${formatLength(-c.y, units.value)}`
})
const SNAP_LABEL: Record<string, string> = {
  none: '—',
  grid: 'Grid',
  endpoint: 'Endpoint',
  midpoint: 'Midpoint',
  intersection: 'Intersection',
  perpendicular: 'Perpendicular',
  onwall: 'On wall',
  angle: 'Angle',
  extension: 'Extension',
  tracking: 'Tracking',
}
const zoomInput = computed({
  get: () => view.zoomPercent,
  set: (v: number) => v > 0 && view.setZoomPercent(v),
})
function setUnits(u: Units) {
  doc.transact('Change units', (tx) => tx.setMeta('settings', { ...doc.settings, units: u }))
}
</script>

<template>
  <footer
    class="flex h-7 items-center gap-4 border-t border-slate-200 bg-white px-3 text-[12px] text-slate-500 tabular-nums dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
  >
    <span class="w-52 font-mono">{{ coords }}</span>
    <span>
      Snap:
      <button
        class="font-medium"
        :class="view.snapEnabled ? 'text-orange-600 dark:text-orange-400' : 'text-slate-400 line-through'"
        title="Toggle snapping (F3)"
        @click="view.snapEnabled = !view.snapEnabled"
      >
        {{ view.snapEnabled ? SNAP_LABEL[view.activeSnap] : 'off' }}
      </button>
    </span>
 <button
      v-if="view.snapEnabled"
      class="font-medium"
      :class="view.snapOptions.tracking ? 'text-orange-600 dark:text-orange-400' : 'text-slate-400 line-through'"
      title="Toggle tracking guides (align with wall endpoints)"
      @click="view.snapOptions.tracking = !view.snapOptions.tracking"
    >
      Track
    </button>
    <span v-if="view.shiftHeld" class="font-medium text-sky-600 dark:text-sky-400">Angle lock</span>
    <span v-if="tools.input" class="rounded bg-sky-600 px-1.5 font-mono text-white">{{ tools.input }}</span>
    <div class="flex-1" />
    <button title="Toggle grid (Ctrl+')" :class="view.showGrid ? 'text-slate-700 dark:text-slate-200' : 'line-through'" @click="view.showGrid = !view.showGrid">
      Grid {{ view.showGrid ? formatLength(view.grid.minor, units) + ' ' + units : '' }}
    </button>
    <label class="flex items-center gap-1">
      Zoom
      <input
        v-model.lazy.number="zoomInput"
        class="h-5 w-14 rounded border border-transparent bg-transparent px-1 text-right hover:border-slate-200 focus:border-sky-500 focus:outline-none dark:hover:border-slate-700"
      />%
    </label>
    <select
      :value="units"
      class="h-5 rounded bg-transparent text-[12px] hover:bg-slate-100 focus:outline-none dark:hover:bg-slate-800"
      title="Units"
      @change="setUnits(($event.target as HTMLSelectElement).value as Units)"
    >
      <option value="mm">mm</option>
      <option value="cm">cm</option>
      <option value="m">m</option>
    </select>
  </footer>
</template>
