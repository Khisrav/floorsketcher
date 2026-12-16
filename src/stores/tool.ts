import { defineStore } from 'pinia'
import { reactive, ref, watch, shallowRef } from 'vue'
import type { Overlay, ToolId } from '../tools/types'
import type { SnapResult } from '../geometry/snap'
import type { DoorStyle, OpeningKind, WallMaterial, WindowStyle } from '../model/types'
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
  /** Window type. */
  windowStyle: WindowStyle
  /** Niche depth (0 = half the wall). */
  depth: number
}

function loadRoomPresets(): { size: 'inside' | 'outside' | 'axis'; walls: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem('floorsketch:room-tool') ?? 'null')
    if (v && ['inside', 'outside', 'axis'].includes(v.size)) return { size: v.size, walls: v.walls !== false }
  } catch {
    /* fall through */
  }
  return { size: 'inside', walls: true }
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
  /** Category the library should show when it opens next (set by the F, J and U commands). */
  const libraryCategory = ref<string | null>(null)
  /** Preset sizes of the opening tools (edited in the tool options bar before placing). */
  const openingPresets = reactive<Record<OpeningKind, OpeningPreset>>({
    door: { width: DOOR_WIDTH, height: DOOR_HEIGHT, sill: 0, style: 'single', windowStyle: 'standard', depth: 0 },
    window: { width: WINDOW_WIDTH, height: WINDOW_HEIGHT, sill: WINDOW_SILL, style: 'single', windowStyle: 'standard', depth: 0 },
    niche: { width: NICHE_WIDTH, height: DOOR_HEIGHT, sill: 0, style: 'single', windowStyle: 'standard', depth: 0 },
  })
  /**
   * Room tools (spec 6.1): what the drawn rectangle or polygon measures (inside faces, outside faces
   * or wall centre lines), and whether walls are built or only a room outline is drawn.
   */
  const roomPresets = reactive<{ size: 'inside' | 'outside' | 'axis'; walls: boolean }>(loadRoomPresets())
  watch(roomPresets, (v) => {
    try {
      localStorage.setItem('floorsketch:room-tool', JSON.stringify(v))
    } catch {
      /* not stored: kept for this session */
    }
  })
  /** Partition tool (spec 7.1): material, thickness and height (0 = up to the ceiling) of new partitions. */
  const partitionPresets = reactive<{ material: WallMaterial; thickness: number; height: number }>({ material: 'gypsumBlock', thickness: 80, height: 0 })
  /** A short warning shown over the plan for a few seconds (e.g. a load-bearing wall marked for demolition). */
  const notice = ref('')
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

  return { active, previous, overlay, snap, input, hint, blockItem, libraryOpen, libraryCategory, roomPresets, partitionPresets, notice, openingPresets, paletteOpen, noteFocus, roomEdit, contextMenu, setOverlay, clearOverlay }
})
