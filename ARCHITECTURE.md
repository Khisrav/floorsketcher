# FloorSketch architecture

Browser-only 2D floor-plan editor. Vue 3 + Vite + TypeScript + Pinia + Tailwind v4. Rendering is plain SVG
driven by Vue. No backend, no runtime network requests. maker.js is used only for DXF export.

## Conventions

- **Units:** world coordinates are millimetres. World is **y-down** (same as screen). UI shows Y upward
  (negate y for display) and angles math-style (counter-clockwise, 0° = +x).
- `perp(d) = {x:-d.y, y:d.x}` defines the "left" side of a direction.
- Entities are **immutable** plain objects stored in shallow-reactive records. Never mutate an entity;
  write a new object through a transaction.

## Model (`src/model`)

- `types.ts` — `FloorDocument` and entity types (WallNode, Wall, Room, RoomMeta, Opening, Dimension, TextNote, Block),
  `SelRef` (`{kind, id}`; auto-detected rooms use kind `autoRoom` with the face key as id), `LAYER_OF`.
- Walls form a graph: `Wall {a, b}` reference `WallNode` ids. Connected walls share nodes, so moving a node moves
  every wall attached to it. T-junctions/crossings split walls so walls only meet at nodes.
- `ops.ts` — graph edits on a transaction: `addWall`, `splitWall`, `deleteWall`, `mergeNodes`, `healNode`, ...
- `edit.ts` — selection-level edits (delete, move, rotate, mirror, copy...).
- `openings.ts` — `openingFrame()` (geometry of an opening on its wall), `offsetAlongWall`, `sideOfWall`.
- `dimensions.ts` — `dimensionGeometry()` (lines, ticks, labels of a possibly chained dimension).
- `units.ts` — `formatLength`, `formatArea`, `parseLength` (accepts "2.4m", "2400+150").
- `autodims.ts` — automatic dimensions and tags, derived on every change and never stored (`doc.autoAnnotations`):
  overall + axis chains on all four sides, outer-face and room-face chains split at openings, window reveals,
  opening height / wall thickness / furniture size tags, and furniture-to-wall clearance for the selection.
  Ids start with `auto-` and are stable, so single dims can be hidden (`DocSettings.hiddenAutoDims`); categories
  are toggled by `DocSettings.autoDimLayers`. Auto dims are selectable as kind `autoDim` (Delete = hide).
- `defaults.ts` — `createEmptyDoc`, wall thickness presets, furniture block default sizes, layer list.

## Geometry (`src/geometry`) — pure, unit-tested

`vec.ts`, `polygon.ts`, `walls.ts` (mitered wall outlines, hit tests, crossings), `rooms.ts` (face detection),
`snap.ts` (object/grid/angle snapping). Tests live in `src/geometry/__tests__`.

## Stores (`src/stores`)

- `document` — collections (`nodes`, `walls`, `rooms`, `roomMeta`, `openings`, `dimensions`, `texts`, `blocks`),
  `name`, `settings`, `layers`; derived `outlines` (Map wallId → WallOutline) and `detectedRooms`.
  `doc.graph` is a raw (untracked, fast) `{nodes, walls}` view for geometry functions.
  **All edits go through transactions:**
  ```ts
  doc.transact('Label', (tx) => { tx.set('walls', id, wall); tx.patch('nodes', id, {x}); tx.remove(...) })
  // or for drags (live preview, one undo step):
  const tx = doc.begin('Move'); /* on move: */ tx.rollback(); tx.set(...); /* on up: */ tx.commit() // or tx.cancel()
  ```
  `tx.setMeta('settings' | 'layers' | 'name', value)` for document-level values.
- `history` — undo/redo stacks of transaction change-sets (`doc.undo()`, `doc.redo()`).
- `selection` — `items: SelRef[]`, `hover`, `set/add/toggle/clear/has`.
- `tool` — active tool id, `overlay` (transient tool graphics), `snap` indicator, `input` (dynamic-input buffer), `hint`.
- `view` — `zoom` (px per mm), `pan`, `toScreen/toWorld/px`, grid, snap settings, theme, `shiftHeld`, `spaceHeld`.

## Tools (`src/tools`)

Each tool is its own module exporting a `ToolDef` (`types.ts`) whose `create(ctx)` returns pointer
down/move/up handlers plus optional `onKeyDown`, `acceptsNumeric`/`onNumericInput` (typed lengths, routed by
`engine.ts`), `onConfirm` (Enter), `onCancel` (Esc). Holding Ctrl/Cmd while pressing on the canvas starts a temporary *quick measure* in
`engine.ts` with any tool (nothing is created; it ends when Ctrl is released). Tools draw previews by setting `ctx.tools.setOverlay({...})`
(world coords, rendered in screen space by `OverlayLayer.vue`). Use `ctx.snap(p, {from})` for snapping and
`ctx.hitTest(p)` for picking. Register tools in `registry.ts`.

## Canvas (`src/components/canvas`)

`CanvasView.vue` owns pointer/wheel input and stacks layers. World layers (inside a `matrix(zoom,…)` group, use
`vector-effect="non-scaling-stroke"` for hairlines): Rooms → Walls → Openings → Blocks → Annotations → Selection.
Screen-space layers: Grid (below), Handles, Overlay (above).

## Persistence

`persistence/project.ts`: debounced autosave of `doc.snapshot()` to IndexedDB (`persistence/idb.ts`), restore on
start, JSON project file import/export.
