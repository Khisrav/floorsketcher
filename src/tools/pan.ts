import type { ToolDef } from './types'

/** Pan tool: drag to move the view. (Space+drag and middle mouse pan in any tool.) */
export const panTool: ToolDef = {
  id: 'pan',
  label: 'Pan',
  shortcut: 'h',
  icon: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3',
  hint: 'Drag to pan · wheel to zoom',
  create(ctx) {
    let last: { x: number; y: number } | null = null
    return {
      cursor: 'grab',
      onPointerDown(e) {
        last = e.screen
      },
      onPointerMove(e) {
        if (!last) return
        ctx.view.panBy(e.screen.x - last.x, e.screen.y - last.y)
        last = e.screen
      },
      onPointerUp() {
        last = null
      },
    }
  },
}
