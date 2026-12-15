<script setup lang="ts">
// Furniture library: category sidebar + item grid, with a search box that looks through every
// category (names, Russian synonyms, sizes). Opened from the toolbar button or the F key.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import Icon from './Icon.vue'
import { ICONS } from './icons'
import { useToolStore } from '../stores/tool'
import { useDocumentStore } from '../stores/document'
import { useToolEngine } from '../tools/engine'
import { blockSymbol } from '../model/blocks'
import { CATALOG, CATEGORIES, categoriesOf, searchCatalog, templateOf, type CatalogItem } from '../model/catalog'
import { keyLabel } from '../commands'
import { formatLength } from '../model/units'

const tools = useToolStore()
const doc = useDocumentStore()
const engine = useToolEngine()
const root = ref<HTMLElement | null>(null)
const searchEl = ref<HTMLInputElement | null>(null)
const gridEl = ref<HTMLElement | null>(null)
const category = ref(CATEGORIES[0]!.id)
const query = ref('')

interface Tile {
  item: CatalogItem
  viewBox: string
  paths: ReturnType<typeof blockSymbol>
}
// previews never change: build them once
const tiles = new Map<string, Tile>(
  CATALOG.map((item) => {
    const { width, depth } = item
    const pad = Math.max(width, depth) * 0.04
    return [item.id, { item, viewBox: `${-width / 2 - pad} ${-depth / 2 - pad} ${width + 2 * pad} ${depth + 2 * pad}`, paths: blockSymbol(item.kind, width, depth, item.params) }]
  }),
)
const counts = Object.fromEntries(CATEGORIES.map((c) => [c.id, CATALOG.filter((i) => i.category === c.id).length]))

/** Categories of the open sheet's library (the base plan lists structure and utilities). */
const sheetCats = computed(() => {
  const own = categoriesOf(doc.sheet)
  return own.length ? own : CATEGORIES.filter((c) => c.sheet === 'furniture')
})
const libraryTitle = computed(() => (doc.sheet === 'base' ? 'Structure and utilities' : doc.sheet === 'plumbing' ? 'Plumbing library' : doc.sheet === 'partitions' ? 'Boxes' : 'Furniture library'))
const libraryKey = computed(() => keyLabel(doc.sheet === 'plumbing' ? 'tool.plumbing' : doc.sheet === 'base' ? 'tool.utilities' : 'tool.library'))
const searching = computed(() => query.value.trim().length > 0)
/** Sections shown in the grid: the chosen category, or search hits grouped by category. */
const sections = computed(() => {
  if (!searching.value) {
    const c = CATEGORIES.find((x) => x.id === category.value) ?? sheetCats.value[0]!
    return [{ id: c.id, title: c.label, tiles: CATALOG.filter((i) => i.category === c.id).map((i) => tiles.get(i.id)!) }]
  }
  // search the open sheet's categories first, then everything else
  const hits = searchCatalog(query.value)
  const order = [...sheetCats.value, ...CATEGORIES.filter((c) => !sheetCats.value.includes(c))]
  return order.map((c) => ({ id: c.id, title: c.label, tiles: hits.filter((i) => i.category === c.id).map((i) => tiles.get(i.id)!) })).filter(
    (s) => s.tiles.length,
  )
})
// a new category or query starts at the top of the grid
watch([category, query], () => gridEl.value?.scrollTo({ top: 0 }))
const firstTile = computed(() => sections.value[0]?.tiles[0])

const units = computed(() => doc.settings.units)
const size = (it: CatalogItem) => `${formatLength(it.width, units.value)} × ${formatLength(it.depth, units.value)}`
const isCurrent = (it: CatalogItem) =>
  tools.active === 'block' && tools.blockItem.kind === it.kind && tools.blockItem.name === it.name

function pick(it: CatalogItem) {
  // an item of another sheet opens that sheet (a sofa found from the base plan, say)
  const cat = CATEGORIES.find((c) => c.id === it.category)
  if (cat && !categoriesOf(doc.sheet).includes(cat)) engine.switchSheet(cat.sheet)
  tools.blockItem = templateOf(it)
  engine.setTool('block')
  tools.libraryOpen = false
}
function chooseCategory(id: string) {
  category.value = id
  query.value = ''
}
function onSearchKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && firstTile.value) {
    e.preventDefault()
    pick(firstTile.value.item)
  }
}

