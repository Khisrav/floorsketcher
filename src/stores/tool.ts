import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import type { Overlay, ToolId } from '../tools/types'
import type { SnapResult } from '../geometry/snap'
import type { BlockKind } from '../model/types'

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
  /** Room tool mode. */
  const paletteOpen = ref(false)

  function setOverlay(o: Overlay) {
    overlay.value = o
  }
  function clearOverlay() {
    overlay.value = {}
    snap.value = null
  }

  return { active, previous, overlay, snap, input, hint, blockKind, paletteOpen, setOverlay, clearOverlay }
})
