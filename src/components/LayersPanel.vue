<script setup lang="ts">
import Icon from './Icon.vue'
import { ICONS } from './icons'
import { LAYERS } from '../model/defaults'
import { useDocumentStore } from '../stores/document'
import type { LayerId } from '../model/types'

const doc = useDocumentStore()
function toggle(id: LayerId, key: 'visible' | 'locked') {
  const cur = doc.layers[id]
  doc.transact(key === 'visible' ? 'Toggle layer visibility' : 'Toggle layer lock', (tx) =>
    tx.setMeta('layers', { ...doc.layers, [id]: { ...cur, [key]: !cur[key] } }),
  )
}
</script>

<template>
  <div>
    <div class="panel-title">Layers</div>
    <div v-for="l in LAYERS" :key="l.id" class="flex items-center gap-1 px-3 py-0.5">
      <span class="flex-1" :class="!doc.layers[l.id].visible && 'text-slate-400'">{{ l.label }}</span>
      <button class="btn-icon h-7 w-7" :title="doc.layers[l.id].visible ? 'Hide' : 'Show'" @click="toggle(l.id, 'visible')">
        <Icon :d="doc.layers[l.id].visible ? ICONS.eye : ICONS.eyeOff" :size="15" />
      </button>
      <button
        class="btn-icon h-7 w-7"
        :class="doc.layers[l.id].locked && 'text-amber-600 dark:text-amber-400'"
        :title="doc.layers[l.id].locked ? 'Unlock' : 'Lock'"
        @click="toggle(l.id, 'locked')"
      >
        <Icon :d="doc.layers[l.id].locked ? ICONS.lock : ICONS.unlock" :size="15" />
      </button>
    </div>
  </div>
</template>
