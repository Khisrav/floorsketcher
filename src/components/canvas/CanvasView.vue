<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useViewStore } from '../../stores/view'
import { useToolStore } from '../../stores/tool'
import { useDocumentStore } from '../../stores/document'
import { useToolEngine } from '../../tools/engine'
import GridLayer from './GridLayer.vue'
import UnderlayLayer from './UnderlayLayer.vue'
import RoomsLayer from './RoomsLayer.vue'
import WallsLayer from './WallsLayer.vue'
import OpeningsLayer from './OpeningsLayer.vue'
import BlocksLayer from './BlocksLayer.vue'
import AnnotationsLayer from './AnnotationsLayer.vue'
import SelectionLayer from './SelectionLayer.vue'
import OverlayLayer from './OverlayLayer.vue'
import HandlesLayer from './HandlesLayer.vue'
import NotesLayer from './NotesLayer.vue'
import ProblemsLayer from './ProblemsLayer.vue'
import ContextMenu from './ContextMenu.vue'
import RoomNameEditor from './RoomNameEditor.vue'
import { useRoomLabels } from '../../composables/roomLabels'
import { roomLabelBox } from '../../model/rooms'
import { useSelectionStore } from '../../stores/selection'
import ToolOptions from '../ToolOptions.vue'
import PlanViewSwitch from './PlanViewSwitch.vue'
import { hitTest } from '../../tools/hittest'
import { canEditOn } from '../../model/sheets'

const view = useViewStore()
const tools = useToolStore()
const doc = useDocumentStore()
const engine = useToolEngine()
const sel = useSelectionStore()
// warnings fade after a few seconds
let noticeTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => tools.notice,
  (n) => {
    clearTimeout(noticeTimer)
    if (n) noticeTimer = setTimeout(() => (tools.notice = ''), 5000)
  },
)
const root = ref<HTMLDivElement>()
const svg = ref<SVGSVGElement>()

let panning: { id: number; x: number; y: number } | null = null
const isPanning = ref(false)

const worldTransform = computed(() => `matrix(${view.zoom},0,0,${view.zoom},${view.pan.x},${view.pan.y})`)

const cursor = computed(() => {
  if (isPanning.value) return 'grabbing'
  if (view.spaceHeld) return 'grab'
  return engine.current().cursor ?? 'default'
})

