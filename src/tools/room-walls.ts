// Shared by the rectangle and polygon room tools (spec 6.1): build the room as joined walls from the
// faces the user drew (inside, outside or centre line), or only as a room outline.
import type { Vec2 } from '../model/types'
import type { ToolContext } from './types'
import { addWall, newWallProps } from '../model/ops'
import { newId } from '../model/ids'
import { nextRoomName } from '../model/rooms'
import { offsetPolygon } from '../geometry/polygon'

/** Wall centre lines for a room whose drawn outline is its inside faces, outside faces or centre line. */
export function roomCentreLine(face: Vec2[], thickness: number, size: 'inside' | 'outside' | 'axis'): Vec2[] {
  if (size === 'axis') return face.slice()
  return offsetPolygon(face, size === 'inside' ? thickness / 2 : -thickness / 2)
}

/** Create the room the user drew, as the room tool options say. */
export function createRoom(ctx: ToolContext, face: Vec2[]) {
  const doc = ctx.doc
  const pr = ctx.tools.roomPresets
  if (pr.walls) {
    const props = newWallProps(doc)
    const pts = roomCentreLine(face, props.thickness, pr.size)
    doc.transact('Draw room walls', (tx) => {
      for (let i = 0; i < pts.length; i++) addWall(tx, doc.graph, { point: pts[i]! }, { point: pts[(i + 1) % pts.length]! }, props, doc.openings)
    })
    return
  }
  const id = newId('r')
  const name = nextRoomName([...Object.values(doc.rooms).map((r) => r.name), ...Object.values(doc.roomMeta).map((m) => m.name)])
  doc.transact('Draw room', (tx) => tx.set('rooms', id, { id, name, points: face }))
  ctx.sel.set([{ kind: 'rooms', id }])
}
