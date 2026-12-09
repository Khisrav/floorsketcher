import type { BlockKind, FloorDocument, LayerId } from './types'

export const LAYERS: { id: LayerId; label: string }[] = [
  { id: 'walls', label: 'Walls & rooms' },
  { id: 'openings', label: 'Doors & windows' },
  { id: 'furniture', label: 'Furniture' },
  { id: 'annotations', label: 'Annotations' },
]

export const WALL_THICKNESS: Record<'exterior' | 'interior' | 'partition', number> = {
  exterior: 300,
  interior: 150,
  partition: 100,
}

export const BLOCK_DEFAULTS: Record<BlockKind, { width: number; depth: number; label: string }> = {
  bed: { width: 1600, depth: 2000, label: 'Bed' },
  sofa: { width: 2000, depth: 900, label: 'Sofa' },
  table: { width: 1600, depth: 900, label: 'Table' },
  toilet: { width: 380, depth: 650, label: 'Toilet' },
  sink: { width: 600, depth: 450, label: 'Sink' },
  bath: { width: 1700, depth: 750, label: 'Bath' },
  stove: { width: 600, depth: 600, label: 'Stove' },
}

export function createEmptyDoc(name = 'Untitled plan'): FloorDocument {
  return {
    version: 1,
    name,
    settings: {
      units: 'mm',
      defaultWallThickness: 300,
      defaultWallType: 'exterior',
      autoDimensions: false,
    },
    layers: {
      walls: { visible: true, locked: false },
      openings: { visible: true, locked: false },
      furniture: { visible: true, locked: false },
      annotations: { visible: true, locked: false },
    },
    nodes: {},
    walls: {},
    rooms: {},
    roomMeta: {},
    openings: {},
    dimensions: {},
    texts: {},
    blocks: {},
  }
}
