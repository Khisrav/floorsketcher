<script setup lang="ts">
// Right-click menu of the select tool: quick fields for the clicked item (size, height, hinge…) and
// the usual edit actions; on empty canvas, paste / select all / view / underlay actions.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import NumberField from '../NumberField.vue'
import { useDocumentStore } from '../../stores/document'
import { useSelectionStore } from '../../stores/selection'
import { useToolStore } from '../../stores/tool'
import { useViewStore } from '../../stores/view'
import { useToolEngine } from '../../tools/engine'
import { deleteSelection, duplicateSelection, mergeableEnds, mergeWall, mirrorSelection, rotateSelection, selectAllRefs, splitWallAt } from '../../model/edit'
import { copySelection, cutSelection, hasClipboard, paste } from '../../model/clipboard'
import { DOOR_STYLES, WALL_STATUSES, doorHasHinge, doorHasSide, doorStyle, openingHeight, openingSill } from '../../model/defaults'
import { clampOffset, overlapsOpening } from '../../model/openings'
import { wallLength } from '../../model/ops'
import { canHaveNote, itemLabel, noteOf } from '../../model/notes'
import { documentBounds } from '../../persistence/project'
import { patchUnderlay, pickUnderlayFile } from '../../composables/underlay'
import { keyLabel } from '../../commands'
import type { AutoDimLayers, DoorStyle, Opening, RoomProps, SelRef, WallStatus, WallType } from '../../model/types'

const doc = useDocumentStore()
const sel = useSelectionStore()
const tools = useToolStore()
const view = useViewStore()
const engine = useToolEngine()
const root = ref<HTMLElement | null>(null)
const m = computed(() => tools.contextMenu)
const units = computed(() => doc.settings.units)
const ceiling = computed(() => doc.settings.ceilingHeight)

const single = computed<SelRef | null>(() => (sel.items.length === 1 ? sel.items[0]! : null))
const wall = computed(() => (single.value?.kind === 'walls' ? doc.walls[single.value.id] : undefined))
const opening = computed(() => (single.value?.kind === 'openings' ? doc.openings[single.value.id] : undefined))
const block = computed(() => (single.value?.kind === 'blocks' ? doc.blocks[single.value.id] : undefined))
const room = computed(() => {
  const r = single.value
  if (r?.kind === 'rooms' && doc.rooms[r.id]) return { ref: r, own: doc.rooms[r.id] as RoomProps & { name: string } }
  if (r?.kind === 'autoRoom') return { ref: r, own: (doc.roomMeta[r.id] ?? { name: '' }) as RoomProps & { name: string } }
  return null
})
const autoDim = computed(() => (sel.items.length > 0 && sel.items.every((r) => r.kind === 'autoDim') ? sel.items : null))

const title = computed(() => {
  if (!sel.items.length) return 'Plan'
  if (single.value) return single.value.kind === 'autoDim' ? 'Automatic dimension' : single.value.kind === 'texts' ? 'Text' : itemLabel(doc, single.value)
  return `${sel.items.length} items`
})

// ---- quick edits ----
const patchWall = (label: string, p: { thickness?: number; height?: number; type?: WallType; status?: WallStatus }) =>
  doc.transact(label, (tx) => tx.patch('walls', single.value!.id, p))
const patchBlock = (label: string, p: { width?: number; depth?: number }) => doc.transact(label, (tx) => tx.patch('blocks', single.value!.id, p))
function patchOpening(label: string, p: Partial<Opening>) {
  doc.transact(label, (tx) => tx.patch('openings', single.value!.id, p))
}
/** Opening width, kept on its wall and clear of its neighbours (like the properties panel). */
function setOpeningWidth(width: number) {
  const o = opening.value
  const w = o && doc.walls[o.wallId]
  if (!o || !w || width <= 0) return
  const L = wallLength(doc.graph, w)
  const c = clampOffset(o.offset, width, L)
  if (overlapsOpening(doc.openings, o.wallId, c, width, L, o.id)) return
  patchOpening('Set opening width', { width, offset: c })
}
function patchRoom(label: string, p: RoomProps & { name?: string }) {
  const r = room.value
  if (!r) return
  if (r.ref.kind === 'rooms') doc.transact(label, (tx) => tx.patch('rooms', r.ref.id, p))
  else doc.transact(label, (tx) => tx.set('roomMeta', r.ref.id, { ...r.own, ...p, name: p.name ?? r.own.name }))
}

