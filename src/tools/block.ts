import type { ToolContext, ToolDef, ToolInstance, ToolPointer } from './types'
import type { Block, BlockKind, Vec2 } from '../model/types'
import { blockCorners } from '../model/blocks'
import { newId } from '../model/ids'
import { pathOfWall, pathTangent } from '../geometry/arc'
import { hitWallSegment } from '../geometry/walls'
import { BLOCK_DEFAULTS } from '../model/defaults'
import { CATALOG, templateOf } from '../model/catalog'

const WALL_SNAP = 600
/** Kinds that are not pushed against walls (floor openings, beams across a room, stairs in a void). */
const FREE_KINDS: ReadonlySet<BlockKind> = new Set(['floorHole', 'beam', 'column'])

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
  hint: 'Click to place · [ ] rotate 15° · Space or Tab rotate 90° · Alt = ignore walls · Esc to stop',
  create(ctx: ToolContext): ToolInstance {
    let rot = 0
    let cursor: Vec2 | null = null
    let alt = false

    function place(world: Vec2): Pick<Block, 'x' | 'y' | 'rotation'> {
      const size = ctx.tools.blockItem
      if (!alt && !FREE_KINDS.has(size.kind)) {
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
      const size = ctx.tools.blockItem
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
        const { kind, name, width, depth, params } = ctx.tools.blockItem
        const pl = place(e.world)
        const id = newId('b')
        // a catalogue template may preset the height (boxes) next to the kind's own params
        const { height, ...rest } = params ?? {}
        const block: Block = { id, kind, name, ...pl, width, depth, mirrored: false }
        if (typeof height === 'number') block.height = height
        if (Object.keys(rest).length) block.params = rest
        ctx.doc.transact(`Add ${name || BLOCK_DEFAULTS[kind].label}`, (tx) => tx.set('blocks', id, block))
      },
      onSpaceTap() {
        rot = (rot + 90) % 360
        draw()
        return true
      },
      onKeyDown(e: KeyboardEvent) {
        if (e.ctrlKey || e.metaKey) return false
        let d = 0
        if (e.code === 'BracketLeft') d = -15
        else if (e.code === 'BracketRight') d = 15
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

/**
 * A toolbar tool that places one catalogue item with the block tool (spec 15.2: C column, Shift+B
 * beam, S stairs, B plasterboard box). The item can be swapped in the library while it is active.
 */
function placeTool(def: Omit<ToolDef, 'create' | 'hint'> & { item: string }): ToolDef {
  return {
    ...def,
    hint: blockTool.hint,
    create(ctx) {
      const inner = blockTool.create(ctx)
      return {
        ...inner,
        activate() {
          const it = CATALOG.find((i) => i.id === def.item)
          if (it) ctx.tools.blockItem = templateOf(it)
          inner.activate?.()
        },
      }
    },
  }
}

export const columnTool = placeTool({ id: 'column', label: 'Column', shortcut: 'C', sheets: ['base'], item: 'structure/column-200', icon: 'M7 4h10v16H7zM7 4l10 16M17 4L7 20' })
export const beamTool = placeTool({ id: 'beam', label: 'Ceiling beam', shortcut: 'Shift+B', sheets: ['base'], item: 'structure/ceiling-beam-200', icon: 'M3 9h18v6H3z' })
export const stairsTool = placeTool({ id: 'stairs', label: 'Stairs', shortcut: 'S', sheets: ['base'], item: 'structure/stairs-straight-900', icon: 'M5 4h14v16H5zM5 8h14M5 12h14M5 16h14' })
export const floorHoleTool = placeTool({ id: 'floor-hole', label: 'Floor opening', sheets: ['base'], item: 'structure/floor-opening', icon: 'M4 4h16v16H4zM4 4l16 16M20 4L4 20' })
export const boxTool = placeTool({ id: 'box', label: 'Plasterboard box', shortcut: 'B', sheets: ['partitions'], item: 'boxes/plasterboard-box', icon: 'M5 5h14v14H5zM5 5l14 14' })
