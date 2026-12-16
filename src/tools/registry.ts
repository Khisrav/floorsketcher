import type { ToolDef, ToolId } from './types'
import { selectTool } from './select'
import { parapetTool, partitionTool, wallTool, zoneTool } from './wall'
import { demolishTool } from './demolish'
import { roomRectTool } from './room-rect'
import { roomPolyTool } from './room-poly'
import { doorTool, nicheTool } from './door'
import { windowTool } from './window'
import { dimensionTool } from './dimension'
import { textTool } from './text'
import { measureTool } from './measure'
import { panTool } from './pan'
import { beamTool, blockTool, boxTool, columnTool, floorHoleTool, stairsTool } from './block'
import { underlayCalibrateTool, underlayMoveTool } from './underlay'

/** All tools in toolbar order. */
export const TOOLS: ToolDef[] = [
  selectTool,
  wallTool,
  partitionTool,
  demolishTool,
  zoneTool,
  roomRectTool,
  roomPolyTool,
  parapetTool,
  doorTool,
  windowTool,
  nicheTool,
  columnTool,
  beamTool,
  stairsTool,
  floorHoleTool,
  boxTool,
  dimensionTool,
  textTool,
  measureTool,
  panTool,
  blockTool,
  underlayCalibrateTool,
  underlayMoveTool,
]

const byId = new Map(TOOLS.map((t) => [t.id, t]))
export function toolById(id: ToolId): ToolDef {
  return byId.get(id) ?? selectTool
}