/** Automatic dimension category (Dims menu) from its id. */
function autoDimCategory(id: string): keyof AutoDimLayers | null {
  if (id.startsWith('auto-ext:')) return 'exterior'
  if (id.startsWith('auto-room:')) return 'interior'
  if (id.startsWith('auto-reveal:')) return 'openings'
  if (/^auto-(h|v)\b/.test(id)) return 'overall'
  return null
}
const CATEGORY_LABEL: Record<keyof AutoDimLayers, string> = {
  overall: 'overall sizes', exterior: 'outer wall faces', interior: 'room wall faces', openings: 'window reveals',
  heights: 'ceiling heights', thickness: 'wall thickness', furniture: 'furniture sizes', arcs: 'curved walls',
}

// ---- actions ----
interface Action {
  label: string
  run: () => void
  shortcut?: string
  danger?: boolean
  disabled?: boolean
}
const groups = computed<Action[][]>(() => {
  const items = sel.items
  const out: Action[][] = []
  if (!items.length) {
    const world = m.value?.world
    out.push([
      { label: 'Paste here', shortcut: keyLabel('edit.paste'), disabled: !hasClipboard(), run: () => sel.set(paste(doc, world)) },
      { label: 'Select all', shortcut: keyLabel('edit.selectAll'), run: () => sel.set(selectAllRefs(doc)) },
      { label: 'Zoom to fit', shortcut: keyLabel('view.fit'), run: () => view.fitBounds(documentBounds(doc.snapshot())) },
      { label: 'Furniture library…', shortcut: keyLabel('tool.library'), run: () => (tools.libraryOpen = true) },
    ])
    const u = doc.underlay
    out.push(
      u
        ? [
            { label: 'Calibrate underlay', run: () => engine.setTool('underlay-calibrate') },
            { label: 'Move underlay', run: () => engine.setTool('underlay-move') },
            { label: u.visible ? 'Hide underlay' : 'Show underlay', run: () => patchUnderlay('Toggle underlay', { visible: !u.visible }) },
          ]
        : [{ label: 'Import underlay image or PDF…', run: pickUnderlayFile }],
    )
    return out
  }
  if (autoDim.value) {
    const cats = [...new Set(autoDim.value.map((r) => autoDimCategory(r.id)))]
    const cat = cats.length === 1 ? cats[0] : null
    out.push([
      { label: autoDim.value.length > 1 ? 'Hide these dimensions' : 'Hide this dimension', shortcut: keyLabel('edit.delete'), run: () => deleteSelection(doc, items) },
      ...(cat
        ? [
            {
              label: `Hide all ${CATEGORY_LABEL[cat]}`,
              run: () => doc.transact('Hide automatic dimensions', (tx) => tx.setMeta('settings', { ...doc.settings, autoDimLayers: { ...doc.settings.autoDimLayers, [cat]: false } })),
            },
          ]
        : []),
    ])
    return out
  }
  const o = opening.value
  if (o && o.kind === 'door') {
    const st = doorStyle(o)
    const flips: Action[] = []
    if (doorHasHinge(st)) flips.push({ label: 'Flip hinge', run: () => patchOpening('Flip hinge', { hinge: o.hinge === 'start' ? 'end' : 'start' }) })
    if (doorHasSide(st)) flips.push({ label: 'Flip swing side', run: () => patchOpening('Flip side', { side: o.side === 1 ? -1 : 1 }) })
    if (flips.length) out.push(flips)
  } else if (o) {
    out.push([{ label: o.kind === 'window' ? 'Flip inside / outside' : 'Flip to other face', run: () => patchOpening('Flip side', { side: o.side === 1 ? -1 : 1 }) }])
  }
  const w = wall.value
  if (w && !w.sagitta) {
    // split into segments and merge them back (spec 7.1)
    const a = doc.nodes[w.a]
    const b = doc.nodes[w.b]
    const half = Math.hypot(b.x - a.x, b.y - a.y) / 2
    const acts: Action[] = [{ label: 'Split in the middle', run: () => void splitWallAt(doc, w.id, half) }]
    if (mergeableEnds(doc, w.id).length) acts.push({ label: 'Merge with the next wall', run: () => mergeWall(doc, w.id) })
    out.push(acts)
  }
  const s = single.value
  if (s && canHaveNote(s)) {
    out.push([
      {
        label: noteOf(doc, s) ? 'Edit note…' : 'Add note…',
        run: async () => {
          await nextTick()
          tools.noteFocus++
        },
      },
    ])
  }
  out.push([
    { label: 'Copy', shortcut: keyLabel('edit.copy'), run: () => void copySelection(doc, items) },
    { label: 'Cut', shortcut: keyLabel('edit.cut'), run: () => void cutSelection(doc, items) },
    { label: 'Duplicate', shortcut: keyLabel('edit.duplicate'), run: () => sel.set(duplicateSelection(doc, items)) },
  ])
  out.push([
    { label: 'Rotate 90° left', shortcut: keyLabel('edit.rotateL'), run: () => rotateSelection(doc, items, 90) },
    { label: 'Rotate 90° right', shortcut: keyLabel('edit.rotateR'), run: () => rotateSelection(doc, items, -90) },
    { label: 'Mirror left ↔ right', shortcut: keyLabel('edit.mirrorH'), run: () => mirrorSelection(doc, items, 'horizontal') },
  ])
  out.push([{ label: items.length > 1 ? `Delete ${items.length} items` : 'Delete', shortcut: keyLabel('edit.delete'), danger: true, run: () => deleteSelection(doc, items) }])
  return out
})

