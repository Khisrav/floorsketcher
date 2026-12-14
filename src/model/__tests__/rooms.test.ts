import { describe, expect, it } from 'vitest'
import { allRooms, labelObstacles, labelSizes, nextRoomName, placeRoomLabel, polygonPerimeter, roomLabel, roomLabelBox } from '../rooms'
import type { Block } from '../types'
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

describe('room label placement', () => {
  const room = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }]
  const centre = { x: 2000, y: 1500 }
  const text = roomLabel('Room 1', 12e6)
  const box = roomLabelBox(text, labelSizes(text.name, text.area, room))
  const rect = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
  const overlaps = (at: { x: number; y: number }, r: { x: number; y: number }[]) =>
    at.x + box.w / 2 > r[0].x && at.x - box.w / 2 < r[2].x && at.y + box.bottom > r[0].y && at.y + box.top < r[2].y

  it('stays in the centre when nothing is in the way', () => {
    expect(placeRoomLabel(room, centre, box, [rect(100, 100, 600, 600)])).toEqual({ at: centre, clear: true })
  })

  it('moves off furniture standing in the middle, staying inside the room', () => {
    const bed = rect(1200, 800, 2800, 2200)
    const p = placeRoomLabel(room, centre, box, [bed])
    expect(p.clear).toBe(true)
    expect(overlaps(p.at, bed)).toBe(false)
    expect(p.at.x - box.w / 2).toBeGreaterThan(0)
    expect(p.at.x + box.w / 2).toBeLessThan(4000)
    expect(p.at.y + box.top).toBeGreaterThan(0)
    expect(p.at.y + box.bottom).toBeLessThan(3000)
  })

  it('reports a room too full to fit the label', () => {
    expect(placeRoomLabel(room, centre, box, [rect(0, 0, 4000, 3000)]).clear).toBe(false)
  })

  it('obstacles: furniture only when shown, never rugs; columns always', () => {
    const b = (id: string, kind: Block['kind']): Block => ({ id, kind, x: 0, y: 0, width: 500, depth: 500, rotation: 0, mirrored: false })
    const blocks = { s: b('s', 'sofa'), r: b('r', 'rug'), c: b('c', 'column') }
    expect(labelObstacles(blocks, true)).toHaveLength(2)
    expect(labelObstacles(blocks, false)).toHaveLength(1)
  })
})

describe('room label placement with a wall margin', () => {
  it('a moved label keeps off the room-face dimension band when it can', () => {
    const room = [{ x: 0, y: 0 }, { x: 7000, y: 0 }, { x: 7000, y: 5000 }, { x: 0, y: 5000 }]
    const text = roomLabel('Room 1', 35e6)
    const box = roomLabelBox(text, labelSizes(text.name, text.area, room))
    // free bands beside the bed: 2000 wide left / right, 1500 high above / below
    const bed = [{ x: 2000, y: 1500 }, { x: 5000, y: 1500 }, { x: 5000, y: 3500 }, { x: 2000, y: 3500 }]
    const p = placeRoomLabel(room, { x: 3500, y: 2500 }, box, [bed], 650)
    expect(p.clear).toBe(true)
    const [x0, x1, y0, y1] = [p.at.x - box.w / 2, p.at.x + box.w / 2, p.at.y + box.top, p.at.y + box.bottom]
    for (const [v, lo, hi] of [[x0, 650, 6350], [x1, 650, 6350], [y0, 650, 4350], [y1, 650, 4350]]) {
      expect(v).toBeGreaterThanOrEqual(lo - 1)
      expect(v).toBeLessThanOrEqual(hi + 1)
    }
  })
})
