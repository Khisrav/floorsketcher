<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { useSelectionStore } from '../../stores/selection'
import { allRooms, labelSizes, roomLabel } from '../../model/rooms'

const doc = useDocumentStore()
const sel = useSelectionStore()

const rooms = computed(() => {
  const s = doc.settings
  const showH = s.autoDimensions && s.autoDimLayers.heights
  return allRooms(doc).map((r) => {
    const label = roomLabel(r.name, r.area, showH ? { value: r.height, units: s.units } : undefined, { value: r.floorLevel, units: s.units })
    return {
      type: r.type,
      key: r.ref.kind + ':' + r.ref.id,
      kind: r.ref.kind,
      id: r.ref.id,
      d: 'M' + r.polygon.map((p) => `${p.x} ${p.y}`).join('L') + 'Z',
      name: label.name,
      area: label.area,
      height: label.height,
      at: r.labelAt,
      size: labelSizes(label.name, label.area, r.polygon, label.height),
    }
  })
})

const hoverKey = computed(() => {
  const h = sel.hover
  return h && (h.kind === 'rooms' || h.kind === 'autoRoom') ? h.kind + ':' + h.id : ''
})
</script>

<template>
  <g class="rooms">
    <g v-for="r in rooms" :key="r.key">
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
        <tspan v-if="r.height" :x="r.at.x" :dy="r.size.area * 1.15" :font-size="r.size.area" font-weight="400" opacity="0.8">{{ r.height }}</tspan>
      </text>
    </g>
  </g>
</template>
