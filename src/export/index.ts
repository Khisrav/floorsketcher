// Registers the export actions (they open the export dialog).
import { exportActions } from '../commands'
import { openExport } from './state'

const ACTIONS = [
  { id: 'png', title: 'Export PNG…', format: 'png' },
  { id: 'svg', title: 'Export SVG…', format: 'svg' },
  { id: 'pdf', title: 'Print / PDF…', format: 'pdf' },
  { id: 'dxf', title: 'Export DXF…', format: 'dxf' },
] as const

for (const a of ACTIONS) {
  if (!exportActions.some((x) => x.id === a.id)) exportActions.push({ id: a.id, title: a.title, run: () => openExport(a.format) })
}

export { renderPlanSvg } from './plan-svg'