function run(a: Action) {
  if (a.disabled) return
  close()
  a.run()
}
function close() {
  tools.contextMenu = null
}

// ---- placement and dismissal ----
const pos = ref({ left: 0, top: 0 })
function place() {
  const mm = m.value
  if (!mm) return
  const el = root.value
  const w = el?.offsetWidth ?? 220
  const h = el?.offsetHeight ?? 300
  const left = mm.x + w + 4 > view.size.width ? Math.max(4, mm.x - w) : mm.x
  const top = mm.y + h + 4 > view.size.height ? Math.max(4, view.size.height - h - 4) : mm.y
  pos.value = { left, top }
}
function onDown(e: PointerEvent) {
  if (root.value && !root.value.contains(e.target as Node)) close()
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    e.preventDefault()
    close()
  }
}
function listen(on: boolean) {
  const f = on ? 'addEventListener' : 'removeEventListener'
  document[f]('pointerdown', onDown as EventListener, true)
  window[f]('keydown', onKey as EventListener, true)
  window[f]('wheel', close, true)
  window[f]('blur', close)
}
watch(m, (v, old) => {
  if (!!v !== !!old) listen(!!v)
  if (v) {
    pos.value = { left: v.x, top: v.y }
    void nextTick(place)
  }
})
// another tool, or the selection changed under the menu (undo, a click elsewhere): the menu is stale
watch(() => tools.active, close)
const selKey = computed(() => sel.items.map((r) => r.kind + ':' + r.id).join('|'))
watch(selKey, (k) => m.value && k !== m.value.selKey && close())
onBeforeUnmount(() => listen(false))
</script>

