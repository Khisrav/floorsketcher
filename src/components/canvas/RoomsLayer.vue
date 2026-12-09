<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { useSelectionStore } from '../../stores/selection'
import { allRooms, labelSizes, roomLabel } from '../../model/rooms'

const doc = useDocumentStore()
const sel = useSelectionStore()

const rooms = computed(() =>
  allRooms(doc).map((r) => {
    const label = roomLabel(r.name, r.area)
    return {
      key: r.ref.kind + ':' + r.ref.id,
      kind: r.ref.kind,
      id: r.ref.id,
      d: 'M' + r.polygon.map((p) => `${p.x} ${p.y}`).join('L') + 'Z',
      name: label.name,
      area: label.area,
      at: r.labelAt,
      size: labelSizes(label.name, label.area, r.polygon),
    }
  }),
)

const hoverKey = computed(() => {
  const h = sel.hover
  return h && (h.kind === 'rooms' || h.kind === 'autoRoom') ? h.kind + ':' + h.id : ''
})
</script>

<template>
  <g class="rooms">
    <g v-for="r in rooms" :key="r.key">
      <path :d="r.d" :fill="hoverKey === r.key ? 'var(--room-fill-hover)' : 'var(--room-fill)'" stroke="none" />
      <text
        :x="r.at.x"
        :y="r.at.y"
        text-anchor="middle"
        fill="var(--room-text)"
        :font-size="r.size.name"
        font-weight="700"
        class="pointer-events-none"
      >
        <tspan :x="r.at.x" :dy="-r.size.name * 0.15">{{ r.name }}</tspan>
        <tspan :x="r.at.x" :dy="r.size.name * 0.15 + r.size.area * 1.05" :font-size="r.size.area" font-weight="400" opacity="0.8">{{ r.area }}</tspan>
      </text>
    </g>
  </g>
</template>
