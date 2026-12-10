import type { AutoDimLayers, BlockKind, FloorDocument, LayerId, Opening } from './types'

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

export const DOOR_HEIGHT = 2100
export const WINDOW_HEIGHT = 1500
export const WINDOW_SILL = 850
export const CEILING_HEIGHT = 2700

export const openingHeight = (o: Pick<Opening, 'kind' | 'height'>) => o.height ?? (o.kind === 'door' ? DOOR_HEIGHT : WINDOW_HEIGHT)
export const openingSill = (o: Pick<Opening, 'sill'>) => o.sill ?? WINDOW_SILL

export const AUTO_DIM_LAYERS: { id: keyof AutoDimLayers; label: string }[] = [
  { id: 'overall', label: 'Overall sizes' },
  { id: 'exterior', label: 'Outer wall faces' },
  { id: 'interior', label: 'Room wall faces' },
  { id: 'openings', label: 'Door & window heights' },
  { id: 'heights', label: 'Ceiling heights' },
  { id: 'thickness', label: 'Wall thickness' },
  { id: 'furniture', label: 'Furniture sizes' },
]

export function defaultAutoDimLayers(): AutoDimLayers {
  return { overall: true, exterior: true, interior: true, openings: true, heights: true, thickness: true, furniture: true }
}

export function createEmptyDoc(name = 'Untitled plan'): FloorDocument {
  return {
    version: 1,
    name,
    settings: {
      units: 'mm',
      defaultWallThickness: 300,
      defaultWallType: 'exterior',
      autoDimensions: true,
      autoDimLayers: defaultAutoDimLayers(),
      hiddenAutoDims: [],
      ceilingHeight: CEILING_HEIGHT,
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
