// Placed room labels (text, size, position clear of furniture), shared by the canvas labels and the
// in-place room name editor. One computed for the whole app, created on first use.
import { autoDimLayersFor } from '../model/defaults'
import { computed, effectScope, type ComputedRef } from 'vue'
import { useDocumentStore } from '../stores/document'
import { ROOM_LABEL_MARGIN, allRooms, labelObstacles, labelSizes, placeRoomLabel, roomLabel, numberedName, roomLabelBox } from '../model/rooms'
import type { RoomType, Vec2 } from '../model/types'

export interface PlacedRoomLabel {
  key: string
  kind: 'rooms' | 'autoRoom'
  id: string
  type: RoomType
  polygon: Vec2[]
  name: string
  area: string
  height: string
  at: Vec2
  /** False when furniture still covers the label (it is then drawn with a halo). */
  clear: boolean
  size: { name: number; area: number }
}

let shared: ComputedRef<PlacedRoomLabel[]> | null = null

export function useRoomLabels(): ComputedRef<PlacedRoomLabel[]> {
  if (shared) return shared
  const doc = useDocumentStore()
  shared = effectScope(true).run(() =>
    computed(() => {
      const s = doc.settings
      const showH = s.autoDimensions && autoDimLayersFor(s, doc.sheet).heights
      const obstacles = labelObstacles(doc.blocks, doc.layers.furniture.visible)
      // room-face dimensions run ~350 mm inside the walls: a moved label keeps clear of them
      const margin = s.autoDimensions && s.autoDimLayers.interior && doc.layers.annotations.visible ? ROOM_LABEL_MARGIN : 0
      return allRooms(doc).map((r) => {
        const label = roomLabel(numberedName(r), r.area, showH ? { value: r.height, units: s.units } : undefined, { value: r.floorLevel, units: s.units })
        const size = labelSizes(label.name, label.area, r.polygon, label.height)
        // keep the label off the furniture; if the room is too full for that it is drawn with a halo
        const place = placeRoomLabel(r.polygon, r.labelAt, roomLabelBox(label, size), obstacles, margin)
        return {
          key: r.ref.kind + ':' + r.ref.id,
          kind: r.ref.kind as 'rooms' | 'autoRoom',
          id: r.ref.id,
          type: r.type,
          polygon: r.polygon,
          name: label.name,
          area: label.area,
          height: label.height,
          at: place.at,
          clear: place.clear,
          size,
        }
      })
    }),
  )!
  return shared
}
