<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useToolStore } from '../stores/tool'
import { commandKeys, useCommands, type Command } from '../commands'
import { formatChord } from '../keys'

const tools = useToolStore()
const query = ref('')
const index = ref(0)
const input = ref<HTMLInputElement>()
let commands: Command[] = []

watch(
  () => tools.paletteOpen,
  async (open) => {
    if (!open) return
    commands = useCommands()
    query.value = ''
    index.value = 0
    await nextTick()
    input.value?.focus()
  },
)

/** Fuzzy subsequence match with a simple score (contiguous + word-start bonuses). */
function score(text: string, q: string): number {
  if (!q) return 1
  const t = text.toLowerCase()
  let ti = 0
  let s = 0
  let streak = 0
  for (const ch of q.toLowerCase()) {
    const found = t.indexOf(ch, ti)
    if (found < 0) return 0
    streak = found === ti ? streak + 1 : 0
    s += 1 + streak * 2 + (found === 0 || t[found - 1] === ' ' ? 3 : 0)
    ti = found + 1
  }
  return s
}

const results = computed(() =>
  commands
    .filter((c) => !c.hidden && c.enabled?.() !== false)
    .map((c) => ({ c, s: score(c.title + ' ' + c.group, query.value) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 12)
    .map((x) => x.c),
)
watch(query, () => (index.value = 0))

function run(c: Command | undefined) {
  if (!c) return
  tools.paletteOpen = false
  c.run()
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    index.value = Math.min(results.value.length - 1, index.value + 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    index.value = Math.max(0, index.value - 1)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    run(results.value[index.value])
  } else if (e.key === 'Escape') {
    e.preventDefault()
    tools.paletteOpen = false
  }
}
</script>

<template>
  <div
    v-if="tools.paletteOpen"
    class="fixed inset-0 z-[100] flex items-start justify-center bg-slate-900/20 pt-[14vh] backdrop-blur-[1px] dark:bg-black/40"
    @pointerdown.self="tools.paletteOpen = false"
  >
    <div
      class="w-[560px] max-w-[92vw] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      role="dialog"
      aria-label="Command palette"
    >
      <input
        ref="input"
        v-model="query"
        class="h-12 w-full border-b border-slate-100 bg-transparent px-4 text-[14px] outline-none dark:border-slate-800"
        placeholder="Type a command…"
        @keydown="onKey"
      />
      <ul class="max-h-[50vh] overflow-y-auto p-1.5">
        <li
          v-for="(c, i) in results"
          :key="c.id"
          class="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2"
          :class="i === index ? 'bg-sky-50 text-sky-900 dark:bg-sky-500/15 dark:text-sky-100' : ''"
          @mouseenter="index = i"
          @click="run(c)"
        >
          <span>
            <span class="mr-2 text-[11px] text-slate-400">{{ c.group }}</span>{{ c.title }}
          </span>
          <span class="flex gap-1">
            <span v-for="k in commandKeys(c)" :key="k" class="kbd">{{ formatChord(k) }}</span>
            <span v-if="c.hint && !commandKeys(c).length" class="kbd">{{ c.hint }}</span>
          </span>
        </li>
        <li v-if="!results.length" class="px-3 py-6 text-center text-slate-400">No matching commands</li>
      </ul>
    </div>
  </div>
</template>