<template>
  <div
    v-if="m"
    ref="root"
    class="menu w-60 !min-w-0"
    :style="{ left: pos.left + 'px', top: pos.top + 'px' }"
    role="menu"
    aria-label="Context menu"
    @contextmenu.prevent
  >
    <div class="truncate px-2.5 pt-1 pb-1 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">{{ title }}</div>

    <!-- quick fields -->
    <div v-if="wall" class="pb-1">
      <label class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Thickness</span>
        <NumberField :model-value="wall.thickness" :units="units" :min="10" @update:model-value="(v) => patchWall('Set wall thickness', { thickness: v })" />
      </label>
      <label class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Height</span>
        <NumberField :model-value="wall.height ?? ceiling" :units="units" :min="100" @update:model-value="(v) => patchWall('Set wall height', { height: v })" />
      </label>
      <label class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Type</span>
        <select class="input" :value="wall.type" @change="patchWall('Set wall type', { type: ($event.target as HTMLSelectElement).value as WallType })">
          <option value="exterior">Exterior</option>
          <option value="interior">Interior</option>
          <option value="partition">Partition</option>
        </select>
      </label>
      <label class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Status</span>
        <select class="input" :value="wall.status ?? 'existing'" @change="patchWall('Set wall status', { status: ($event.target as HTMLSelectElement).value as WallStatus })">
          <option v-for="st in WALL_STATUSES" :key="st.id" :value="st.id">{{ st.label }}</option>
        </select>
      </label>
    </div>
    <div v-else-if="opening" class="pb-1">
      <label v-if="opening.kind === 'door'" class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Type</span>
        <select class="input" :value="doorStyle(opening)" @change="patchOpening('Door type', { style: ($event.target as HTMLSelectElement).value as DoorStyle })">
          <option v-for="d in DOOR_STYLES" :key="d.id" :value="d.id">{{ d.label }}</option>
        </select>
      </label>
      <label class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Width</span>
        <NumberField :model-value="opening.width" :units="units" :min="100" @update:model-value="setOpeningWidth" />
      </label>
      <label class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Height</span>
        <NumberField :model-value="openingHeight(opening)" :units="units" :min="100" @update:model-value="(v) => patchOpening('Set opening height', { height: v })" />
      </label>
      <label v-if="opening.kind !== 'door'" class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">{{ opening.kind === 'window' ? 'Sill' : 'From floor' }}</span>
        <NumberField :model-value="openingSill(opening)" :units="units" :min="0" @update:model-value="(v) => patchOpening('Set sill height', { sill: v })" />
      </label>
    </div>
    <div v-else-if="block" class="pb-1">
      <label class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Width</span>
        <NumberField :model-value="block.width" :units="units" :min="10" @update:model-value="(v) => patchBlock('Set furniture width', { width: v })" />
      </label>
      <label class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Depth</span>
        <NumberField :model-value="block.depth" :units="units" :min="10" @update:model-value="(v) => patchBlock('Set furniture depth', { depth: v })" />
      </label>
    </div>
    <div v-else-if="room" class="pb-1">
      <label class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Name</span>
        <input
          class="input"
          list="room-name-suggestions"
          :value="room.own.name"
          :placeholder="title"
          @change="patchRoom('Rename room', { name: ($event.target as HTMLInputElement).value.trim() || (room.ref.kind === 'rooms' ? 'Room' : '') })"
        />
      </label>
      <label class="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        <span class="w-16 shrink-0">Ceiling</span>
        <NumberField :model-value="room.own.height ?? ceiling" :units="units" :min="1000" @update:model-value="(v) => patchRoom('Room height', { height: v })" />
      </label>
    </div>

    <template v-for="(g, gi) in groups" :key="gi">
      <div v-if="gi > 0 || wall || opening || block || room" class="my-1 h-px bg-slate-100 dark:bg-slate-800" />
      <button
        v-for="a in g"
        :key="a.label"
        class="menu-item !py-1 disabled:pointer-events-none disabled:opacity-40"
        :class="a.danger && '!text-red-600 dark:!text-red-400'"
        role="menuitem"
        :disabled="a.disabled"
        @click="run(a)"
      >
        <span>{{ a.label }}</span>
        <span v-if="a.shortcut" class="kbd">{{ a.shortcut }}</span>
      </button>
    </template>
  </div>
</template>
