<script setup lang="ts">
import { computed } from 'vue'
import { useSelectionStore } from '../../stores/selection'
import { useToolStore } from '../../stores/tool'
import { useRoomLabels } from '../../composables/roomLabels'

/** fills: room fills (under the walls); labels: names / areas (above furniture). */
const props = defineProps<{ part: 'fills' | 'labels' }>()

const sel = useSelectionStore()
const tools = useToolStore()
const labels = useRoomLabels()

const rooms = computed(() =>
  labels.value.map((r) => ({ ...r, d: 'M' + r.polygon.map((p) => `${p.x} ${p.y}`).join('L') + 'Z' })),
)
/** The room being renamed in place: its name is hidden under the editor. */
const editing = computed(() => (tools.roomEdit ? tools.roomEdit.kind + ':' + tools.roomEdit.id : ''))

const hoverKey = computed(() => {
  const h = sel.hover
  return h && (h.kind === 'rooms' || h.kind === 'autoRoom') ? h.kind + ':' + h.id : ''
})
</script>

<template>
  <g class="rooms">
    <g v-for="r in rooms" :key="r.key">
      <template v-if="props.part === 'fills'">
        <path
          v-if="r.type === 'zone'"
          :d="r.d"
          :fill="hoverKey === r.key ? 'var(--room-fill-hover)' : 'transparent'"
          stroke="var(--room-text)"
          stroke-width="1"
          stroke-dasharray="8 4 2 4"
          opacity="0.7"
          vector-effect="non-scaling-stroke"
        />
        <path
          v-else
          :d="r.d"
          :fill="hoverKey === r.key ? 'var(--room-fill-hover)' : r.type === 'balcony' || r.type === 'loggia' ? 'var(--room-fill-balcony)' : 'var(--room-fill)'"
          stroke="none"
        />
      </template>
      <text
        v-else
        :x="r.at.x"
        :y="r.at.y"
        text-anchor="middle"
        fill="var(--room-text)"
        :font-size="r.size.name"
        font-weight="700"
        :stroke="r.clear ? undefined : 'var(--canvas-bg)'"
        :stroke-width="r.clear ? undefined : r.size.area * 0.3"
        stroke-linejoin="round"
        paint-order="stroke"
        class="pointer-events-none"
      >
        <tspan :x="r.at.x" :dy="-r.size.name * 0.15" :opacity="editing === r.key ? 0 : undefined">{{ r.name }}</tspan>
        <tspan :x="r.at.x" :dy="r.size.name * 0.15 + r.size.area * 1.05" :font-size="r.size.area" font-weight="400" opacity="0.8">{{ r.area }}</tspan>
        <tspan v-if="r.height" :x="r.at.x" :dy="r.size.area * 1.15" :font-size="r.size.area" font-weight="400" opacity="0.8">{{ r.height }}</tspan>
      </text>
    </g>
  </g>
</template>
