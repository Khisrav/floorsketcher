<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useViewStore } from '../stores/view'
import { useDocumentStore } from '../stores/document'
import { useToolStore } from '../stores/tool'
import { formatLength } from '../model/units'
import { keyLabel } from '../commands'
import type { AutoDimLayers, Units } from '../model/types'
import { AUTO_DIM_LAYERS } from '../model/defaults'
import { useProjectPersistence } from '../persistence/project'

const view = useViewStore()
const doc = useDocumentStore()
const tools = useToolStore()
const persist = useProjectPersistence()
const SAVE_LABEL = { idle: '', saving: 'Saving…', saved: 'Saved', error: 'Not saved' } as const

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
// ---- automatic dimensions menu ----
const dimsOpen = ref(false)
function onDocDown(e: PointerEvent) {
  if (!(e.target as HTMLElement).closest('[data-dims-menu]')) dimsOpen.value = false
}
onMounted(() => document.addEventListener('pointerdown', onDocDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocDown))
function toggleAuto() {
  doc.transact('Toggle auto dimensions', (tx) => tx.setMeta('settings', { ...doc.settings, autoDimensions: !doc.settings.autoDimensions }))
}
function toggleLayer(id: keyof AutoDimLayers) {
  const s = doc.settings
  doc.transact('Toggle auto dimensions', (tx) =>
    tx.setMeta('settings', { ...s, autoDimensions: true, autoDimLayers: { ...s.autoDimLayers, [id]: !s.autoDimLayers[id] } }),
  )
}
function showHidden() {
  doc.transact('Show hidden dimensions', (tx) => tx.setMeta('settings', { ...doc.settings, hiddenAutoDims: [] }))
}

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
        :title="`Toggle snapping (${keyLabel('view.snap')})`"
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
    <div class="relative" data-dims-menu>
      <button
        title="Automatic dimensions"
        :class="doc.settings.autoDimensions ? 'text-slate-700 dark:text-slate-200' : 'line-through'"
        @click="dimsOpen = !dimsOpen"
      >
        Dims
      </button>
      <div
        v-if="dimsOpen"
        class="absolute right-0 bottom-6 z-30 w-56 rounded-lg border border-slate-200 bg-white p-1.5 text-[12px] text-slate-700 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
      >
        <label class="flex cursor-pointer items-center gap-2 rounded px-2 py-1 font-medium hover:bg-slate-100 dark:hover:bg-slate-800">
          <input type="checkbox" class="accent-sky-600" :checked="doc.settings.autoDimensions" @change="toggleAuto" />
          Automatic dimensions
        </label>
        <div class="my-1 border-t border-slate-100 dark:border-slate-800" />
        <label
          v-for="l in AUTO_DIM_LAYERS"
          :key="l.id"
          class="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800"
          :class="!doc.settings.autoDimensions && 'opacity-50'"
        >
          <input type="checkbox" class="accent-sky-600" :checked="doc.settings.autoDimLayers[l.id]" @change="toggleLayer(l.id)" />
          {{ l.label }}
        </label>
        <template v-if="doc.settings.hiddenAutoDims.length">
          <div class="my-1 border-t border-slate-100 dark:border-slate-800" />
          <button class="w-full rounded px-2 py-1 text-left hover:bg-slate-100 dark:hover:bg-slate-800" @click="showHidden">
            Show {{ doc.settings.hiddenAutoDims.length }} hidden
          </button>
        </template>
        <div class="mt-1 px-2 pb-0.5 text-[11px] leading-snug text-slate-400">
          Select an automatic dimension and press Delete to hide it. Hold Ctrl and drag to measure.
        </div>
      </div>
    </div>
    <button :title="`Toggle grid (${keyLabel('view.grid')})`" :class="view.showGrid ? 'text-slate-700 dark:text-slate-200' : 'line-through'" @click="view.showGrid = !view.showGrid">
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
    <span
      v-if="persist.state.value !== 'idle'"
      data-testid="save-state"
      :class="persist.state.value === 'error' ? 'font-medium text-red-600 dark:text-red-400' : 'text-slate-400'"
      :title="persist.state.value === 'error' ? `Autosave failed: ${persist.error.value}. Save a project file (${keyLabel('file.save')}) to keep your work.` : 'Saved in this browser'"
    >
      {{ SAVE_LABEL[persist.state.value] }}
    </span>
  </footer>
</template>
