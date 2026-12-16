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
- `openings.ts` — `openingFrame()` (geometry of an opening on its wall), `offsetAlongWall`, `sideOfWall`, and
  `openingSymbol()`: the plan symbol (wall cut, lines, quarter arcs) of every door style (single, double, sliding,
  pocket, bi-fold, balcony, doorway), of windows (frame at the reveal depth, glazing, splayed reveals, sill board)
  and of niches (`kind: 'niche'`: a cut into one face, `side`, to `depth`). Shared by canvas, tools and export.
- Walls carry an optional renovation `status` ('new' / 'demolish'); walls to demolish are left out of room
  detection (`detectPlanRooms` in `geometry/rooms.ts`), so the rooms are the plan after the renovation.
  Drawing groups and hatching per group: `wallGroup` / `WALL_HATCH` in `defaults.ts`.
- Curved walls: `Wall.sagitta` (signed bulge of the arc's midpoint from the chord, + = left of a->b, capped at a
  semicircle). Arc math, paths (straight or curved) and intersections live in `geometry/arc.ts`. The join engine in
  `geometry/walls.ts` joins a curved wall along its end tangents and inserts the arc's fixed samples into its outline;
  room detection inserts the same samples into rooms (so faces meet exactly) and keeps room keys unchanged.
  Crossings, splitting (`splitWall` keeps the circle), planarize, snapping, hit tests and openings (`framePoint` /
  `frameRun` follow the arc) all go through those paths. Bend in the UI: the round knob beside a selected wall's
  middle handle (or Alt+drag the middle handle), or Curve / Radius in the wall panel. Mirroring flips the bulge.
- Columns and drywall boxes are `Block`s of kind `column` / `box` (`isStructural`): placed and edited like
  furniture, but drawn by `WallsLayer` and living on the walls layer (`blockLayer`).
- Rooms (hand-drawn, or `RoomMeta` of detected ones) have optional `height`, `type` (room / balcony / loggia /
  zone) and `floorLevel`. `quantities.ts` — `roomQuantities` (floor, ceiling, wall area net of openings,
  skirting) and `planTotals` (balconies 0.3, loggias 0.5, zones left out).
- `dimensions.ts` — `dimensionGeometry()` (lines, ticks, labels of a possibly chained dimension).
- `units.ts` — `formatLength`, `formatArea`, `parseLength` (accepts "2.4m", "2400+150").
- `autodims.ts` — automatic dimensions and tags, derived on every change and never stored (`doc.autoAnnotations`):
  overall + axis chains (bottom and right), outer-face and room-face chains split at openings, window reveals,
  opening height / wall thickness / furniture size tags, and furniture-to-wall clearance for the selection.
  A chain that repeats a parallel one (same stops along the same direction, e.g. the opposite face of a
  rectangular room) is dropped (`sameMeasure` / `dropRepeats`). `wallStartClearance` gives the wall tool's
  distances to the nearest walls before the first click.
  Ids start with `auto-` and are stable, so single dims can be hidden (`DocSettings.hiddenAutoDims`); categories
  are toggled by `DocSettings.autoDimLayers`. Auto dims are selectable as kind `autoDim` (Delete = hide).
- `blocks.ts` — `blockSymbol(kind, w, d)`: plan symbol of every furniture / fixture kind; the first path is the
  footprint (the rectangle, or the real outline of round / L-shaped items), drawn filled on canvas and in print.
- `catalog.ts` — furniture library: `CATEGORIES`, `CATALOG` (named, sized variants of the kinds; a placed block keeps
  the `name`), `searchCatalog` (every word must match the name, category, English/Russian synonyms or size).
  The block tool places `tools.blockItem`; the library panel (`BlockLibrary.vue`, F key) sets it.
- `notes.ts` — item notes (`Notable.note` on walls, rooms / room metadata, openings, blocks, dimensions): `noteOf`,
  `setNote`, `notedItems`. Project notes are the document meta value `notes`.
- `underlay.ts` — the scanned-plan underlay (document meta value `underlay`, an image data URL plus placement):
  transform, corners, `calibrateUnderlay` (scale about the first point), image import with downsampling.
  Tools `underlay-calibrate` / `underlay-move` (`tools/underlay.ts`); actions in `composables/underlay.ts`.
  Drawn first in the world group (`UnderlayLayer.vue`); never hit-tested, printed or exported.
- `defaults.ts` — `createEmptyDoc`, wall thickness presets, furniture block default sizes, layer list.

## Project (`src/model/project.ts`)

A `Project` (spec section 4, schema version 2) holds plan `variants`, each with `levels`; each `Level` holds
one `plan` (the entity collections plus its underlay), its kind, elevation and ceiling height. Project-wide:
name, notes, settings (`ProjectSettings` = `DocSettings` + currency and area factors), layers, price book,
custom items, components and `assets` (images by id, kept out of undo history). The editor works on one level
at a time: the document store keeps that level in its reactive collections and the others in `doc.variants`.
`doc.switchLevel`, `addLevel` (empty or full copy, new ids via `clonePlanWithNewIds`), `removeLevel`,
`addVariant`, `removeVariant` manage the tree. `doc.snapshot()` still returns the open level as a
single-plan `FloorDocument` (export, bounds, tests); `doc.projectSnapshot()` / `doc.loadProject()` handle the
whole project, and `doc.load(FloorDocument)` wraps a single plan into a one-level project.

Groups (`Group`, `doc.groups`) and `groupId` on entities are in the model; grouping behaviour comes in stage 3.

## Sheets (`src/model/sheets.ts`)

