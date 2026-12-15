<script setup lang="ts">
// Document panel section: import, show, fade, size, rotate, calibrate and move the underlay image.
import { computed } from 'vue'
import NumberField from './NumberField.vue'
import { useDocumentStore } from '../stores/document'
import { useToolStore } from '../stores/tool'
import { useToolEngine } from '../tools/engine'
import type { Tx } from '../stores/document'
import { patchUnderlay, pickUnderlayFile, removeUnderlay } from '../composables/underlay'

const doc = useDocumentStore()
const tools = useToolStore()
const engine = useToolEngine()
const u = computed(() => doc.underlay)
const units = computed(() => doc.settings.units)
/** Real width of the image; editing it rescales about the top-left corner. */
const width = computed(() => (u.value ? u.value.pxWidth * u.value.scale : 0))
// UI angles are counter-clockwise (math style), the model turns clockwise on screen
const uiRotation = computed(() => (u.value ? Math.round(((((-u.value.rotation) % 360) + 360) % 360) * 1000) / 1000 : 0))

// opacity slider: live preview, one undo step per drag
let fade: Tx | null = null
function onOpacity(e: Event, done: boolean) {
  const cur = doc.underlay
  if (!cur) return
  const v = Number((e.target as HTMLInputElement).value)
  fade ??= doc.begin('Underlay opacity')
  fade.setMeta('underlay', { ...cur, opacity: v })
  if (done) {
    fade.commit()
    fade = null
  }
}
const toggleTool = (id: 'underlay-calibrate' | 'underlay-move') => engine.setTool(tools.active === id ? 'select' : id)
</script>

<template>
  <div>
    <div class="panel-title">Underlay</div>
    <div v-if="!u" class="px-3">
      <button class="btn w-full justify-center" title="Trace over a scanned plan (PNG, JPEG, WebP or a PDF page)" @click="pickUnderlayFile">Import image or PDF…</button>
      <p class="pt-1.5 text-[11px] leading-snug text-slate-400">Put a scanned plan under the drawing, set its scale from a known length, then trace the walls.</p>
    </div>
    <template v-else>
      <label class="field cursor-pointer">
        <span class="field-label">Show</span>
        <input type="checkbox" :checked="u.visible" class="accent-sky-600" @change="patchUnderlay('Toggle underlay', { visible: !u.visible })" />
      </label>
      <div class="field">
        <span class="field-label">Opacity</span>
        <input
          type="range"
          min="0.1"
          max="1"
          step="0.05"
          class="min-w-0 flex-1 accent-sky-600"
          aria-label="Underlay opacity"
          :value="u.opacity"
          @input="onOpacity($event, false)"
          @change="onOpacity($event, true)"
        />
      </div>
      <div class="field" title="Real width of the whole image">
        <span class="field-label">Width</span>
        <NumberField :model-value="width" :units="units" :min="10" @update:model-value="(v) => patchUnderlay('Underlay size', { scale: v / u!.pxWidth })" />
      </div>
      <div class="field">
        <span class="field-label">Rotation</span>
        <NumberField :model-value="uiRotation" kind="number" suffix="°" @update:model-value="(v) => patchUnderlay('Rotate underlay', { rotation: -v })" />
      </div>
      <div class="grid grid-cols-2 gap-1.5 px-3 pt-1.5">
        <button
          class="btn justify-center"
          :class="tools.active === 'underlay-calibrate' && '!border-sky-400 !text-sky-700 dark:!text-sky-300'"
          title="Click two points of a known length on the image, then type that length"
          @click="toggleTool('underlay-calibrate')"
        >
          Calibrate
        </button>
        <button
          class="btn justify-center"
          :class="tools.active === 'underlay-move' && '!border-sky-400 !text-sky-700 dark:!text-sky-300'"
          title="Drag the image to line it up with the drawing"
          @click="toggleTool('underlay-move')"
        >
          Move
        </button>
        <button class="btn justify-center" @click="pickUnderlayFile">Replace…</button>
        <button class="btn justify-center text-red-600 dark:text-red-400" @click="removeUnderlay">Remove</button>
      </div>
    </template>
  </div>
</template>
