import type { ToolContext, ToolDef, ToolInstance, ToolPointer } from './types'
import type { Block, Vec2 } from '../model/types'
import { BLOCK_DEFAULTS } from '../model/defaults'
import { blockCorners } from '../model/blocks'
import { newId } from '../model/ids'
import { pathOfWall, pathTangent } from '../geometry/arc'
import { hitWallSegment } from '../geometry/walls'

const WALL_SNAP = 600

/**
 * Furniture tool: ghost follows the snapped cursor; near a wall (<= 600 mm) the block rotates so its
 * back faces the wall and sits flush on the wall face. `[` `]` rotate by 15°, Tab by 90°. Alt = no wall snap.
 */
export const blockTool: ToolDef = {
  hidden: true,
  id: 'block',
  label: 'Furniture',
  shortcut: undefined,
  icon: 'M4 10h16v8H4zM6 10V7h12v3',
  hint: 'Click to place furniture · [ ] rotate 15° · Tab rotate 90° · Alt = ignore walls · Esc to stop',
  create(ctx: ToolContext): ToolInstance {
    let rot = 0
    let cursor: Vec2 | null = null
    let alt = false

    function place(world: Vec2): Pick<Block, 'x' | 'y' | 'rotation'> {
      const size = BLOCK_DEFAULTS[ctx.tools.blockKind]
      if (!alt) {
        const hit = hitWallSegment(ctx.doc.graph, world, WALL_SNAP)
        if (hit) {
          const w = ctx.doc.walls[hit.wallId]!
          // against the wall's tangent at the hit (its direction on a straight wall)
          const path = pathOfWall(ctx.doc.graph, w)!
          const tan = pathTangent(path, hit.along / path.length)
          const ux = tan.x
          const uy = tan.y
          let nx = -uy
          let ny = ux
          if ((world.x - hit.point.x) * nx + (world.y - hit.point.y) * ny < 0) {
            nx = -nx
            ny = -ny
          }
          const off = w.thickness / 2 + size.depth / 2
          const r = (Math.atan2(-nx, ny) * 180) / Math.PI
          return { x: hit.point.x + nx * off, y: hit.point.y + ny * off, rotation: Math.round(r * 1000) / 1000 }
        }
      }
      const p = ctx.snap(world, { gridOnly: true }).point
      return { x: p.x, y: p.y, rotation: rot }
    }

    function draw() {
      if (!cursor) return
      const size = BLOCK_DEFAULTS[ctx.tools.blockKind]
      const pl = place(cursor)
      const c = blockCorners({ ...pl, width: size.width, depth: size.depth })
      ctx.tools.setOverlay({
        polys: [{ points: c, kind: 'ghost', closed: true }],
        lines: [{ a: c[0]!, b: c[1]!, kind: 'accent' }],
      })
    }

    return {
      cursor: 'crosshair',
      onPointerMove(e: ToolPointer) {
        cursor = e.world
        alt = e.alt
        draw()
      },
      onPointerDown(e: ToolPointer) {
        if (e.button !== 0) return
        alt = e.alt
        const kind = ctx.tools.blockKind
        const size = BLOCK_DEFAULTS[kind]
        const pl = place(e.world)
        const id = newId('b')
        ctx.doc.transact('Add furniture', (tx) =>
          tx.set('blocks', id, { id, kind, ...pl, width: size.width, depth: size.depth, mirrored: false }),
        )
      },
      onKeyDown(e: KeyboardEvent) {
        if (e.ctrlKey || e.metaKey) return false
        let d = 0
        if (e.key === '[') d = -15
        else if (e.key === ']') d = 15
        else if (e.key === 'Tab') d = e.shiftKey ? -90 : 90
        else return false
        rot = (((rot + d) % 360) + 360) % 360
        e.preventDefault()
        draw()
        return true
      },
      onCancel() {
        // nothing in progress: let the engine switch back to the select tool
        ctx.tools.clearOverlay()
        return false
      },
      deactivate() {
        ctx.tools.clearOverlay()
      },
    }
  },
}
