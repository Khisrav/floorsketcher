<script setup lang="ts">
import { computed, type Component } from 'vue'
import { useSelectionStore } from '../stores/selection'
import { useDocumentStore } from '../stores/document'
import { useToolStore } from '../stores/tool'
import { deleteSelection } from '../model/edit'
import { WALL_STATUSES, WALL_THICKNESS } from '../model/defaults'
import type { SelectableKind, WallStatus, WallType } from '../model/types'
import { polygonArea } from '../geometry/polygon'
import { planTotals } from '../model/quantities'
import { formatArea } from '../model/units'
import NumberField from './NumberField.vue'
import LayersPanel from './LayersPanel.vue'
import WallProps from './props/WallProps.vue'
import RoomProps from './props/RoomProps.vue'
import OpeningProps from './props/OpeningProps.vue'
import DimensionProps from './props/DimensionProps.vue'
import TextProps from './props/TextProps.vue'
import BlockProps from './props/BlockProps.vue'
import AutoDimProps from './props/AutoDimProps.vue'
import NoteField from './NoteField.vue'
import UnderlayPanel from './UnderlayPanel.vue'
import ProjectNotes from './ProjectNotes.vue'
import { canHaveNote } from '../model/notes'

const sel = useSelectionStore()
const doc = useDocumentStore()
const tools = useToolStore()

/** Property editor per selectable kind. Room editors receive either a room id or an auto-room key. */
const EDITORS: Partial<Record<SelectableKind, Component>> = {
  walls: WallProps,
  rooms: RoomProps,
  autoRoom: RoomProps,
  openings: OpeningProps,
  dimensions: DimensionProps,
  autoDim: AutoDimProps,
  texts: TextProps,
  blocks: BlockProps,
}

const single = computed(() => (sel.items.length === 1 ? sel.items[0] : null))
const counts = computed(() => {
  const m = new Map<string, number>()
  for (const r of sel.items) m.set(r.kind, (m.get(r.kind) ?? 0) + 1)
  return [...m.entries()]
})
const KIND_LABEL: Record<string, string> = {
  walls: 'walls', rooms: 'rooms', autoRoom: 'rooms', openings: 'openings', dimensions: 'dimensions', autoDim: 'auto dimensions',
  texts: 'texts', blocks: 'furniture', nodes: 'points',
}

function setDefaultType(t: WallType) {
  doc.transact('Default wall type', (tx) =>
    tx.setMeta('settings', { ...doc.settings, defaultWallType: t, defaultWallThickness: WALL_THICKNESS[t] }),
  )
}
function setDefaultThickness(v: number) {
  doc.transact('Default wall thickness', (tx) => tx.setMeta('settings', { ...doc.settings, defaultWallThickness: v }))
}
function setDefaultStatus(st: WallStatus) {
  doc.transact('Default wall status', (tx) => tx.setMeta('settings', { ...doc.settings, defaultWallStatus: st }))
}
function toggleHatch() {
  doc.transact('Toggle wall hatching', (tx) => tx.setMeta('settings', { ...doc.settings, wallHatch: !doc.settings.wallHatch }))
}
// (not allRooms: that also places every label, which is wasted work here)
const totals = computed(() =>
  planTotals([
    ...doc.detectedRooms.map((r) => ({ area: r.area, type: doc.roomMeta[r.key]?.type ?? 'room' })),
    ...Object.values(doc.rooms).map((r) => ({ area: polygonArea(r.points), type: r.type ?? 'room' })),
  ]),
)
function setCeiling(v: number) {
  doc.transact('Ceiling height', (tx) => tx.setMeta('settings', { ...doc.settings, ceilingHeight: v }))
}
function toggleAutoDims() {
  doc.transact('Toggle auto dimensions', (tx) =>
    tx.setMeta('settings', { ...doc.settings, autoDimensions: !doc.settings.autoDimensions }),
  )
}
</script>

