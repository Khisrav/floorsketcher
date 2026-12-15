<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import Icon from './Icon.vue'
import { ICONS } from './icons'
import { useDocumentStore } from '../stores/document'
import { useHistoryStore } from '../stores/history'
import { useViewStore } from '../stores/view'
import { useToolStore } from '../stores/tool'
import { useProjectPersistence } from '../persistence/project'
import { exportActions, keyLabel, pickProjectFile } from '../commands'
import { SHEETS } from '../model/sheets'
import { useToolEngine } from '../tools/engine'

const doc = useDocumentStore()
const history = useHistoryStore()
const view = useViewStore()
const tools = useToolStore()
const persist = useProjectPersistence()
const engine = useToolEngine()

const menu = ref<'project' | 'export' | null>(null)
const projects = ref<{ id: string; name: string; updatedAt: number; size?: number }[]>([])
const nameDraft = ref('')
const editingName = ref(false)

async function toggle(m: 'project' | 'export') {
  menu.value = menu.value === m ? null : m
  if (menu.value === 'project') projects.value = await persist.listStored()
}
function close() {
  menu.value = null
}
function onDocClick(e: MouseEvent) {
  if (!(e.target as HTMLElement).closest('[data-menu]')) close()
}
onMounted(() => document.addEventListener('pointerdown', onDocClick))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocClick))

function startRename() {
  nameDraft.value = doc.name
  editingName.value = true
}
function commitRename() {
  editingName.value = false
  const n = nameDraft.value.trim()
  if (n && n !== doc.name) doc.transact('Rename project', (tx) => tx.setMeta('name', n))
}
async function removeProject(id: string) {
  if (id === doc.projectId) return
  if (!confirm('Delete this project from this device? This cannot be undone.')) return
  await persist.deleteStored(id)
  projects.value = await persist.listStored()
}
async function duplicateProject(id: string) {
  await persist.duplicateStored(id)
  projects.value = await persist.listStored()
}
const kb = (n?: number) => (n ? (n < 1e6 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`) : '')
const ago = (t: number) => {
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}
</script>

<template>
  <header
    class="flex h-11 items-center gap-1 border-b border-slate-200 bg-white px-2 dark:border-slate-800 dark:bg-slate-900"
  >
    <div class="flex items-center gap-2 pr-2 pl-1">
      <img src="/icon.svg" alt="" class="h-6 w-6" />
      <span class="hidden font-semibold tracking-tight sm:inline">FloorSketch</span>
    </div>
    <div class="h-5 w-px bg-slate-200 dark:bg-slate-700" />

    <!-- Project name + project menu -->
    <div class="relative flex items-center" data-menu>
      <input
        v-if="editingName"
        v-model="nameDraft"
        class="input w-56"
        autofocus
        @keydown.enter="commitRename"
        @keydown.esc="editingName = false"
        @blur="commitRename"
      />
      <button v-else class="btn max-w-64 truncate" title="Rename project" @dblclick="startRename" @click="startRename">
        {{ doc.name }}
      </button>
      <button class="btn-icon" title="Projects" @click="toggle('project')">
        <Icon :d="ICONS.chevron" :size="16" />
      </button>
      <div v-if="menu === 'project'" class="menu top-10 left-0 w-72">
        <button class="menu-item" @click="persist.newProject(); close()">New project</button>
        <button class="menu-item" @click="pickProjectFile(); close()">
          Open file… <span class="kbd">{{ keyLabel('file.open') }}</span>
        </button>
        <button class="menu-item" @click="persist.exportFile(); close()">
          Save as file (.fplan) <span class="kbd">{{ keyLabel('file.save') }}</span>
        </button>
        <div v-if="projects.length" class="mt-1 border-t border-slate-100 pt-1 dark:border-slate-800">
          <div class="px-2.5 py-1 text-[11px] font-semibold text-slate-400 uppercase">On this device</div>
          <div v-for="p in projects" :key="p.id" class="group flex items-center">
            <button
              class="menu-item flex-1"
              :class="p.id === doc.projectId && 'text-sky-600 dark:text-sky-400'"
              @click="persist.openStored(p.id); close()"
            >
              <span class="truncate">{{ p.name }}</span>
              <span class="text-[11px] whitespace-nowrap text-slate-400">{{ ago(p.updatedAt) }}<template v-if="p.size"> · {{ kb(p.size) }}</template></span>
            </button>
            <button class="btn-icon h-7 w-7 opacity-0 group-hover:opacity-100" title="Duplicate" @click="duplicateProject(p.id)">
              <Icon :d="ICONS.copy" :size="14" />
            </button>
            <button
              v-if="p.id !== doc.projectId"
              class="btn-icon h-7 w-7 opacity-0 group-hover:opacity-100"
              title="Delete from device"
              @click="removeProject(p.id)"
            >
              <Icon :d="ICONS.trash" :size="14" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="h-5 w-px bg-slate-200 dark:bg-slate-700" />
    <button class="btn-icon" :disabled="!history.canUndo" :title="`Undo ${history.undoLabel} (${keyLabel('edit.undo')})`" @click="doc.undo()">
      <Icon :d="ICONS.undo" />
    </button>
    <button class="btn-icon" :disabled="!history.canRedo" :title="`Redo ${history.redoLabel} (${keyLabel('edit.redo')})`" @click="doc.redo()">
      <Icon :d="ICONS.redo" />
    </button>

    <div class="flex-1" />
    <!-- sheets (spec 5.6): one plan seen through each stage of the renovation -->
    <nav class="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800" aria-label="Sheets" data-testid="sheet-tabs">
      <button
        v-for="(s, i) in SHEETS"
        :key="s.id"
        class="h-7 rounded-md px-2.5 text-[12px] whitespace-nowrap transition-colors"
        :class="[
          doc.sheet === s.id
            ? 'bg-white font-medium text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
            : s.pending
              ? 'cursor-not-allowed text-slate-400 dark:text-slate-500'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
        ]"
        :aria-pressed="doc.sheet === s.id"
        :aria-disabled="!!s.pending"
        :title="s.pending ? `${s.ru} — ${s.pending}` : `${s.ru} (G ${i + 1})`"
        @click="!s.pending && engine.switchSheet(s.id)"
      >
        {{ s.label }}
      </button>
    </nav>
    <div class="flex-1" />

    <button
      class="btn hidden w-56 justify-between text-slate-400 md:inline-flex dark:text-slate-500"
      @click="tools.paletteOpen = true"
    >
      <span class="flex items-center gap-2"><Icon :d="ICONS.search" :size="15" /> Commands…</span>
      <span class="kbd">Ctrl K</span>
    </button>
    <button class="btn-icon" :title="view.theme === 'dark' ? 'Light theme' : 'Dark theme'" @click="view.toggleTheme()">
      <Icon :d="view.theme === 'dark' ? ICONS.sun : ICONS.moon" />
    </button>
    <div class="relative" data-menu>
      <button class="btn-primary" @click="toggle('export')">
        <Icon :d="ICONS.download" :size="16" /> Export
      </button>
      <div v-if="menu === 'export'" class="menu top-10 right-0">
        <button v-for="a in exportActions" :key="a.id" class="menu-item" @click="a.run(); close()">{{ a.title }}</button>
        <div v-if="!exportActions.length" class="px-2.5 py-1.5 text-slate-400">No exporters yet</div>
        <div class="my-1 border-t border-slate-100 dark:border-slate-800" />
        <button class="menu-item" @click="persist.exportFile(); close()">Project file (.fplan)</button>
      </div>
    </div>
  </header>
</template>
