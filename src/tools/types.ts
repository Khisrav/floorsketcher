import type { SelRef, Vec2 } from '../model/types'
import type { SheetId } from '../model/sheets'
import type { SnapResult } from '../geometry/snap'
import type { DocumentStore } from '../stores/document'
import type { ViewStore } from '../stores/view'
import type { useSelectionStore } from '../stores/selection'
import type { useToolStore } from '../stores/tool'

export type ToolId =
  | 'select'
  | 'wall'
  | 'room-rect'
  | 'parapet'
  | 'partition'
  | 'demolish'
  | 'zone'
  | 'column'
  | 'beam'
  | 'stairs'
  | 'floor-hole'
  | 'box'
  | 'room-poly'
  | 'door'
  | 'window'
  | 'niche'
  | 'dimension'
  | 'text'
  | 'measure'
  | 'pan'
  | 'block'
  | 'underlay-calibrate'
  | 'underlay-move'

export interface ToolPointer {
  world: Vec2
  screen: Vec2
  button: number
  shift: boolean
  alt: boolean
  /** ctrl or cmd */
  mod: boolean
  /** Number of clicks (2 = double-click) */
  detail: number
  raw: PointerEvent
}

export interface SnapRequest {
  from?: Vec2 | null
  /** Force angle lock regardless of Shift. */
  angleLock?: boolean
  excludeNodes?: Set<string>
  excludeWalls?: Set<string>
  /** Disable object snaps (grid/angle only). */
  gridOnly?: boolean
  /** Extra tracking-guide sources (e.g. earlier points of a polygon being drawn). */
  trackPoints?: Vec2[]
}

export interface ToolContext {
  doc: DocumentStore
  view: ViewStore
  sel: ReturnType<typeof useSelectionStore>
  tools: ReturnType<typeof useToolStore>
  /** Snap a world point using the current snap settings; updates the status bar + indicator. */
  snap(p: Vec2, req?: SnapRequest): SnapResult
  /** Top-most selectable entity under a world point (respects layer visibility/lock). */
  hitTest(p: Vec2, opts?: { kinds?: SelRef['kind'][] }): SelRef | null
  /** Switch tool. */
  setTool(id: ToolId): void
}

export interface ToolInstance {
  cursor?: string
  onPointerDown?(e: ToolPointer): void
  onPointerMove?(e: ToolPointer): void
  onPointerUp?(e: ToolPointer): void
  /** Return true if the key was handled (prevents global shortcuts). */
  onKeyDown?(e: KeyboardEvent): boolean
  /** Whether typed digits should go to the dynamic-input buffer right now. */
  acceptsNumeric?(): boolean
  /** Called on Enter with the parsed length in mm (and the raw string). */
  onNumericInput?(mm: number, raw: string): void
  /** Escape: cancel the current operation. Return false if nothing was in progress. */
  onCancel?(): boolean
  /** Enter with empty buffer (e.g. finish polyline). */
  onConfirm?(): void
  /** Space tapped (pressed and released without panning): flip a door, turn an item (spec 15.2). */
  onSpaceTap?(): boolean
  activate?(): void
  deactivate?(): void
}

export interface ToolDef {
  id: ToolId
  label: string
  /** Default key chord (e.g. 'W', 'Shift+R'); the command registry may rebind it. */
  shortcut?: string
  /** SVG path data for a 24×24 stroke icon. */
  icon: string
  /** Hidden from the left toolbar (e.g. block placement is started from the library). */
  hidden?: boolean
  /** Sheets whose toolbar shows this tool (unset = every sheet). Picking it elsewhere opens the first one. */
  sheets?: SheetId[]
  hint?: string
  create(ctx: ToolContext): ToolInstance
}

// ---- Overlay: transient graphics drawn by tools (world coords unless noted) ----

export interface OverlayLine {
  a: Vec2
  b: Vec2
  kind?: 'guide' | 'preview' | 'measure' | 'accent'
}
export interface OverlayPoly {
  points: Vec2[]
  kind?: 'preview' | 'wall' | 'selection' | 'ghost'
  closed?: boolean
}
export interface OverlayLabel {
  at: Vec2
  text: string
  /** Screen-pixel offset from `at`. */
  dx?: number
  dy?: number
  kind?: 'default' | 'accent' | 'input'
}
export interface OverlayArc {
  center: Vec2
  radius: number
  start: number // radians
  end: number
}

export interface Overlay {
  lines?: OverlayLine[]
  polys?: OverlayPoly[]
  labels?: OverlayLabel[]
  arcs?: OverlayArc[]
  /** Selection box in world coords; `crossing` = right-to-left (dashed, selects touched). */
  box?: { a: Vec2; b: Vec2; crossing: boolean } | null
  /** Small screen-size point markers (e.g. polyline vertices). */
  points?: Vec2[]
}
