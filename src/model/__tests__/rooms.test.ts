import { describe, expect, it } from 'vitest'
import { allRooms, labelSizes, nextRoomName, polygonPerimeter } from '../rooms'
import type { DetectedRoom } from '../../geometry/rooms'

const sq = (s: number) => [
  { x: 0, y: 0 },
  { x: s, y: 0 },
  { x: s, y: s },
  { x: 0, y: s },
]

describe('rooms helpers', () => {
  it('nextRoomName', () => {
    expect(nextRoomName([])).toBe('Room 1')
    expect(nextRoomName(['Room 1', 'Kitchen', 'Room 4'])).toBe('Room 5')
  })
  it('perimeter', () => expect(polygonPerimeter(sq(1000))).toBe(4000))
  it('allRooms unifies auto and manual', () => {
    const d = (key: string): DetectedRoom => ({
      key,
      nodeIds: [],
      centerPolygon: sq(3000),
      innerPolygon: sq(3000),
      area: 9e6,
      wallIds: [],
    })
    const list = allRooms({
      detectedRooms: [d('b'), d('a')],
      roomMeta: { b: { name: 'Kitchen' } },
      rooms: { r1: { id: 'r1', name: 'Hall', points: sq(2000) } },
    })
    expect(list.map((r) => r.name)).toEqual(['Kitchen', 'Room 1', 'Hall'])
    expect(list[2]!.area).toBe(4e6)
    expect(list[2]!.ref).toEqual({ kind: 'rooms', id: 'r1' })
    expect(list[0]!.ref.kind).toBe('autoRoom')
  })
  it('labelSizes shrinks for small rooms', () => {
    expect(labelSizes('Room', '9.00 m²', sq(4000)).name).toBe(250)
    expect(labelSizes('Room', '0.25 m²', sq(500)).name).toBeLessThan(250)
  })
})
