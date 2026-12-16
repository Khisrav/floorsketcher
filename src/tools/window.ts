import type { ToolDef } from './types'
import { createOpeningTool } from './door'

export const windowTool: ToolDef = {
  id: 'window',
  label: 'Window',
  shortcut: 'N',
  sheets: ['base', 'partitions'],
  icon: 'M3 9h18v6H3zM3 12h18',
  hint: 'Click a wall to place a window · type width + Enter · Esc to finish',
  create: (ctx) => createOpeningTool(ctx, 'window'),
}
