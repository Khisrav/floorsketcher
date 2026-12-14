import { defineStore } from 'pinia'
import { reactive, ref, shallowRef } from 'vue'
import type { Overlay, ToolId } from '../tools/types'
import type { SnapResult } from '../geometry/snap'
import type { DoorStyle, OpeningKind } from '../model/types'
import { CATALOG, templateOf, type BlockTemplate } from '../model/catalog'
import { DOOR_HEIGHT, DOOR_WIDTH, NICHE_WIDTH, WINDOW_HEIGHT, WINDOW_SILL, WINDOW_WIDTH } from '../model/defaults'

/** Size and type used by the door / window / niche tools for the next placed opening. */
export interface OpeningPreset {
  width: number
  height: number
  /** Window sill / niche bottom above the floor. */
  sill: number
  /** Door type. */
  style: DoorStyle
  /** Niche depth (0 = half the wall). */
  depth: number
}

export const useToolStore = defineStore('tool', () => {
  const active = ref<ToolId>('select')
  /** Tool to return to after a temporary tool (space-pan). */
  const previous = ref<ToolId>('select')
  /** Transient graphics for the current tool. Replace the object to update. */
  const overlay = shallowRef<Overlay>({})
  /** Current snap indicator. */
  const snap = shallowRef<SnapResult | null>(null)
  /** Dynamic input buffer (typed length). */
  const input = ref('')
  /** Short instruction shown in the status bar. */
  const hint = ref('')
  /** Furniture the block tool places next (kind, catalogue name and size; size editable in the options bar). */
  const blockItem = ref<BlockTemplate>(templateOf(CATALOG.find((i) => i.kind === 'bed' && i.width === 1600)!))
  /** Furniture library panel open (toolbar button or the F key). */
  const libraryOpen = ref(false)
  /** Preset sizes of the opening tools (edited in the tool options bar before placing). */
  const openingPresets = reactive<Record<OpeningKind, OpeningPreset>>({
    door: { width: DOOR_WIDTH, height: DOOR_HEIGHT, sill: 0, style: 'single', depth: 0 },
    window: { width: WINDOW_WIDTH, height: WINDOW_HEIGHT, sill: WINDOW_SILL, style: 'single', depth: 0 },
    niche: { width: NICHE_WIDTH, height: DOOR_HEIGHT, sill: 0, style: 'single', depth: 0 },
  })
  /** Room tool mode. */
  const paletteOpen = ref(false)
  /**
   * Open right-click menu: canvas-local position, world point, and the selection it was opened for
   * (`selKey`, so it closes when the selection changes under it).
   */
  const contextMenu = ref<{ x: number; y: number; world: { x: number; y: number }; selKey: string } | null>(null)
  /** Bumped to ask the properties panel to focus the selected item's note field. */
  const noteFocus = ref(0)
  /** Room whose name is being edited in place on the canvas (double-click / F2). */
  const roomEdit = ref<{ kind: 'rooms' | 'autoRoom'; id: string } | null>(null)

  function setOverlay(o: Overlay) {
    overlay.value = o
  }
  function clearOverlay() {
    overlay.value = {}
    snap.value = null
  }

  return { active, previous, overlay, snap, input, hint, blockItem, libraryOpen, openingPresets, paletteOpen, noteFocus, roomEdit, contextMenu, setOverlay, clearOverlay }
})
