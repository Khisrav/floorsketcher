<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useDocumentStore } from '../stores/document'
import { exportDialog, type ExportFormat } from './state'
import { renderPlanSvg, type PaperChoice, type PlanScale } from './plan-svg'
import { downloadDxf, downloadPng, downloadSvg, printPlan, svgBlob } from './raster'

const doc = useDocumentStore()

const FORMATS: { id: ExportFormat; label: string }[] = [
  { id: 'png', label: 'PNG' },
  { id: 'svg', label: 'SVG' },
  { id: 'pdf', label: 'Print / PDF' },
  { id: 'dxf', label: 'DXF' },
]
const scale = ref<PlanScale>(100)
const paper = ref<PaperChoice>('fit')
const titleBlock = ref(true)
const dpi = ref(150)
const busy = ref(false)
const error = ref('')

const isDxf = computed(() => exportDialog.format === 'dxf')

const result = computed(() => {
  if (!exportDialog.open) return null
  try {
    const snap = doc.snapshot()
    return isDxf.value
      ? renderPlanSvg(snap, { scale: 100, titleBlock: false, paper: 'fit' })
      : renderPlanSvg(snap, { scale: scale.value, titleBlock: titleBlock.value, paper: paper.value })
  } catch (e) {
    error.value = String(e)
    return null
  }
})

const previewUrl = ref('')
watch(
  () => result.value?.svg,
  (svg) => {
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
    previewUrl.value = svg ? URL.createObjectURL(svgBlob(svg)) : ''
  },
  { immediate: true },
)
onBeforeUnmount(() => previewUrl.value && URL.revokeObjectURL(previewUrl.value))

watch(
  () => exportDialog.open,
  (open) => {
    if (!open && previewUrl.value) {
      URL.revokeObjectURL(previewUrl.value)
      previewUrl.value = ''
    }
    error.value = ''
  },
)

function close() {
  exportDialog.open = false
}

async function run() {
  error.value = ''
  busy.value = true
  try {
    const name = doc.name
    const snap = doc.snapshot()
    if (exportDialog.format === 'dxf') {
      // maker.js is only loaded when a DXF is actually exported
      const { generateDxf } = await import('./plan-dxf')
      downloadDxf(generateDxf(snap), name)
    } else {
      const res = renderPlanSvg(snap, { scale: scale.value, titleBlock: titleBlock.value, paper: paper.value })
      if (exportDialog.format === 'png') await downloadPng(res, name, dpi.value)
      else if (exportDialog.format === 'svg') downloadSvg(res, name)
      else printPlan(res, name)
    }
    close()
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}

const buttonLabel = computed(() => (exportDialog.format === 'pdf' ? 'Print…' : 'Export'))
const sizeText = computed(() => (result.value && !isDxf.value ? `${result.value.width} × ${result.value.height} mm` : ''))
</script>

<template>
  <div
    v-if="exportDialog.open"
    class="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/30 backdrop-blur-[1px] dark:bg-black/50"
    @pointerdown.self="close"
    @keydown.esc.stop.prevent="close"
  >
    <div
      class="flex max-h-[92vh] w-[720px] max-w-[94vw] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      role="dialog"
      aria-label="Export"
      tabindex="-1"
      :ref="(el) => (el as HTMLElement | null)?.focus()"
      @keydown.esc.stop.prevent="close"
    >
      <div class="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
        <h2 class="text-[14px] font-semibold">Export plan</h2>
        <button class="btn-icon" aria-label="Close" @click="close">✕</button>
      </div>

      <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:flex-row">
        <div class="flex w-full shrink-0 flex-col gap-2 sm:w-56">
          <label class="flex flex-col gap-1">
            <span class="field-label w-auto">Format</span>
            <select v-model="exportDialog.format" class="input h-8">
              <option v-for="f in FORMATS" :key="f.id" :value="f.id">{{ f.label }}</option>
            </select>
          </label>
          <template v-if="!isDxf">
            <label class="flex flex-col gap-1">
              <span class="field-label w-auto">Scale</span>
              <select v-model.number="scale" class="input h-8">
                <option :value="50">1:50</option>
                <option :value="100">1:100</option>
              </select>
            </label>
            <label class="flex flex-col gap-1">
              <span class="field-label w-auto">Paper</span>
              <select v-model="paper" class="input h-8">
                <option value="fit">Fit to drawing</option>
                <option value="A4">A4</option>
                <option value="A3">A3</option>
              </select>
            </label>
            <label class="mt-1 flex items-center gap-2 text-[12px]">
              <input v-model="titleBlock" type="checkbox" class="accent-sky-600" /> Title block
            </label>
            <label v-if="exportDialog.format === 'png'" class="flex flex-col gap-1">
              <span class="field-label w-auto">Resolution</span>
              <select v-model.number="dpi" class="input h-8">
                <option :value="150">150 DPI</option>
                <option :value="300">300 DPI</option>
              </select>
            </label>
          </template>
          <p v-else class="text-[12px] text-slate-500 dark:text-slate-400">
            DXF is written in millimetres (1:1) with layers WALLS, OPENINGS, FURNITURE, ROOMS, DIMENSIONS and ANNOTATIONS.
          </p>
          <p v-if="exportDialog.format === 'pdf'" class="text-[12px] text-slate-500 dark:text-slate-400">
            Opens the browser print dialog. Choose “Save as PDF” as the destination.
          </p>
        </div>

        <div class="flex min-w-0 flex-1 flex-col gap-2">
          <div
            class="flex h-64 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2 dark:border-slate-700 dark:bg-slate-800"
          >
            <img v-if="previewUrl" :src="previewUrl" alt="Preview" class="max-h-full max-w-full bg-white shadow" />
            <span v-else class="text-slate-400">Nothing to preview</span>
          </div>
          <div class="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>{{ sizeText }}</span>
            <span v-if="result && !isDxf">{{ result.paper === 'fit' ? 'Custom size' : result.paper + (result.landscape ? ' landscape' : ' portrait') }}</span>
          </div>
          <ul v-if="result && !isDxf && result.warnings.length" class="text-[12px] text-amber-600 dark:text-amber-400">
            <li v-for="w in result.warnings" :key="w">{{ w }}</li>
          </ul>
          <p v-if="error" class="text-[12px] text-red-600 dark:text-red-400">{{ error }}</p>
        </div>
      </div>

      <div class="flex justify-end gap-2 border-t border-slate-100 px-4 py-2.5 dark:border-slate-800">
        <button class="btn" @click="close">Cancel</button>
        <button class="btn-primary" :disabled="busy" @click="run">{{ buttonLabel }}</button>
      </div>
    </div>
  </div>
</template>
