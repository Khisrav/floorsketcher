import { defineStore } from 'pinia'
import { reactive, ref, shallowRef } from 'vue'
import type { Overlay, ToolId } from '../tools/types'
import type { SnapResult } from '../geometry/snap'
import type { BlockKind, DoorStyle, OpeningKind } from '../model/types'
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
  /** Block kind to place with the block tool. */
  const blockKind = ref<BlockKind>('bed')
  /** Preset sizes of the opening tools (edited in the tool options bar before placing). */
  const openingPresets = reactive<Record<OpeningKind, OpeningPreset>>({
    door: { width: DOOR_WIDTH, height: DOOR_HEIGHT, sill: 0, style: 'single', depth: 0 },
    window: { width: WINDOW_WIDTH, height: WINDOW_HEIGHT, sill: WINDOW_SILL, style: 'single', depth: 0 },
    niche: { width: NICHE_WIDTH, height: DOOR_HEIGHT, sill: 0, style: 'single', depth: 0 },
  })
  /** Room tool mode. */
  const paletteOpen = ref(false)

  function setOverlay(o: Overlay) {
    overlay.value = o
  }
  function clearOverlay() {
    overlay.value = {}
    snap.value = null
  }

  return { active, previous, overlay, snap, input, hint, blockKind, openingPresets, paletteOpen, setOverlay, clearOverlay }
})
