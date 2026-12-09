<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import TopBar from './components/TopBar.vue'
import LeftToolbar from './components/LeftToolbar.vue'
import RightPanel from './components/RightPanel.vue'
import StatusBar from './components/StatusBar.vue'
import CommandPalette from './components/CommandPalette.vue'
import ExportDialog from './export/ExportDialog.vue'
import CanvasView from './components/canvas/CanvasView.vue'
import { useProjectPersistence } from './persistence/project'
import { useKeyboard } from './composables/useKeyboard'
import './export' // registers export actions

const persist = useProjectPersistence()
const kb = useKeyboard()

onMounted(() => {
  void persist.restore()
  window.addEventListener('keydown', kb.onKeyDown)
  window.addEventListener('keyup', kb.onKeyUp)
  window.addEventListener('blur', kb.onBlur)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', kb.onKeyDown)
  window.removeEventListener('keyup', kb.onKeyUp)
  window.removeEventListener('blur', kb.onBlur)
})
</script>

<template>
  <div class="grid h-full grid-cols-[auto_1fr_auto] grid-rows-[auto_1fr_auto]">
    <TopBar class="col-span-3" />
    <LeftToolbar />
    <main class="relative min-h-0 min-w-0 overflow-hidden">
      <CanvasView />
    </main>
    <RightPanel />
    <StatusBar class="col-span-3" />
    <CommandPalette />
    <ExportDialog />
  </div>
</template>
