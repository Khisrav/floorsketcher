<script setup lang="ts">
import { computed } from 'vue'
import Icon from './Icon.vue'
import { TOOLS } from '../tools/registry'
import { useToolStore } from '../stores/tool'
import { useToolEngine } from '../tools/engine'
import { useDocumentStore } from '../stores/document'
import BlockLibrary from './BlockLibrary.vue'
import { keyLabel } from '../commands'

const tools = useToolStore()
const engine = useToolEngine()
const doc = useDocumentStore()
/** Only the tools of the open sheet (spec UI-1). */
const visible = computed(() => TOOLS.filter((t) => !t.hidden && (!t.sheets || t.sheets.includes(doc.sheet))))
const DIVIDE_BEFORE = new Set(['door', 'column', 'box', 'dimension', 'pan'])
</script>

<template>
  <nav
    class="flex w-12 flex-col items-center gap-0.5 border-r border-slate-200 bg-white py-2 dark:border-slate-800 dark:bg-slate-900"
    aria-label="Tools"
  >
    <template v-for="t in visible" :key="t.id">
      <div v-if="DIVIDE_BEFORE.has(t.id) && t !== visible[0]" class="my-1 h-px w-6 bg-slate-200 dark:bg-slate-700" />
      <button
        class="group relative inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors"
        :class="
          tools.active === t.id
            ? 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
        "
        :aria-label="t.label"
        :aria-pressed="tools.active === t.id"
        @click="engine.setTool(t.id)"
      >
        <Icon :d="t.icon" />
        <span
          class="pointer-events-none absolute left-11 z-50 hidden items-center gap-2 rounded-md bg-slate-900 px-2 py-1 text-[12px] whitespace-nowrap text-white shadow-lg group-hover:flex dark:bg-slate-100 dark:text-slate-900"
        >
          {{ t.label }}
          <span v-if="keyLabel('tool.' + t.id)" class="rounded bg-white/15 px-1 font-mono text-[10px] dark:bg-black/10">{{ keyLabel('tool.' + t.id) }}</span>
        </span>
      </button>
    </template>
    <div class="my-1 h-px w-6 bg-slate-200 dark:bg-slate-700" />
    <BlockLibrary />
  </nav>
</template>