function onDown(e: PointerEvent) {
  if (root.value && !root.value.contains(e.target as Node)) tools.libraryOpen = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    tools.libraryOpen = false
    e.stopPropagation()
    e.preventDefault()
  }
}
function listen(on: boolean) {
  const f = on ? 'addEventListener' : 'removeEventListener'
  document[f]('pointerdown', onDown as EventListener, true)
  window[f]('keydown', onKey as EventListener, true)
}
watch(
  () => tools.libraryOpen,
  (o) => {
    listen(o)
    if (o) {
      const want = tools.libraryCategory
      tools.libraryCategory = null
      if (want) category.value = want
      else if (!sheetCats.value.some((c) => c.id === category.value)) category.value = sheetCats.value[0]!.id
    }
    if (o)
      void nextTick(() => {
        searchEl.value?.focus()
        searchEl.value?.select()
      })
  },
)
onBeforeUnmount(() => listen(false))
</script>

<template>
  <div ref="root" class="relative">
    <button
      class="group relative inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors"
      :class="
        tools.active === 'block' || tools.libraryOpen
          ? 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
      "
      :aria-label="libraryTitle"
      :aria-pressed="tools.active === 'block'"
      :aria-expanded="tools.libraryOpen"
      @click="tools.libraryOpen = !tools.libraryOpen"
    >
      <Icon :d="ICONS.sofa" />
      <span
        v-if="!tools.libraryOpen"
        class="pointer-events-none absolute left-11 z-50 hidden items-center gap-2 rounded-md bg-slate-900 px-2 py-1 text-[12px] whitespace-nowrap text-white shadow-lg group-hover:flex dark:bg-slate-100 dark:text-slate-900"
      >
        {{ libraryTitle }}
        <span v-if="libraryKey" class="rounded bg-white/15 px-1 font-mono text-[10px] dark:bg-black/10">{{ libraryKey }}</span>
      </span>
    </button>
    <div
      v-if="tools.libraryOpen"
      class="fixed top-14 left-14 z-50 flex h-[min(540px,calc(100vh-80px))] w-[620px] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
      role="dialog"
      :aria-label="libraryTitle"
    >
      <div class="flex items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-700">
        <Icon :d="ICONS.search" :size="16" class="shrink-0 text-slate-400" />
        <input
          ref="searchEl"
          v-model="query"
          type="search"
          class="min-w-0 flex-1 bg-transparent text-[13px] text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100"
          placeholder="Search: bed 160, fridge, shower, диван…"
          aria-label="Search furniture"
          @keydown="onSearchKey"
        />
        <span class="shrink-0 text-[11px] text-slate-400">{{ CATALOG.length }} items</span>
      </div>
      <div class="flex min-h-0 flex-1">
        <nav class="flex w-40 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-slate-200 p-1.5 dark:border-slate-700" aria-label="Categories">
          <button
            v-for="c in sheetCats"
            :key="c.id"
            class="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors"
            :class="
              !searching && category === c.id
                ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            "
            :aria-current="!searching && category === c.id ? 'true' : undefined"
            @click="chooseCategory(c.id)"
          >
            <Icon :d="c.icon" :size="16" class="shrink-0" />
            <span class="flex-1">{{ c.label }}</span>
            <span class="text-[10px] text-slate-400">{{ counts[c.id] }}</span>
          </button>
        </nav>
        <div ref="gridEl" class="min-w-0 flex-1 overflow-y-auto p-2">
          <p v-if="!sections.length" class="px-2 py-6 text-center text-[12px] text-slate-400">Nothing matches “{{ query }}”.</p>
          <section v-for="sec in sections" :key="sec.id" class="mb-2">
            <div class="panel-title">{{ sec.title }}</div>
            <div class="grid grid-cols-4 gap-1.5">
              <button
                v-for="t in sec.tiles"
                :key="t.item.id"
                class="flex flex-col items-center gap-0.5 rounded-md border p-1.5 text-center text-[11px] leading-tight text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                :class="[
                  isCurrent(t.item) ? 'border-sky-400' : 'border-transparent',
                  searching && t === firstTile ? 'bg-slate-50 dark:bg-slate-800/60' : '',
                ]"
                :title="`${t.item.name} — ${size(t.item)} ${units}`"
                @click="pick(t.item)"
              >
                <svg :viewBox="t.viewBox" class="mb-0.5 h-14 w-full" style="color: var(--furniture)" fill="none" stroke="currentColor" stroke-linejoin="round">
                  <path
                    v-for="(p, i) in t.paths"
                    :key="i"
                    :d="p.d"
                    :fill="p.fill === 'stroke' ? 'currentColor' : 'none'"
                    stroke-width="1.25"
                    vector-effect="non-scaling-stroke"
                  />
                </svg>
                <span>{{ t.item.name }}</span>
                <span class="text-[10px] text-slate-400">{{ size(t.item) }}</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>
