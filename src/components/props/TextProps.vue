<script setup lang="ts">
import { computed } from 'vue'
import NumberField from '../NumberField.vue'
import { useDocumentStore } from '../../stores/document'

const props = defineProps<{ id: string }>()
const doc = useDocumentStore()
const units = computed(() => doc.settings.units)
const t = computed(() => doc.texts[props.id])

function patch(label: string, p: Record<string, unknown>) {
  doc.transact(label, (tx) => tx.patch('texts', props.id, p))
}
</script>

<template>
  <div v-if="t">
    <div class="panel-title">Text</div>
    <div class="field">
      <textarea
        class="input"
        rows="3"
        :value="t.text"
        @change="patch('Edit text', { text: ($event.target as HTMLTextAreaElement).value })"
      />
    </div>
    <div class="field">
      <span class="field-label">Size</span>
      <NumberField :model-value="t.size" :units="units" :min="10" @update:model-value="(v) => patch('Set text size', { size: v })" />
    </div>
    <div class="field">
      <span class="field-label">Rotation</span>
      <NumberField :model-value="t.rotation" kind="number" suffix="°" @update:model-value="(v) => patch('Rotate text', { rotation: v })" />
    </div>
    <div class="field">
      <span class="w-4 text-slate-400">X</span>
      <NumberField :model-value="t.x" :units="units" @update:model-value="(v) => patch('Move text', { x: v })" />
      <span class="w-4 text-slate-400">Y</span>
      <NumberField :model-value="-t.y" :units="units" @update:model-value="(v) => patch('Move text', { y: -v })" />
    </div>
  </div>
</template>