function local(e: { clientX: number; clientY: number }) {
  const r = svg.value!.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

function onPointerDown(e: PointerEvent) {
  svg.value!.setPointerCapture(e.pointerId)
  ;(document.activeElement as HTMLElement | null)?.blur?.()
  if (e.button === 1 || (e.button === 0 && view.spaceHeld)) {
    e.preventDefault()
    panning = { id: e.pointerId, ...local(e) }
    isPanning.value = true
    if (view.spaceHeld) view.spacePanned = true
    return
  }
  engine.down(e, local(e))
}
function onPointerMove(e: PointerEvent) {
  view.altHeld = e.altKey
  const p = local(e)
  if (panning && panning.id === e.pointerId) {
    view.panBy(p.x - panning.x, p.y - panning.y)
    panning.x = p.x
    panning.y = p.y
    view.cursor = view.toWorld(p)
    return
  }
  // Coalesce to one tool update per frame when the browser offers coalesced events.
  engine.move(e, p)
}
function onPointerUp(e: PointerEvent) {
  if (svg.value!.hasPointerCapture(e.pointerId)) svg.value!.releasePointerCapture(e.pointerId)
  if (panning && panning.id === e.pointerId) {
    panning = null
    isPanning.value = false
    return
  }
  engine.up(e, local(e))
}
/** Right-click with the select tool: select what is under the cursor (keeping a selection it is part of) and open the menu. */
function onContextMenu(e: MouseEvent) {
  if (tools.active !== 'select' || view.spaceHeld) return
  const p = local(e)
  const world = view.toWorld(p)
  const hit = engine.ctx.hitTest(world)
  if (!hit) sel.clear()
  else if (!sel.has(hit)) sel.set([hit])
  tools.contextMenu = { x: p.x, y: p.y, world, selKey: sel.items.map((r) => r.kind + ':' + r.id).join('|') }
}
/**
 * Double-click with the select tool on a room's label or inside the room (not on furniture or other
 * items in it): rename the room in place.
 */
const roomLabels = useRoomLabels()
function onDblClick(e: MouseEvent) {
  if (tools.active !== 'select' || view.spaceHeld) return
  const w = view.toWorld(local(e))
  const onLabel = roomLabels.value.find((r) => {
    const b = roomLabelBox(r, r.size)
    return Math.abs(w.x - r.at.x) <= b.w / 2 && w.y >= r.at.y + b.top && w.y <= r.at.y + b.bottom
  })
  const hit = engine.ctx.hitTest(w)
  if (!onLabel && (!hit || hit.kind === 'autoRoom' || hit.kind === 'rooms')) {
    // a dimmed object of another sheet: open its sheet and select it (spec 5.6)
    const other = hitTest(doc, w, view.px(6), undefined, false, true)
    if (other && other.kind !== 'autoRoom' && other.kind !== 'rooms' && !canEditOn(doc, doc.view, other)) {
      engine.openSheetOf(other)
      return
    }
  }
  const target = onLabel ? { kind: onLabel.kind, id: onLabel.id } : hit && (hit.kind === 'rooms' || hit.kind === 'autoRoom') ? { kind: hit.kind, id: hit.id } : null
  if (!target) return
  sel.set([target])
  tools.roomEdit = target
}
function onPointerLeave() {
  view.cursor = null
}
function onWheel(e: WheelEvent) {
  e.preventDefault()
  const p = local(e)
  // Pinch-zoom on trackpads arrives as ctrl+wheel with small deltas.
  const k = e.ctrlKey ? 0.01 : e.deltaMode === 1 ? 0.05 : 0.0015
  view.zoomAt(p, Math.exp(-e.deltaY * k))
  engine.move(new PointerEvent('pointermove', { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey }), p)
}

let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    // keep the world point at the centre stable on resize
    const dx = (width - view.size.width) / 2
    const dy = (height - view.size.height) / 2
    view.size.width = width
    view.size.height = height
    view.panBy(dx, dy)
  })
  ro.observe(root.value!)
  const r = root.value!.getBoundingClientRect()
  view.size.width = r.width
  view.size.height = r.height
})
onBeforeUnmount(() => ro?.disconnect())
</script>

<template>
  <div ref="root" class="absolute inset-0 select-none" style="background: var(--canvas-bg)">
    <svg
      ref="svg"
      class="block h-full w-full touch-none"
      :style="{ cursor }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @pointerleave="onPointerLeave"
      @wheel="onWheel"
      @contextmenu.prevent="onContextMenu"
      @dblclick.prevent="onDblClick"
    >
      <GridLayer v-if="view.showGrid" />
      <g :transform="worldTransform">
        <UnderlayLayer />
        <WallsLayer v-if="doc.layers.walls.visible" part="demolish" />
        <RoomsLayer v-if="doc.layers.walls.visible" part="fills" />
        <WallsLayer v-if="doc.layers.walls.visible" />
        <OpeningsLayer v-if="doc.layers.openings.visible" />
        <BlocksLayer v-if="doc.layers.furniture.visible" />
        <RoomsLayer v-if="doc.layers.walls.visible" part="labels" />
        <AnnotationsLayer v-if="doc.layers.annotations.visible" />
        <SelectionLayer />
      </g>
      <NotesLayer />
      <ProblemsLayer />
      <HandlesLayer />
      <OverlayLayer />
    </svg>
    <ToolOptions />
    <PlanViewSwitch />
    <ContextMenu />
    <RoomNameEditor />
    <div
      v-if="tools.notice"
      class="pointer-events-none absolute bottom-12 left-1/2 max-w-[90%] -translate-x-1/2 rounded-lg bg-amber-100 px-3 py-1.5 text-[12px] font-medium text-amber-900 shadow-lg dark:bg-amber-500/20 dark:text-amber-200"
      role="status"
      data-testid="notice"
    >
      {{ tools.notice }}
    </div>
    <div
      v-if="tools.hint"
      class="pointer-events-none absolute bottom-3 left-1/2 max-w-[90%] -translate-x-1/2 truncate rounded-full bg-slate-900/80 px-3 py-1 text-[12px] text-slate-100 shadow-lg backdrop-blur dark:bg-slate-100/85 dark:text-slate-900"
    >
      {{ tools.hint }}
    </div>
  </div>
</template>
