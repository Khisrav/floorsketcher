<script setup lang="ts">
import { computed } from 'vue'
import { useViewStore } from '../../stores/view'

const view = useViewStore()

const minorPx = computed(() => view.grid.minor * view.zoom)
const majorPx = computed(() => view.grid.major * view.zoom)
const ox = computed(() => view.pan.x)
const oy = computed(() => view.pan.y)
// fade minor lines in as they approach the 8px threshold → smooth adaptive transitions
const minorOpacity = computed(() => Math.min(1, Math.max(0, (minorPx.value - 8) / 16)))
</script>

<template>
  <g class="pointer-events-none">
    <defs>
      <pattern
        id="grid-minor"
        patternUnits="userSpaceOnUse"
        :width="minorPx"
        :height="minorPx"
        :x="ox"
        :y="oy"
      >
        <path :d="`M ${minorPx} 0 L 0 0 0 ${minorPx}`" fill="none" stroke="var(--grid-minor)" stroke-width="1" />
      </pattern>
      <pattern
        id="grid-major"
        patternUnits="userSpaceOnUse"
        :width="majorPx"
        :height="majorPx"
        :x="ox"
        :y="oy"
      >
        <path :d="`M ${majorPx} 0 L 0 0 0 ${majorPx}`" fill="none" stroke="var(--grid-major)" stroke-width="1" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#grid-minor)" :opacity="minorOpacity" />
    <rect width="100%" height="100%" fill="url(#grid-major)" />
    <line :x1="ox" y1="0" :x2="ox" y2="100%" stroke="var(--axis)" stroke-width="1" />
    <line x1="0" :y1="oy" x2="100%" :y2="oy" stroke="var(--axis)" stroke-width="1" />
  </g>
</template>