<template>
  <aside
    class="hidden w-64 flex-col overflow-y-auto border-l md:flex border-slate-200 bg-white pb-4 dark:border-slate-800 dark:bg-slate-900"
    aria-label="Properties"
  >
    <template v-if="single && EDITORS[single.kind]">
      <component :is="EDITORS[single.kind]" :id="single.id" :key="single.kind + single.id" />
      <NoteField v-if="canHaveNote(single)" :key="'note' + single.kind + single.id" :item="single" />
      <div class="px-3 pt-3">
        <button class="btn w-full justify-center text-red-600 dark:text-red-400" @click="deleteSelection(doc, sel.items)">
          {{ single.kind === 'autoDim' ? 'Hide' : 'Delete' }}
        </button>
      </div>
    </template>
    <template v-else-if="sel.items.length">
      <div class="panel-title">Selection</div>
      <div class="px-3 text-slate-600 dark:text-slate-300">
        {{ sel.items.length }} items
        <div class="mt-1 text-[12px] text-slate-400">
          <span v-for="[k, n] in counts" :key="k" class="mr-2">{{ n }} {{ KIND_LABEL[k] ?? k }}</span>
        </div>
      </div>
      <div class="px-3 pt-3">
        <button class="btn w-full justify-center text-red-600 dark:text-red-400" @click="deleteSelection(doc, sel.items)">
          Delete {{ sel.items.length }} items
        </button>
      </div>
    </template>
    <template v-else>
      <template v-if="tools.active === 'wall'">
        <div class="panel-title">New walls</div>
        <div class="field">
          <span class="field-label">Type</span>
          <select
            class="input"
            :value="doc.settings.defaultWallType"
            @change="setDefaultType(($event.target as HTMLSelectElement).value as WallType)"
          >
            <option value="exterior">Exterior</option>
            <option value="interior">Interior</option>
            <option value="partition">Partition</option>
          </select>
        </div>
        <div class="field" title="New: partitions you are adding. To demolish: walls that will be removed (dashed, not bounding rooms).">
          <span class="field-label">Status</span>
          <select
            class="input"
            :value="doc.settings.defaultWallStatus"
            @change="setDefaultStatus(($event.target as HTMLSelectElement).value as WallStatus)"
          >
            <option v-for="st in WALL_STATUSES" :key="st.id" :value="st.id">{{ st.label }}</option>
          </select>
        </div>
        <div class="field">
          <span class="field-label">Thickness</span>
          <NumberField
            :model-value="doc.settings.defaultWallThickness"
            :units="doc.settings.units"
            :min="10"
            @update:model-value="setDefaultThickness"
          />
        </div>
        <p class="px-3 pt-2 text-[12px] leading-relaxed text-slate-400">
          Click to place points. Type a length and press Enter for an exact segment, e.g.
          <span class="kbd">5400</span> or <span class="kbd">3.2m</span>; add an angle with
          <span class="kbd">4000&lt;90</span>.
        </p>
      </template>
      <div class="panel-title">Document</div>
      <div class="field">
        <span class="field-label">Walls</span><span class="tabular-nums">{{ Object.keys(doc.walls).length }}</span>
      </div>
      <div class="field">
        <span class="field-label">Rooms</span
        ><span class="tabular-nums">{{ doc.detectedRooms.length + Object.keys(doc.rooms).length }}</span>
      </div>
      <div class="field" title="Rooms only; balconies and loggias are listed separately">
        <span class="field-label">Area</span><span class="tabular-nums">{{ formatArea(totals.rooms) }}</span>
      </div>
      <div v-if="totals.outdoor" class="field" title="Total with balconies at 0.3 and loggias at 0.5 of their area">
        <span class="field-label">With balc.</span><span class="tabular-nums">{{ formatArea(totals.counted) }}</span>
      </div>
      <label class="field cursor-pointer">
        <span class="field-label">Hatched walls</span>
        <input type="checkbox" :checked="doc.settings.wallHatch" class="accent-sky-600" @change="toggleHatch" />
      </label>
      <label class="field cursor-pointer">
        <span class="field-label">Auto dims</span>
        <input type="checkbox" :checked="doc.settings.autoDimensions" class="accent-sky-600" @change="toggleAutoDims" />
      </label>
      <div class="field">
        <span class="field-label">Ceiling</span>
        <NumberField :model-value="doc.settings.ceilingHeight" :units="doc.settings.units" :min="1000" @update:model-value="setCeiling" />
      </div>
      <ProjectNotes />
      <UnderlayPanel />
    </template>
    <div class="mt-auto border-t border-slate-100 pt-1 dark:border-slate-800">
      <LayersPanel />
    </div>
  </aside>
</template>