One plan seen through six views (spec 5.6): `doc.sheet` is the open one. `blockCategory` / `wallCategory` /
`openingCategory` sort every object into a category (base walls, demolish marks, new walls, structure,
utilities, boxes, furniture, plumbing, rooms); `MATRIX` says whether each sheet edits, shows, dims or hides
it (`refState`, `canEditOn`). Hit testing, box selection and select-all only take editable objects; the canvas
layers skip hidden ones and draw dimmed ones at `DIM_OPACITY`; double-clicking a dimmed object calls
`engine.openSheetOf`. Manual dimensions and notes carry a `sheet` (unset = every sheet). Tools list their
`sheets`; picking another sheet's tool switches to it (`engine.switchSheet`). Automatic dimension categories
are per sheet (`autoDimLayersFor`). The library lists the open sheet's catalogue categories.

New walls take their status from the sheet (`newWallProps`: new on Partitions). Structure and utilities
(columns, beams, stairs, floor openings, risers, ducts, radiators, panels) are `Block` kinds with `params`
(column/stairs `shape`, stairs `treads`/`rise`, beam `drop`), a `demolish` flag and a `deduct` switch
(`deductsFloor`, `deductsCeiling`). `stairsCalc` gives riser, tread and comfort warnings. Plan problems
(`model/problems.ts`: gaps between open wall ends, overlapping or duplicate walls, openings that do not fit) are
derived in `doc.problems`, drawn by `ProblemsLayer.vue` (with "Close gap") and listed in the side panel.
Dimension points can be attached to wall corners (`Dimension.anchors`): the transaction moves them with the
node and drops an anchor when the point is moved off it.

## Before and after the works (stage 2)

The plan exists in two versions. Before the works (`doc.graphBefore`, `doc.roomsBeforeWorks`): no new walls or
zone lines, walls to demolish still standing. After the works (`doc.roomsAfterWorks`, `doc.graphAfter`): walls to
demolish gone. `doc.view` (`ViewKey`) is the sheet as viewed: the Перегородки sheet has `doc.planView` Before /
After / Changes; `isBeforeView` / `isAfterView` choose the version, so `doc.outlines`, `doc.detectedRooms` and
the automatic dimensions follow the view. Room data is shared by both: `carryRoomNames` re-attaches names in
each version, drops a key only when it is gone from both, and lets the larger room keep its data on a merge.

Demolition (`model/demolish.ts`, tool `X`): whole walls, sections (`demolishSection` splits the wall), doors and
windows (`Opening.demolish`: the hole stays after the works) and utilities (`Block.demolish`); `restoreAll`
heals split walls. Openings placed on Перегородки into existing walls get `status: 'new'`. New walls are drawn
by material (`wallGroup` → `new-<material>`, `MATERIAL_STYLE`); partitions come from the partition tool (`P`,
`PARTITION_MATERIALS`). Zone lines (`Z`) are 1 mm walls of type `zone`: they split rooms, are drawn dashed and
are left out of wall area and skirting (`zoneEdgeLength`).

## Commands and keys (`src/commands.ts`, `src/keys.ts`)

Every action is a `Command` (id, title, group, default `keys`, `enabled`, `run`). The keyboard
(`composables/useKeyboard.ts`), the command palette, toolbar tooltips and the context menu all read it; use
`keyLabel(commandId)` to show a key. Chords are matched by physical key (`KeyboardEvent.code`, e.g.
`Ctrl+Shift+KeyZ`) so they work on a Russian layout. User overrides live in `keyOverrides` (localStorage);
`commandKeys`, `keyConflicts`, `setKeys`, `resetKeys`, `exportKeymap` / `importKeymap` are ready for the
settings page. The active tool still sees keys first (`engine.key`). Tool default keys are `ToolDef.shortcut`.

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
  `tx.setMeta('settings' | 'layers' | 'name' | 'notes' | 'underlay', value)` for document-level values.
- `history` — undo/redo stacks of transaction change-sets (`doc.undo()`, `doc.redo()`).
- `selection` — `items: SelRef[]`, `hover`, `set/add/toggle/clear/has`.
- `tool` — active tool id, `overlay` (transient tool graphics), `snap` indicator, `input` (dynamic-input buffer), `hint`,
  `openingPresets` (size / type of the next door, window or niche, edited in `ToolOptions.vue` above the canvas).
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
`vector-effect="non-scaling-stroke"` for hairlines): Walls to demolish → Rooms → Walls (+ columns, boxes) →
Openings → Blocks → Annotations → Selection. Wall hatching on the canvas uses SVG patterns whose spacing is
quantised to zoom octaves; print/DXF export clips real hatch lines (`hatchSegments` in `geometry/polygon.ts`).
Screen-space layers: Grid (below), Notes (markers on noted items), Handles, Overlay (above).
`ContextMenu.vue`: right-click with the select tool selects the item under the cursor and opens quick fields +
edit actions (state `tools.contextMenu`; it closes when the selection changes).

## Persistence

`persistence/project.ts`: autosave of `doc.projectSnapshot()` to IndexedDB (`persistence/idb.ts`, stores
`projects` and `history`) one second after the last change, with `state` ('saving' / 'saved' / 'error') shown in
the status bar; the last 200 undo and redo steps are saved too and restored on start (history entries carry
the level they were made on). Project list: open, duplicate, delete, size. Files: `.fplan` (`persistence/fplan.ts`,
a zip of `project.json` plus `assets/`), and FloorSketch `.json` on import. Everything read is validated and
migrated by `parseProjectJson` (`persistence/schema.ts`, zod), which names the problem and throws
`ProjectFileError` before anything is loaded.
