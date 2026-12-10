<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from './Icon.vue'
import { ICONS } from './icons'
import { useToolStore } from '../stores/tool'
import { useToolEngine } from '../tools/engine'
import { BLOCK_DEFAULTS, isStructural } from '../model/defaults'
import { blockSymbol } from '../model/blocks'
import type { BlockKind } from '../model/types'

const tools = useToolStore()
const engine = useToolEngine()
const open = ref(false)
const root = ref<HTMLElement | null>(null)

const items = (Object.keys(BLOCK_DEFAULTS) as BlockKind[]).map((kind) => {
  const { width, depth, label } = BLOCK_DEFAULTS[kind]
  const pad = Math.max(width, depth) * 0.04
  return {
    kind,
    label,
    viewBox: `${-width / 2 - pad} ${-depth / 2 - pad} ${width + 2 * pad} ${depth + 2 * pad}`,
    paths: blockSymbol(kind, width, depth),
  }
})
const sections = [
  { title: 'Furniture', items: items.filter((i) => !isStructural(i)) },
  { title: 'Structure', items: items.filter((i) => isStructural(i)) },
]

function pick(kind: BlockKind) {
  tools.blockKind = kind
  engine.setTool('block')
  open.value = false
}
function onDown(e: PointerEvent) {
  if (root.value && !root.value.contains(e.target as Node)) open.value = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    open.value = false
    e.stopPropagation()
  }
}
watch(open, (o) => {
  if (o) {
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
  } else {
    document.removeEventListener('pointerdown', onDown, true)
    window.removeEventListener('keydown', onKey, true)
  }
})
onMounted(() => void 0)
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDown, true)
  window.removeEventListener('keydown', onKey, true)
})
</script>

<template>
  <div ref="root" class="relative">
    <button
      class="inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors"
      :class="
        tools.active === 'block' || open
          ? 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
      "
      title="Furniture library"
      aria-label="Furniture library"
      :aria-pressed="tools.active === 'block'"
      :aria-expanded="open"
      @click="open = !open"
    >
      <Icon :d="ICONS.sofa" />
    </button>
    <div
      v-if="open"
      class="absolute bottom-0 left-12 z-50 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900"
      role="dialog"
      aria-label="Furniture library"
    >
      <template v-for="sec in sections" :key="sec.title">
      <div class="panel-title">{{ sec.title }}</div>
      <div class="grid grid-cols-3 gap-1.5">
        <button
          v-for="it in sec.items"
          :key="it.kind"
          class="flex flex-col items-center gap-1 rounded-md border p-1.5 text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          :class="tools.active === 'block' && tools.blockKind === it.kind ? 'border-sky-400' : 'border-transparent'"
          @click="pick(it.kind)"
        >
          <svg :viewBox="it.viewBox" class="h-12 w-full" style="color: var(--furniture)" fill="none" stroke="currentColor" stroke-linejoin="round">
            <path
              v-for="(p, i) in it.paths"
              :key="i"
              :d="p.d"
              :fill="p.fill === 'stroke' ? 'currentColor' : 'none'"
              stroke-width="1.25"
              vector-effect="non-scaling-stroke"
            />
          </svg>
          {{ it.label }}
        </button>
      </div>
      </template>
    </div>
  </div>
</template>
