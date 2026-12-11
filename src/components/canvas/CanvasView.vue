<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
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
import ContextMenu from './ContextMenu.vue'
import { useSelectionStore } from '../../stores/selection'
import ToolOptions from '../ToolOptions.vue'

const view = useViewStore()
const tools = useToolStore()
const doc = useDocumentStore()
const engine = useToolEngine()
const sel = useSelectionStore()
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
    return
  }
  engine.down(e, local(e))
}
function onPointerMove(e: PointerEvent) {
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
      @dblclick.prevent
    >
      <GridLayer v-if="view.showGrid" />
      <g :transform="worldTransform">
        <UnderlayLayer />
        <WallsLayer v-if="doc.layers.walls.visible" part="demolish" />
        <RoomsLayer v-if="doc.layers.walls.visible" />
        <WallsLayer v-if="doc.layers.walls.visible" />
        <OpeningsLayer v-if="doc.layers.openings.visible" />
        <BlocksLayer v-if="doc.layers.furniture.visible" />
        <AnnotationsLayer v-if="doc.layers.annotations.visible" />
        <SelectionLayer />
      </g>
      <NotesLayer />
      <HandlesLayer />
      <OverlayLayer />
    </svg>
    <ToolOptions />
    <ContextMenu />
    <div
      v-if="tools.hint"
      class="pointer-events-none absolute bottom-3 left-1/2 max-w-[90%] -translate-x-1/2 truncate rounded-full bg-slate-900/80 px-3 py-1 text-[12px] text-slate-100 shadow-lg backdrop-blur dark:bg-slate-100/85 dark:text-slate-900"
    >
      {{ tools.hint }}
    </div>
  </div>
</template>
