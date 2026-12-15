# Floor Planner: Technical Specification

| | |
|---|---|
| Version | 1.0 draft, 15 December 2026 |
| Type | Browser application, frontend only |
| Stack | Vue 3, TypeScript, Vite, Pinia, SVG |
| References | [Remplanner](https://remplanner.ru/planner/), [FloorSketch](https://floorsketch-nine.vercel.app/) |

## Implementation status

Checked against the code on 15 December 2026, after stage 0 of the rebuild (branch `rebuild`). The project now has the section 4 structure (variants, levels, groups) and a command registry, but sheets, grouping, floor coverings, levels UI and the estimate are not started.

**Key:** ✅ done · 🟡 partly done, or done differently · ❌ not done · ❔ not verified · ➖ does not apply yet

| Section | Status |
|---|---|
| 3. Stack | 🟡 Vue, Vite, Pinia, Tailwind, PWA, Vitest and Playwright are in place. Most other listed libraries are not used |
| 4. Data model | 🟡 Project, variants, levels, groups and price book in place, with migration of old files. Entities are still FloorSketch's |
| 5. Canvas and editing core | 🟡 Viewport, snapping, typed input, selection and undo after reload done. No align, per-object lock or hide, or sheets |
| 6. Исходный план | 🟡 Walls, rooms, doors, windows, niches and columns done. No risers, beams, real stairs or floor openings |
| 7. Перегородки | 🟡 Wall status and whole-wall demolition only |
| 8. Мебель | 🟡 116-item catalogue with search and wall snapping. No custom items, heights or collision checks |
| 9. Сантехника | 🟡 A few fixtures inside the furniture catalogue |
| 10. Напольные покрытия | ❌ |
| 11. Measurements | 🟡 Mostly done: automatic dimensions, manual chains, quick measure. No attached or driving dimensions |
| 12. Levels and антресоль | 🟡 Levels and variants exist in the model and store (add, copy, switch, delete); no interface yet |
| 13. Смета | 🟡 Per-room quantities only |
| 14. Grouping | ❌ |
| 15. Hotkeys and commands | 🟡 One command registry with physical-key matching and stored overrides; most edit and view keys. No settings page yet, and tool keys wait for their tools |
| 16. Storage, import and export | 🟡 Autosave with status, `.fplan` file, FloorSketch import, PNG, SVG, DXF and print-to-PDF. No snapshots, tab lock or XLSX |
| 17. Interface | 🟡 Context menu, options bar and dark theme. No sheets, Russian interface or problems panel |
| 19. Testing | 🟡 Geometry and model unit tests plus a Playwright suite. Most fixtures and scenarios listed here are missing |


## Contents

1. [Goal and scope](#1-goal-and-scope)
2. [What each reference app does today](#2-what-each-reference-app-does-today)
3. [Stack and architecture](#3-stack-and-architecture)
4. [Data model](#4-data-model)
5. [Canvas and editing core](#5-canvas-and-editing-core)
6. [Sheet: Исходный план](#6-sheet-исходный-план-base-plan)
7. [Sheet: Перегородки](#7-sheet-перегородки-partitions)
8. [Sheet: Мебель](#8-sheet-мебель-furniture)
9. [Sheet: Сантехника](#9-sheet-сантехника-plumbing-fixtures)
10. [Sheet: Напольные покрытия](#10-sheet-напольные-покрытия-floor-coverings)
11. [Measurements](#11-measurements-размеры)
12. [Levels and антресоль](#12-levels-and-антресоль-mezzanine)
13. [Смета](#13-смета-quantities-and-estimate)
14. [Grouping](#14-grouping)
15. [Hotkeys and commands](#15-hotkeys-and-commands)
16. [Storage, import and export](#16-storage-import-and-export)
17. [Interface](#17-interface)
18. [Non-functional requirements](#18-non-functional-requirements)
19. [Testing](#19-testing)
20. [Delivery order](#20-delivery-order)
21. [Open questions](#21-open-questions)

---

## 1. Goal and scope

Build a standalone floor planner that combines Remplanner's renovation features with FloorSketch's faster drawing tools. Everything runs in the browser and every feature is available to everyone.

**Hard constraints**

- ✅ No backend, account, login, telemetry, ads, watermarks or paid tiers.
- ✅ No network requests after the app has loaded. Fonts, icons and the catalogue ship with the build.
- ✅ The user owns the data: projects live in the browser and can be saved to a file at any time.

**In scope**

- ❌ Sheets: Исходный план, Перегородки, Мебель, Сантехника, Напольные покрытия, Смета *(no sheets yet: one plan with 4 layers)*
- 🟡 Measurements, levels and антресоль *(measurements done; levels and антресоль not started)*
- 🟡 Grouping, full hotkey coverage, command palette *(command palette done; no grouping; hotkeys partial and not rebindable)*
- 🟡 Export to PDF, PNG, SVG, DXF and XLSX *(PDF (browser print), PNG, SVG and DXF done; no XLSX)*

**Out of scope for v1**

- 3D view, wall elevations (развёртки) and rendering
- Electrical, lighting, water pipes, heating, ventilation, ceilings, wall finishes, screed, plaster and insulation sheets
- Real-time collaboration, cloud sync, mobile editing (opening and viewing a project on a phone should still work)

The model stores heights and elevations from day one, so 3D and wall elevations can be added later without a data migration.

**Priorities:** P0 is the first usable release, P1 completes v1, P2 is worth having later.

---

## 2. What each reference app does today

Based on both apps as they behaved on 15 December 2026. Remplanner was reviewed without an account, from its interface, menus and help page. The grouping menu was read, not tried on a plan.

| Feature | Remplanner | FloorSketch | New app |
|---|---|---|---|
| Sheets by renovation stage | Yes, 24 sheets | No, 4 layers | Yes, 6 sheets |
| Straight walls | Yes | Yes | Yes |
| Curved walls | No | Yes | Yes |
| Type an exact length while drawing | No, draw first and edit after | Yes | Yes |
| Rectangle and polygon room tools | No | Yes | Yes |
| Ceiling height per room | No, one value for the project | Yes | Yes |
| Wall status: existing, new, to demolish | Yes, by sheet | Yes, by property | Both |
| Partition materials | 6 types, 2 paid | Wall type only | 6 types |
| Plasterboard box with its own height | Yes | As a block | Yes |
| Doors and windows | Wide range, many paid | 7 door types, windows, niches | Wide range |
| Catalogue | Very large, partly paid | 116 items | Seeded at about 250, user-extendable |
| Floor covering layout | Yes, 7 patterns | No | Yes, 7 patterns |
| Covering under doorways | Not drawn in 2D or counted | Not applicable | Yes |
| Levels, антресоль, plan variants | Paid | No | Yes |
| Quantities, estimate, materials | Paid | Areas and skirting per room | Yes |
| Grouping | Items and free-drawn figures, on two sheets | No | Any object, nested |
| Hotkeys for tools | No; only edit commands and a few actions | Yes, 10 | Yes, all rebindable |
| Command palette | No | Yes | Yes |
| Move a whole room or set of walls | No | Multi-selection | Yes |
| Undo history | Lost on page reload | Yes, reload not checked | Survives reload |
| Automatic dimension chains | Wall and item sizes | Yes, 8 categories | Yes |
| DXF export | Paid | Yes | Yes |
| PDF export | Paid | Yes | Yes, multi-page |

Two corrections to the original brief:

- **Remplanner already has basic grouping.** Мебель and Сантехника have a "Выделить группу предметов" button, and the group menu offers group, ungroup, rotate, copy and mirror. It does not cover walls, rooms or dimensions. Saving a group to a library is limited to the most expensive plan. Section 14 goes well past this.
- **Remplanner already has some hotkeys**, and nine of them can be rebound. None of them selects a wall, door or furniture tool. Section 15 covers every tool.

**Not verified:** Remplanner's quantity, estimate and materials reports require the paid version. Section 13 is therefore an original design based on their public description, not a copy of their line items.

---

## 3. Stack and architecture

### 3.1 Libraries

Versions are the current npm releases on 15 December 2026.

| Concern | Choice | Version | Reason |
|---|---|---|---|
| ✅ Framework | `vue` (Composition API, `<script setup>`) | 3.5 | Requirement |
| ✅ Build | `vite` | 8 | Standard for Vue |
| 🟡 Language | `typescript`, strict mode | 7 | Geometry code needs types. Drop to the version `create-vue` scaffolds if any tool lags *(pinned to TypeScript 6.0)* |
| ✅ State | `pinia` | 4 | Already used in FloorSketch |
| ❌ Utilities | `@vueuse/core` | 15 | Pointer events, resize, storage |
| ✅ Styling | `tailwindcss` | 4 | Already used in FloorSketch |
| ❌ UI primitives | `reka-ui` | 2 | MIT, unstyled and accessible: menus, dialogs, popovers, tabs |
| ❌ Icons | `@lucide/vue` | 1 | ISC licence *(own SVG icon set)* |
| ➖ Immutable state and patches | `immer` | 11 | Undo and redo from inverse patches *(not needed: own before/after change sets do this)* |
| ❌ Polygon booleans and offsets | `clipper2-ts` | 3 | Maintained; handles wall joins and covering clipping |
| ❌ Spatial index | `flatbush` | 4 | Hit testing and snapping |
| ➖ Local database | `dexie` | 4 | IndexedDB with schema migrations *(not needed: small IndexedDB wrapper in `persistence/idb.ts`, schema version 2)* |
| ✅ Validation | `zod` | 4 | Imported files and catalogue data *(project files and stored projects: `persistence/schema.ts`)* |
| ❌ Catalogue search | `minisearch` | 7 | Offline fuzzy search in Russian and English *(own keyword search in `model/catalog.ts`)* |
| ❌ PDF | `jspdf` with `svg2pdf.js` | 4 / 2 | Vector output from the same SVG *(PDF goes through the browser print dialog)* |
| 🟡 DXF | `@tarikjabiri/dxf` | 2 | Maintained DXF writer *(`makerjs` is used instead)* |
| ❌ XLSX | `write-excel-file` | 4 | Small and actively maintained |
| ✅ Zip | `fflate` | 0.8 | Project file container *(`persistence/fplan.ts`)* |
| ❌ Localisation | `vue-i18n` | 11 | Russian and English |
| ✅ Offline | `vite-plugin-pwa` | 2 | Installable, works without internet |
| ✅ Tests | `vitest`, `@playwright/test` | 5 / 1.66 | Unit, component and end-to-end |

**Avoid PrimeVue 5.** It is no longer MIT: its licence file requires a licence key, with a free community tier that must be renewed every year. That conflicts with the "no gatekeepers" goal. PrimeVue 4.5.5 is still MIT if a full component kit is wanted later.

### 3.2 Why SVG instead of Canvas

FloorSketch already renders the whole plan in one SVG, and the approach fits here:

- PDF, SVG and print output reuse the same markup and stay sharp.
- Hatches, dashes and text are built in.
- Vue components map directly to drawing elements.

The risk is element count. A tiled floor can have thousands of pieces, so each covering is drawn as **one `<path>` per zone**, never as one element per tile. The target in section 18 decides whether this holds. If it fails, only the covering layer moves to a `<canvas>` under the SVG.

### 3.3 Layers of the code

```
src/
  core/            Pure TypeScript. No Vue, no DOM.
    model/         Types, zod schemas, migrations
    geometry/      Points, segments, arcs, polygons, offsets
    topology/      Wall joins, room detection, wall faces
    layout/        Floor covering patterns and cutting
    quantities/    Areas, lengths, counts
    estimate/      Rules and price calculation
    commands/      Document transactions and patches
  stores/          Pinia: document, selection, viewport, ui, prefs
  tools/           One state machine per tool
  canvas/          SVG layers and handles
  sheets/          Tool sets, visibility and panels per sheet
  catalog/         Item definitions and symbol generators
  io/              Dexie, project file, PDF, PNG, SVG, DXF, XLSX
  ui/              Shell, panels, dialogs, command palette
  i18n/
```

> 🟡 The code keeps FloorSketch's layout: `src/model`, `src/geometry`, `src/stores`, `src/tools`, `src/components`, `src/export`, `src/persistence`. No `core/` split, sheets, catalog or i18n folders yet.

**Rules**

1. 🟡 `core/` must run in Node without a browser. This keeps it testable and lets it move to a Web Worker. *(`src/geometry` and most of `src/model` are pure and unit-tested, but there is no `core/` folder)*
2. ✅ The document changes only through `transact(label, recipe)`. This is the pattern FloorSketch uses, and it gives undo, autosave and labels in one place. *(`doc.transact` / `doc.begin`)*
3. ✅ Derived data (joined walls, rooms, layouts, quantities) is computed and never saved.
4. ✅ The document is held in a `shallowRef`. Deep Vue reactivity on the full document is not allowed. *(entities live in shallow-reactive records)*

### 3.4 Derived data pipeline

```
Document
  -> joined wall outlines
  -> rooms (before works, after works)
  -> wall faces per room
  -> covering layouts
  -> quantities
  -> estimate lines
```

> 🟡 Joined wall outlines, rooms and room quantities are derived and memoised. Coverings and the estimate do not exist. No Web Worker.

Each step is memoised on its inputs, so moving a chair does not rebuild rooms. Covering layouts run in a Web Worker when a zone exceeds 2,000 pieces.

---

## 4. Data model

### 4.1 Conventions

- **Unit:** millimetres, stored as numbers and rounded to 0.01 mm on commit. Integers are not enough for angled walls.
- **Topology tolerance:** points closer than 0.5 mm are the same point.
- **Axes:** X to the right, Y down, matching SVG. Z up from the level's finished floor.
- **Angles:** degrees, clockwise on screen, in the range 0 to 360.
- **IDs:** `nanoid` strings, stable for the life of an object.

### 4.2 Types

> 🟡 Stage 0 adopted the structure: `Project`, `Variant`, `Level` (with kind, elevation, ceiling height, mezzanine props), `Group`, `PriceBook`, `ComponentDef` and asset-based `Underlay` live in `src/model/project.ts` and `src/model/types.ts`. Each level's plan still uses FloorSketch's entity types (walls on nodes, openings, rooms, blocks, dimensions, texts) plus `groupId`; item elevation, flooring, risers, beams and stairs entities come with their stages.

```ts
type Id = string
type Mm = number
type Deg = number
interface Point { x: Mm; y: Mm }
interface LocalizedText { ru: string; en: string }

interface Project {
  schemaVersion: number
  id: Id
  name: string
  createdAt: string
  updatedAt: string
  settings: ProjectSettings
  variants: Variant[]          // "Планировка 1", "Планировка 2"
  activeVariantId: Id
  priceBook: PriceBook
  customItems: CatalogItem[]
  components: ComponentDef[]   // groups saved to the project library
}

interface ProjectSettings {
  units: 'mm' | 'cm' | 'm'
  currency: string
  defaultWallThickness: Mm
  defaultPartitionThickness: Mm
  balconyAreaFactor: number
  loggiaAreaFactor: number
}

interface Variant {
  id: Id
  name: string
  levels: Level[]
  notes: string
}

interface Level {
  id: Id
  name: string
  kind: 'basement' | 'semiBasement' | 'storey' | 'mezzanine' | 'mansard' | 'attic'
  order: number
  elevation: Mm                // finished floor, relative to project zero
  ceilingHeight: Mm            // default for rooms on this level
  mezzanine?: MezzanineProps   // only when kind is 'mezzanine'
  underlay?: Underlay
  entities: Record<Id, Entity>
  groups: Record<Id, Group>
}

interface MezzanineProps {
  hostLevelId: Id
  clearHeightBelow: Mm         // host floor to platform underside
  platformThickness: Mm
}

type Status = 'existing' | 'new'
type SheetId = 'base' | 'partitions' | 'furniture' | 'plumbing' | 'flooring' | 'estimate'

interface EntityBase {
  id: Id
  groupId?: Id
  name?: string
  note?: string
  locked?: boolean
  hidden?: boolean
}

type Entity =
  | WallNode | Wall | Opening | Column | Beam | BoxedOut | Riser | Stairs
  | FloorHole | Platform | Railing | RoomMeta | Zone | Item
  | Flooring | LayingOrigin | Skirting | Dimension | TextNote

interface WallNode extends EntityBase { type: 'node'; at: Point }

type WallMaterial =
  | 'block' | 'brick' | 'concrete' | 'wood' | 'other'
  | 'gypsumBlock' | 'foamBlock' | 'drywall' | 'glass' | 'slats'

interface Wall extends EntityBase {
  type: 'wall'
  startId: Id
  endId: Id
  thickness: Mm
  justify: 'center' | 'left' | 'right'
  bulge: number                // 0 is straight, otherwise tan(arc angle / 4)
  height: Mm | null            // null follows the ceiling
  role: 'exterior' | 'interior' | 'partition' | 'balcony'
  loadBearing: boolean
  material: WallMaterial
  status: Status
  demolish: boolean            // only valid when status is 'existing'
}

interface Opening extends EntityBase {
  type: 'opening'
  wallId: Id
  offset: Mm                   // wall start to the near edge of the opening
  kind: 'door' | 'window' | 'balconyBlock' | 'passage' | 'niche'
  variant: string              // 'swing', 'double', 'pocket', 'french', ...
  width: Mm
  height: Mm
  sill: Mm
  depthOffset: Mm              // leaf or frame position across the wall
  hinge: 'left' | 'right'
  swing: 'in' | 'out'
  arched: boolean
  revealAngle: Deg
  sillBoard?: { thickness: Mm; overhang: Mm; ears: Mm }
  nicheDepth?: Mm
  status: Status
  demolish: boolean
}

interface Column extends EntityBase {
  type: 'column'
  at: Point
  size: { w: Mm; d: Mm }
  shape: 'rect' | 'round'
  rotation: Deg
}

interface Beam extends EntityBase {
  type: 'beam'
  from: Point
  to: Point
  width: Mm
  drop: Mm                     // distance down from the ceiling
}

interface BoxedOut extends EntityBase {   // гипсокартонный короб
  type: 'box'
  outline: Point[]
  base: Mm
  height: Mm
}

interface Riser extends EntityBase {
  type: 'riser'
  kind: 'plumbing' | 'hot' | 'cold' | 'sewer' | 'heating' | 'gas' | 'vent'
  at: Point
  size: { w: Mm; d: Mm }
  demolish: boolean
}

interface Stairs extends EntityBase {
  type: 'stairs'
  shape: 'straight' | 'lLanding' | 'lWinder' | 'uLanding' | 'uWinder' | 'spiral' | 'ladder'
  at: Point
  rotation: Deg
  mirrored: boolean
  width: Mm
  run: Mm
  treadCount: number
  toLevelId?: Id
}

interface FloorHole extends EntityBase { type: 'floorHole'; outline: Point[] }

interface Platform extends EntityBase { type: 'platform'; outline: Point[] }

interface Railing extends EntityBase {
  type: 'railing'
  path: Point[]
  height: Mm
}

interface RoomMeta extends EntityBase {
  type: 'room'
  seed: Point                  // any point inside; links data to the detected room
  number?: number
  use: 'room' | 'balcony' | 'loggia' | 'terrace'
  ceilingHeight: Mm | null
  color?: string
}

interface Zone extends EntityBase {
  type: 'zone'
  sheet: 'partitions' | 'flooring'
  line: Point[]                // divides a room from wall to wall
}

interface Item extends EntityBase {       // furniture and plumbing
  type: 'item'
  catalogId: string
  sheet: 'furniture' | 'plumbing'
  at: Point                    // centre of the footprint
  rotation: Deg
  mirrored: boolean
  size: { w: Mm; d: Mm; h: Mm }
  elevation: Mm
  params: Record<string, number | string | boolean>
  color?: string
  zOrder: number
  demolish: boolean
  includeInEstimate: boolean
}

type LayingPattern =
  | 'grid' | 'brickHalf' | 'brickThird' | 'brickQuarter'
  | 'random' | 'chevron' | 'herringbone'

interface Flooring extends EntityBase {
  type: 'flooring'
  seed: Point                  // any point inside the room or zone
  materialId: string
  tile: { l: Mm; w: Mm }
  joint: Mm
  pattern: LayingPattern
  chevronAngle: Deg
  rotation: Deg
  buildUp: Mm                  // slab to finished surface
  originId?: Id
  randomSeed: number
  wastePercent: number | null  // null uses the pattern default
}

interface LayingOrigin extends EntityBase {
  type: 'layingOrigin'
  at: Point
  rotation: Deg
}

interface Skirting extends EntityBase {
  type: 'skirting'
  roomSeed: Point
  materialId: string
  height: Mm
  excludedFaceIds: Id[]
}

type DimensionAnchor =
  | { kind: 'point'; at: Point }
  | { kind: 'ref'; entityId: Id; handle: string }

interface Dimension extends EntityBase {
  type: 'dimension'
  anchors: DimensionAnchor[]   // two or more; more makes a chain
  orientation: 'aligned' | 'horizontal' | 'vertical'
  lineOffset: Mm
  color?: string
  sheets: SheetId[] | 'all'
}

interface TextNote extends EntityBase {
  type: 'text'
  at: Point
  text: string
  size: Mm
  rotation: Deg
  leaderTo?: Point
  sheets: SheetId[] | 'all'
}

interface Group {
  id: Id
  name: string
  parentId?: Id
  locked: boolean
  hidden: boolean
  componentId?: Id
}

interface Underlay {
  assetId: Id
  at: Point
  scale: number                // millimetres per image pixel
  rotation: Deg
  opacity: number
  visible: boolean
}

interface CatalogItem {
  id: string
  sheet: 'furniture' | 'plumbing'
  category: string
  title: LocalizedText
  keywords: string[]
  size: { w: Mm; d: Mm; h: Mm }
  limits?: { minW: Mm; maxW: Mm; minD: Mm; maxD: Mm }
  elevation: Mm
  wallMounted: boolean         // the back edge snaps to walls
  symbol: { generator: string } | { svgPath: string }
  clearance?: { front: Mm; sides: Mm }
  params?: Record<string, number | string | boolean>
}

interface ComponentDef {
  id: Id
  name: string
  entities: Entity[]
  groups: Group[]
}

interface PriceBook {
  prices: Record<string, number>                    // rule ID to unit price
  quantityOverrides: Record<string, number>         // line key to quantity
  customLines: CustomEstimateLine[]
}

interface CustomEstimateLine {
  id: Id
  section: string
  kind: 'work' | 'material'
  title: string
  unit: string
  quantity: number
  price: number
}
```

### 4.3 Model rules

- ✅ Walls share nodes. Moving a node moves every wall attached to it.
- 🟡 An opening always belongs to one wall and must fit fully inside it. If the wall gets too short, the opening is flagged and stays in place; it is never deleted silently. *(openings belong to one wall; behaviour when the wall gets too short not checked)*
- ✅ `demolish` is a flag on an existing object, not deletion. The object stays on the base plan. *(wall `status: 'demolish'`)*
- 🟡 Room names and heights are attached by a seed point, so they survive wall edits. If two rooms merge, the larger one keeps its data. If a room splits, the part containing the seed keeps it and the other gets defaults. *(room data is keyed by a stable face key, not a seed point)*
- ✅ Every schema change adds a migration. Old project files must always open. *(schema 2; FloorSketch schema 1 files and stored projects are migrated by `parseProjectJson`)*

---

## 5. Canvas and editing core

### 5.1 Viewport

| ID | Requirement | Priority |
|---|---|---|
| ✅ CV-1 | Zoom with the wheel, centred on the cursor, from 1:1000 to 1:1 | P0 |
| ✅ CV-2 | Pan with the middle mouse button, Space + drag, or the Pan tool. Dragging empty space with Select draws a selection box | P0 |
| 🟡 CV-3 | Zoom to fit, zoom to selection, zoom to 1:100 *(fit and 1:100 done; no zoom to selection)* | P0 |
| ✅ CV-4 | Adaptive grid: 10, 50, 100, 500 and 1000 mm steps | P0 |
| ✅ CV-5 | Cursor coordinates, current snap type, zoom and units in the status bar | P0 |
| 🟡 CV-6 | Rotate the project by 90° and mirror it horizontally or vertically *(only by selecting everything and rotating or mirroring the selection)* | P1 |
| 🟡 CV-7 | Underlay: load a PNG, JPEG, WebP or PDF page; move, rotate and fade it; set scale from two points and a known length *(images only, no PDF page; scale from two points done)* | P0 |
| ❌ CV-8 | Underlay scale from a known room area, as in Remplanner | P2 |

### 5.2 Snapping

🟡 Candidates in priority order: endpoint, midpoint, intersection, perpendicular, point on wall, wall face, item edge and centre, extension and tracking guides, grid. *(endpoint, midpoint, intersection, perpendicular, point on wall, extension, tracking and grid done; wall face and item edge/centre missing)*

- ✅ The snap radius is 10 screen pixels at any zoom.
- 🟡 The active snap type is named beside the cursor. *(named in the status bar, not beside the cursor)*
- 🟡 Items with `wallMounted` snap their back edge to the nearest wall face and rotate to match it. *(every item snaps its back to a wall within 600 mm and rotates; there is no `wallMounted` flag)*
- 🟡 Holding `Alt` suspends snapping. `F3` toggles it. *(`F3` done; `Alt` only ignores walls in the furniture tool)*

### 5.3 Drawing with exact numbers

While any tool is drawing or placing, typed digits go to a value box beside the cursor:

- 🟡 `3500` `Enter` sets the length. `3500` `Tab` `90` `Enter` sets length and angle. *(length works; the angle is typed as `4000<90`, not with `Tab`)*
- ✅ Simple arithmetic is allowed: `3500-120/2`.
- ✅ A unit suffix overrides the project unit: `3.5m`, `350cm`.
- 🟡 `Shift` constrains the angle to 15° steps. *(Shift locks to 45° steps)*

### 5.4 Selection and transforms

| ID | Requirement | Priority |
|---|---|---|
| ✅ SE-1 | Click, `Shift` + click to add or remove, and box selection. Left-to-right selects enclosed objects, right-to-left selects touched ones | P0 |
| ✅ SE-2 | Move, rotate with a handle, resize with handles and mirror | P0 |
| 🟡 SE-3 | Edit exact size, position, angle and elevation in the properties panel. A multi-selection shows shared fields only *(single objects only; a multi-selection shows a count and Delete)* | P0 |
| ✅ SE-4 | Copy, cut, paste, paste in place and duplicate, including between levels and variants *(the clipboard is shared by every level and variant)* | P0 |
| ❌ SE-5 | Align and distribute: left, centre, right, top, middle, bottom, equal gaps | P1 |
| ❌ SE-6 | Array copy: count and step along a line, or around a point | P2 |
| ❌ SE-7 | Select similar: same catalogue item, material or type | P1 |
| ❌ SE-8 | Lock and hide any object or group. A panel lists hidden objects so that nothing gets lost *(lock and hide exist per layer only)* | P1 |
| ✅ SE-9 | Offset a wall by dragging it sideways or by typing a distance | P0 |
| ❌ SE-10 | Copy style from one object and apply it to others | P2 |

### 5.5 Undo

- ✅ Every transaction has a readable label, shown in the undo tooltip ("Undo: Move wall").
- ✅ A drag is one step, not one step per frame.
- ✅ The last 200 steps are kept in IndexedDB and survive a reload. *(500 steps in memory; undoing a step made on another level opens that level first)*

### 5.6 How sheets work

A sheet is a **view of the same plan**, not a separate drawing. It defines which tools are available, which objects can be edited and which are drawn dimmed in the background.

> ❌ Not started. The app has 4 layers (walls, openings, furniture, annotations) with show and lock toggles instead of sheets.

| Sheet | Editable | Shown dimmed |
|---|---|---|
| Исходный план | Existing walls, openings, structure, risers | Nothing |
| Перегородки | New walls, demolition marks, boxes, zones | Existing structure |
| Мебель | Furniture | Walls after works, plumbing |
| Сантехника | Plumbing fixtures, risers | Walls after works, furniture |
| Напольные покрытия | Coverings, skirting, floor zones | Walls after works, furniture outline |
| Смета | Prices and quantities | Plan preview with highlighting |

❌ Remplanner requires switching to the sheet an object was made on before editing it. Here, double-clicking a dimmed object opens its sheet and selects it.

---

## 6. Sheet: Исходный план (Base plan)

Records the apartment as it is before any work. Default sizes in sections 6 to 10 follow Remplanner where it defines them; the rest are suggested values.

### 6.1 Tools

| Tool | Options and defaults | Priority |
|---|---|---|
| 🟡 **Wall** (Нарисовать стену) | Thickness presets 50, 80, 100, 120, 150, 200 mm or any value. Material: blocks, brick, concrete, plasterboard, wood, glass, other. Load-bearing flag *(thickness presets and any value; wall type exterior/interior/partition only, no material or load-bearing flag)* | P0 |
| 🟡 **Room, rectangle and polygon** | Draws four or more joined walls in one action. Enter inner or outer size *(rectangle and polygon tools done; no inner vs outer size choice)* | P0 |
| 🟡 **Curved wall** | Draw as an arc, or bend a straight wall with a handle. Edit by radius, chord or arc length *(bend with a handle, edit curve or radius in the panel; no arc drawing tool, no chord or arc length entry)* | P1 |
| ❌ **Balcony parapet** (Нарисовать балкон) | Low wall, closes a room of type balcony. Unlike Remplanner, it accepts openings *(balcony room type exists, no parapet tool)* | P1 |
| ✅ **Window** (Окна) | Section 6.2 | P0 |
| ✅ **Door and passage** (Двери и проёмы) | Section 6.3 | P0 |
| ✅ **Niche** (Ниша) | Width, height, depth, height from floor, wall side | P1 |
| 🟡 **Column** (Несущая колонна) | 200 × 200 mm, rectangular or round *(rectangular column block with size and height; no round option found)* | P0 |
| ❌ **Ceiling beam** (Потолочный ригель) | Width and drop from the ceiling. Drawn dashed | P1 |
| 🟡 **Stairs** (Лестницы) | Section 6.4 *(plan symbol only, placed as a furniture block)* | P1 |
| ❌ **Risers and utilities** (Коммуникации) | Section 6.5 | P0 |
| ❌ **Floor opening** (Проём в полу) | Polygon, subtracted from floor area | P1 |
| ❌ **Terrace and plot** (Терраса и участок) | Terrace outline, railing, posts, plot boundary | P2 |

### 6.2 Windows

| Type | Default W × H, mm | Priority |
|---|---|---|
| ✅ Standard window (Стандартное окно) | 1200 × 1500, sill 900 | P0 |
| ❌ Opening without a window (Проём без окна) | 1200 × 1500 | P0 |
| ❌ Balcony block (Балконный блок) | Window 1800 × 1500, door 800 × 2250 | P0 |
| 🟡 Balcony door (Балконная дверь) *(balcony door style exists)* | 800 × 2250 | P0 |
| ❌ French window: hinged, sliding | 1600 × 2250 | P1 |
| ❌ French window, 4 panels | 1800 × 2250 | P1 |

🟡 **Properties:** width, height, height from floor, number of panels, reveal angle (угол рассвета), sill board thickness, overhang and side extensions, arched top, frame position across the wall. *(width, height, sill, reveal depth, reveal angle and sill board projection done; no panels, arched top, sill board thickness or side extensions)*

❌ For a balcony block also: door on the left or right. For a balcony door also: transom height and filling (glass or sandwich panel).

### 6.3 Doors and passages

| Type | Default W × H, mm | Priority |
|---|---|---|
| ✅ Passage without a door (Проём без двери) *(doorway style)* | 800 × 2000 | P0 |
| ✅ Swing door (Дверь стандартная) | 800 × 2000 | P0 |
| ✅ Double swing door (2-створчатая) | 1200 × 2000 | P0 |
| 🟡 Sliding door along the wall (купе), 1 and 2 leaves *(one sliding style)* | 800, 1600 × 2000 | P0 |
| ✅ Pocket door (пенал), 1 and 2 leaves *(pocket style)* | 800, 1600 × 2000 | P1 |
| ✅ Folding door (книжка), 1 and 2 leaves *(bi-fold style)* | 800, 1600 × 2000 | P1 |
| ❌ Accordion door (гармошка) | 800 × 2000 | P2 |
| ❌ Cascade and sliding systems, 2 to 4 panels | 1800 to 3600 × 2000 | P2 |
| ❌ Roto door, 1 and 2 leaves | 800, 1600 × 2000 | P2 |
| ❌ Glass door | 800 × 2000 | P2 |
| ❌ Garage door (Гаражные ворота) | 3000 × 2250 | P2 |

🟡 **Properties:** width, height, hinge side, swing direction, casing, arched top, leaf position across the wall. The swing arc is always drawn. `Space` cycles the four swing options while placing. *(width, height, hinge side and swing side done; no casing, arched top or leaf position. `F` or `Shift` flips the hinge while placing and the cursor side sets the swing; `Space` does not cycle)*

### 6.4 Stairs

🟡 Straight, 90° with landing, 90° with winders, 180° with landing, 180° with winders, spiral, attic ladder. Also as plan symbols only: lift and floor hatch. *(only a straight stairs plan symbol exists, as a furniture block)*

❌ Inputs are width, total rise and number of steps. The app calculates riser height and tread depth, and shows a warning when they fall outside editable comfort limits. If `toLevelId` is set, total rise comes from the two level elevations.

### 6.5 Risers and utilities

> ❌ Not started.

| Object | Default size, mm |
|---|---|
| Plumbing shaft (Сантехнический стояк) | 200 × 200 |
| Hot or cold water riser | 100 × 100 |
| Sewer riser (Канализационный стояк) | 150 × 150 |
| Heating riser | 80 × 80 |
| Gas riser | 80 × 80 |
| Ventilation duct (Вентиляционный короб) | 300 × 300 |
| Ventilation outlet | 200 × 200 |
| Radiator | 800 × 120, height 600 |
| Electrical panel | 300 × 120 |
| Gas water heater, gas meter | 400 × 250, 200 × 150 |

❌ Risers, ducts, radiators and panels can be marked for demolition.

### 6.6 Rooms

| ID | Requirement | Priority |
|---|---|---|
| ✅ RM-1 | Rooms are detected automatically from closed wall loops. The floor fills when the loop closes | P0 |
| ❌ RM-2 | If a loop does not close, the open ends are highlighted with the gap in millimetres, plus a "Close gap" button | P0 |
| 🟡 RM-3 | Each room shows name, number, area and ceiling height. Double-click edits them in place *(name, area and ceiling height shown; no room number; double-click renames in place)* | P0 |
| ✅ RM-4 | Ceiling height is set per room, with "Apply to all rooms" | P0 |
| 🟡 RM-5 | Room types: room, balcony, loggia, terrace. Balconies count at 0.3 and loggias at 0.5 in the total. Both factors are editable *(room, balcony, loggia and zone types with 0.3 and 0.5 factors; no terrace; factors not editable)* | P1 |
| 🟡 RM-6 | Area is measured between wall faces. Columns, ducts and boxes are subtracted; each deduction can be switched off *(columns and boxes are subtracted; deductions cannot be switched off; no ducts)* | P0 |
| ❌ RM-7 | Overlapping and duplicate walls are reported in a problems list. Clicking an entry zooms to it | P1 |

**Acceptance**

- ❔ A rectangle room drawn as 4000 × 3000 mm outside with 200 mm walls shows 3600 × 2600 mm inside and 9.36 m².
- ✅ Moving a shared wall updates both rooms, their openings and dimensions in the same frame. *(walls share nodes)*
- ❌ Deleting a wall that has openings lists what else will go before deleting. *(deletion is undoable instead, see UI-9)*

---

## 7. Sheet: Перегородки (Partitions)

Shows the apartment after the works: existing walls minus demolition, plus new construction. Remplanner has demolition on its own sheet. Here it is a tool on this one, because the two are always used together.

> 🟡 There is no Перегородки sheet. Walls have a status (existing, new, demolish) that changes how they are drawn and whether they bound rooms.

### 7.1 New partitions

| Tool | Default thickness, mm | Priority |
|---|---|---|
| ❌ Gypsum tongue-and-groove block (ПГП) | 80 | P0 |
| ❌ Foam or aerated block (Пеноблок) | 100 | P0 |
| ❌ Brick (Кирпич) | 120 | P0 |
| ❌ Plasterboard on frame (Гипсокартон) | 100 | P0 |
| ❌ Glass (Стеклянная) | 10 | P1 |
| ❌ Slatted (Реечная) | 40 | P1 |
| ❌ Plasterboard cladding on an existing wall (Обшивка) | 40 | P1 |

- ❌ Each material has its own colour and hatch, listed in the sheet legend. *(hatch is per wall status (existing, new, demolish), not per material)*
- ✅ A partition can be lower than the ceiling. This covers half-height walls and bar counters. *(per-wall height)*
- 🟡 A wall can be split into segments and merged back. *(walls split automatically at junctions; no manual split or merge command)*

### 7.2 Plasterboard box (Гипсокартонный короб)

🟡 A rectangle or polygon with its own base and height. Used to hide risers and to build the frame behind a wall-hung toilet. A box that reaches the ceiling is subtracted from room area. A lower one is subtracted only if the user chooses. *(box block with its own height, rectangles only. Boxes are always subtracted from floor area; only full-height ones from ceiling area)*

### 7.3 Demolition (Демонтаж)

| ID | Requirement | Priority |
|---|---|---|
| ✅ DM-1 | Mark a whole wall *(wall status `demolish`)* | P0 |
| ❌ DM-2 | Mark part of a wall by dragging along it or typing start and length. The wall splits at those points | P0 |
| ❌ DM-3 | Mark doors, windows, radiators, risers and panels. Demolishing only an opening leaves a hole in the wall | P0 |
| 🟡 DM-4 | Demolished parts are drawn dashed in red and do not bound rooms on this sheet *(left out of room detection on every view, since there are no sheets; drawing style not checked against the spec)* | P0 |
| 🟡 DM-5 | Undo demolition for one object or all of them *(per wall by changing its status; no "undo all")* | P0 |
| ❌ DM-6 | Marking a load-bearing wall shows a warning that this usually needs approval. It does not block the action | P1 |
| ❌ DM-7 | A new opening cut into an existing wall counts as separate work in the estimate | P1 |

### 7.4 Other tools

- ❌ Doors, windows, passages, stairs and risers, with status `new`.
- 🟡 **Zone** (Зонировать помещение): a line from wall to wall that divides one room into named areas without a wall. Each zone has its own area. *(zone is a hand-drawn room polygon type, not a wall-to-wall line; left out of totals)*
- ❌ View switch: **Before**, **After**, **Changes** (old and new overlaid).

**Acceptance**

- ❌ The base plan stays exactly the same after any work on this sheet.
- ❌ Demolishing a wall between two rooms gives one merged room here and still two on Исходный план.
- ❌ Removing a 900 mm section from the middle of a 4000 mm wall leaves two segments that add up to 3100 mm.

---

## 8. Sheet: Мебель (Furniture)

### 8.1 Catalogue

| ID | Requirement | Priority |
|---|---|---|
| ✅ CT-1 | Category list, item grid with symbol, name and default size | P0 |
| 🟡 CT-2 | Search in Russian and English with typo tolerance and sizes: "диван 2000", "bed 160" *(Russian and English synonyms and sizes; no typo tolerance)* | P0 |
| ❌ CT-3 | Recent and favourite items | P1 |
| ❌ CT-4 | Custom item: name, size, height, colour and shape (rectangle, rounded, circle, L-shape) | P0 |
| ❌ CT-5 | Import an SVG as a custom item, cleaned of scripts and external links | P2 |
| ❌ CT-6 | Export and import a catalogue pack as JSON | P2 |

**Seed content.** Start from FloorSketch's 116 items and grow to about 250:

| Category | Contents | Priority |
|---|---|---|
| 🟡 Living room and bedroom | Sofas (2 and 3 seats, corner, sofa bed, modular), armchairs, recliner, beds (900 to 2000 mm wide, bunk, fold-away), nightstands, chests, TV units, bookcases, shelving, poufs, coffee and console tables | P0 |
| 🟡 Kitchen and dining | Base units 300 to 1000 mm, drawers, corner units, wall units, tall units, island, worktop, dining tables (rectangular, round, oval, folding), chairs, bar stools, bar counter | P0 |
| 🟡 Appliances | Fridges, freezer, hobs with 2 to 5 burners, cookers, ovens, hoods, dishwashers, microwave, TV on bracket or stand | P0 |
| 🟡 Wardrobe and hallway | Hinged and sliding wardrobes, open sections, corner sections, **антресольные шкафы** (above-head cabinets), shoe cabinets, hooks, benches | P0 |
| 🟡 Office | Straight, corner, standing and gaming desks, office and gaming chairs, cabinets, whiteboard, printer, monitor | P1 |
| ❌ Children | Cot, child beds, loft bed, desk, changing table, play items | P1 |
| 🟡 Decor | Plants, mirrors, rugs, curtains, floor lamps, aquarium, piano | P1 |
| ❌ Sport | Treadmill, bike, bench, pull-up bar, wall bars, table tennis, billiards | P2 |
| ❌ House and sauna | Fireplaces, stoves, sauna benches, cars, bicycle, boilers | P2 |

Commercial sets (salons, shops, cafés, clinics, industry, car service) are left out.

✅ **Draw original symbols.** Do not copy Remplanner's SVG artwork or icons. Use parametric generators (`bed`, `sofa`, `cabinet`, `table` and similar) instead of fixed pictures. A generated 2400 mm wardrobe gets more doors, while a stretched picture gets distorted ones. *(parametric `blockSymbol(kind, w, d)` in `model/blocks.ts`)*

### 8.2 Item behaviour

| ID | Requirement | Priority |
|---|---|---|
| ✅ IT-1 | Ghost preview follows the cursor, snaps to walls and turns to face the room | P0 |
| ✅ IT-2 | The tool stays active for repeated placing until `Esc` | P0 |
| 🟡 IT-3 | Properties: width, depth, height, height from floor, angle, mirror, colour, note, size label on or off *(width, depth, angle, mirror and note; no height, elevation, colour or per-item size label)* | P0 |
| 🟡 IT-4 | Live distances to the nearest walls and items while moving. Clicking a distance lets you type it *(distances to the nearest walls shown for the selected item; no item-to-item distances; not typeable)* | P0 |
| ❌ IT-5 | Wall units and other raised items are drawn dashed, above lower items | P0 |
| ❌ IT-6 | Drawing order: forward, backward, to front, to back | P1 |
| ❌ IT-7 | Cabinet details: shelves, dividers, plinth height, worktop thickness, open or closed back, legs | P2 |
| ❌ IT-8 | Clearance zone in front of items that need one, highlighted when blocked | P1 |
| ❌ IT-9 | Collision warning that accounts for height. A cabinet above a desk is fine; a bed through a wall is not | P1 |
| ❌ IT-10 | Replace an item with another and keep its position and angle | P1 |
| ❌ IT-11 | Attach an item to a wall, so it moves when the wall moves | P1 |

**Acceptance**

- ✅ A 1600 mm bed placed near a wall touches the wall face with a 0 mm gap. *(sits flush on the wall face)*
- ❌ Typing 700 into the distance between bed and wall moves the bed to exactly 700 mm.
- 🟡 Searching "диван", "sofa" and "дивн" all find sofas. *("диван" and "sofa" match; no typo tolerance, so "дивн" does not)*

---

## 9. Sheet: Сантехника (Plumbing fixtures)

Uses the same item engine as furniture. Default sizes below are width × depth × height in millimetres.

> 🟡 There is no separate sheet. A few fixtures sit in the furniture catalogue's Bathroom and Kitchen categories: toilet, bidet, basin, bath, shower, quarter-round shower, washing machine and kitchen sink.

| Group | Items and defaults | Priority |
|---|---|---|
| 🟡 **Basins and sinks** (Раковины и мойки) | Wall-hung 600 × 400; compact 470 × 260; double 1200 × 450; pedestal 600 × 450; corner 450 × 450; over a washing machine 600 × 500; countertop bowls; kitchen sinks single, double, corner, round and with drainer | P0 |
| ❌ **Bathroom furniture** (Мебель для ванной) | Vanity with basin 800 × 450 × 850; hung 600 × 450; double 1200 × 450; tall cabinet 400 × 320 × 2000; mirror cabinet 620 × 160 × 750; cabinet over installation 700 × 200 × 1400 | P0 |
| 🟡 **Baths** (Ванны) | Straight 1700 × 700 × 600; corner 1400 × 1400; asymmetric 1600 × 950; freestanding 1700 × 750; glass screen; curtain | P0 |
| 🟡 **Toilets and bidets** (Унитазы и биде) | Floor-standing 380 × 650; wall-hung 380 × 520; corner 540 × 540; bidet 360 × 560; hung bidet 300 × 400; urinal 400 × 380; flush plate | P0 |
| 🟡 **Showers** (Душевые) | Square cabin and tray 800 × 800; rectangular 1200 × 800; quarter-round 800 × 800; five-sided 900 × 900; enclosures hinged and sliding; niche door 1200; glass partition 900; drain 150 × 150; linear drain 600 × 70; tiled tray | P0 |
| ❌ **Taps and shower sets** (Смесители и душ) | Basin, bath, shower, floor-standing; shower column; hygienic shower; ceiling shower | P1 |
| ❌ **Towel rails** (Полотенцесушители) | Water and electric 600 × 100 × 600; with shelf; vertical 200 × 100 × 1500 | P1 |
| 🟡 **Appliances** (Бытовая техника) | Washing machine 600 × 600 × 850; slim and top-loading 400 × 600 × 870; dryer; dryer stacked on washer 600 × 600 × 1700; storage heater 450 × 450 × 800; instant heater; boiler | P0 |
| ❌ **Accessories** (Аксессуары) | Mirrors, access hatch 400 × 400, hooks, shelves, paper holder, brush, laundry basket, grab rails | P1 |

| ID | Requirement | Priority |
|---|---|---|
| ✅ PL-1 | All item behaviour from section 8.2 | P0 |
| ❌ PL-2 | Wall-hung toilet offers to create a matching plasterboard box behind it, default height 1200 mm | P1 |
| ❌ PL-3 | Toilets, basins, baths and showers have default clearance zones, editable per item | P1 |
| ❌ PL-4 | Distance from a toilet to the sewer riser is shown on selection, with an optional minimum slope check | P2 |
| ❌ PL-5 | Fixtures can include a connection point with type (cold, hot, sewer) and height, ready for a later water supply sheet | P2 |
| ❌ PL-6 | A bath or shower tray can be subtracted from the covering area under it | P1 |

---

## 10. Sheet: Напольные покрытия (Floor coverings)

> ❌ Not started.

### 10.1 Materials

| Group | Material and default piece size, mm | Priority |
|---|---|---|
| ❌ Laminate and vinyl | Laminate, cork, vinyl, quartz vinyl, SPC: 1200 × 180. PVC tile: 600 × 600 | P0 |
| ❌ Wood | Parquet board and engineered board: 1200 × 180. Solid board: 1000 × 250. Block parquet: 350 × 120. Decking: 2000 × 160 | P0 |
| ❌ Tile | Ceramic 600 × 600, 300 × 300, 200 × 200. Wood-look 1200 × 180. Marble-look 600 × 600. Mosaic 70 × 70 | P0 |
| ❌ Tile | Hexagonal 250 | P1 |
| ❌ Sheet and other | Linoleum, carpet, self-levelling floor: no pattern, area only. Cork tile 500 × 500 | P0 |

### 10.2 Laying patterns

| Pattern | Rule | Priority |
|---|---|---|
| ❌ Straight (Прямая) | Grid, no offset | P0 |
| ❌ Offset ½, ⅓, ¼ (Палубная) | Each row shifts by that part of a piece | P0 |
| ❌ Random (Хаотичная) | Seeded random offset, end joints at least 300 mm apart. The same seed always gives the same layout | P1 |
| ❌ English herringbone (Английская ёлка) | Rectangular pieces at 90° to each other | P1 |
| ❌ Chevron (Французская ёлка) | Pieces with angled ends, 45° by default | P1 |

### 10.3 Tools and properties

| ID | Requirement | Priority |
|---|---|---|
| ❌ FL-1 | Click a room or zone to apply a material. Drop on "All rooms" to apply everywhere | P0 |
| ❌ FL-2 | Properties: piece length and width, joint width, pattern, rotation, and floor build-up (подъём пола, slab to finished surface) | P0 |
| ❌ FL-3 | "Rotate by 45°" button and free angle entry | P0 |
| ❌ FL-4 | Laying origin (Точка начала укладки): drag to any point, snaps to corners, centre and doorways | P0 |
| ❌ FL-5 | One origin shared by several rooms makes a continuous floor without thresholds | P1 |
| ❌ FL-6 | Floor zones (Зонировать пол): split a room by a line, rectangle or polygon, each part with its own covering | P0 |
| ❌ FL-7 | Doorways belong to the covering. Options per door: room A, room B, or split under the leaf | P0 |
| ❌ FL-8 | Skirting (Плинтус) by room: plastic, polyurethane, MDF, wood, tile, with lighting, flush. Skips doors, baths and tall built-ins. Sections can be switched off | P1 |
| ❌ FL-9 | Cut view: full, cut and narrow pieces in different shades. Warns when an edge piece is narrower than a set minimum, default 50 mm | P1 |
| ❌ FL-10 | "Centre layout" moves the origin so opposite edge cuts are equal | P1 |
| ❌ FL-11 | Threshold strip added where coverings or build-up heights differ | P1 |

FL-7 closes a known gap: Remplanner does not draw or count covering under doorways in 2D.

### 10.4 Layout algorithm

1. ❌ Take the room or zone outline. Add doorway strips (FL-7). Subtract columns, ducts, full-height boxes and any fixtures from PL-6.
2. ❌ Move and rotate it into the local axes of the laying origin.
3. ❌ Generate pattern cells that cover its bounding box, using `piece + joint` as the step.
4. ❌ Mark each cell as outside, full or cut. Clip only the cut cells.
5. ❌ Output one path for drawing, plus counts and cut sizes for the estimate.

**Piece count methods.** The estimate shows both, and the user picks one:

- ❌ **By area:** `ceil(area × (1 + waste) / piece area)`. Default waste is 5% for straight, 7% for offset and random, 15% for herringbone and chevron, plus 5% when rotated by anything other than a multiple of 90°. All values are editable.
- ❌ **By layout:** counts real pieces and reuses offcuts. An offcut is reused only if it is at least 300 mm long and its factory edge fits the new position.

**Acceptance**

- ❌ A 3600 × 2600 mm room, 1200 × 180 mm laminate, no joint, ½ offset, laid along the long side from a corner: 15 rows, 52 pieces drawn, 45 boards by layout, 47 boards by area with 7% waste.
- ❌ Reopening a project shows the same random layout.
- ❌ Dragging the origin in a 20 m² room with 1200 × 180 mm boards stays smooth.

---

## 11. Measurements (Размеры)

### 11.1 Automatic dimensions

🟡 Each category has its own switch per sheet: *(one switch per category for the whole plan, since there are no sheets)*

| Category | On by default |
|---|---|
| ✅ Overall building size | Base plan, partitions |
| ✅ Outer wall faces | Base plan |
| ✅ Inner wall faces | Base plan, partitions |
| ✅ Openings: width and distance from corners | Base plan, partitions |
| ✅ Opening heights and sill heights | Off |
| ✅ Wall thickness | Base plan, partitions |
| ✅ Curved walls: radius and length | Base plan |
| ✅ Ceiling heights | Base plan |
| ✅ Room areas | All sheets |
| ✅ Furniture sizes | Furniture |
| ✅ Plumbing sizes | Plumbing |
| 🟡 Distances from items to walls | Plumbing *(for the selected item only)* |
| ❌ Covering edge cuts | Floor coverings |

- 🟡 Labels do not overlap. Chains are stacked outward, and labels that are too tight move to a leader line. *(repeated chains are dropped and labels sit on pills; no leader lines)*
- ✅ Any single automatic dimension can be hidden, and all hidden ones restored.

### 11.2 Manual dimensions

| ID | Requirement | Priority |
|---|---|---|
| ✅ MS-1 | Dimension between two points: aligned, horizontal or vertical. `Tab` switches type | P0 |
| 🟡 MS-2 | Chain: keep clicking to add points. The total can be shown *(chains work; no total)* | P0 |
| ❌ MS-3 | Dimensions attach to objects and update when they move *(dimensions store fixed points)* | P0 |
| ❌ MS-4 | **Driving edit:** double-click a dimension, type a value, and the object moves to match. The first object stays and the second one moves | P1 |
| ❌ MS-5 | Angle dimension between two walls | P1 |
| 🟡 MS-6 | Colour, offset and "Show on all sheets" *(offset is editable; no colour or per-sheet choice)* | P1 |

### 11.3 Quick measure

- ✅ The Measure tool shows distance, ΔX, ΔY and angle. More clicks give a running total.
- 🟡 Closing the path shows area and perimeter. *(shows the area of the room under the cursor, not of the measured path)*
- ✅ With Select, `Ctrl` + drag on empty space measures without switching tools. Nothing is saved to the plan. *(`Ctrl` + drag works with any tool)*
- ❌ Selecting one item and hovering over another while holding `Ctrl` shows the gap between them.

### 11.4 Units

- ✅ Display in mm, cm or m. Switching changes the display only.
- ✅ Lengths show 0 decimals in mm, 1 in cm and 2 in m. Areas are in m² with 2 decimals.
- ✅ Values are rounded for display only. Calculations always use full precision.

---

## 12. Levels and антресоль (Mezzanine)

> ❌ Not started. One plan per project.

### 12.1 Levels

Remplanner treats антресоль as one of nine level types, next to the basement, storeys 1 to 4, mansard and attic. This spec keeps that idea and adds what a partial-height platform needs.

| ID | Requirement | Priority |
|---|---|---|
| ❌ LV-1 | Add, rename, reorder and delete levels: Подвал, Цокольный этаж, storeys, Антресоль, Мансарда, Чердак | P0 |
| ❌ LV-2 | When adding, choose: empty, copy base plan only, or full copy | P0 |
| ❌ LV-3 | Show the level below as a faint outline that can be snapped to | P0 |
| ❌ LV-4 | Each level has elevation and default ceiling height. Elevation is suggested from the level below | P0 |
| ❌ LV-5 | Stairs and floor openings appear on both levels they connect | P1 |
| 🟡 LV-6 | Plan variants: create from the current one, copying base plan, partitions, furniture or everything *(store API copies everything or nothing; no UI)* | P1 |
| ❌ LV-7 | Compare two variants side by side with areas and estimate totals | P2 |

### 12.2 Антресоль

A platform that covers part of a room and shares its walls.

| ID | Requirement | Priority |
|---|---|---|
| ❌ MZ-1 | "Add level → Антресоль" asks for the host level, clear height below and platform thickness | P0 |
| ❌ MZ-2 | Draw the platform as a rectangle or polygon, or pick an existing room. It snaps to host walls | P0 |
| ❌ MZ-3 | Host walls that reach this height appear automatically and cannot be edited here | P0 |
| ❌ MZ-4 | The host level shows the platform as a dashed outline with its clear height | P0 |
| ❌ MZ-5 | The app calculates headroom above and below, and warns when either is below an editable limit, default 1900 mm | P0 |
| ❌ MZ-6 | Railing along open edges, default height 1100 mm, suggested automatically | P1 |
| ❌ MZ-7 | Stairs or ladder linked to the host level, with a gap in the railing | P1 |
| ❌ MZ-8 | Own furniture, partitions and floor covering. Partitions default to the remaining height | P0 |
| ❌ MZ-9 | Items on the host level taller than the clear height are flagged when placed under the platform | P1 |
| ❌ MZ-10 | Platform area is listed separately and is not added to the host room's area. A switch includes it in the total | P0 |
| ❌ MZ-11 | The estimate includes platform area, railing length and stairs | P1 |

**Formulas**

```
platform floor elevation = host floor elevation + clear height below + platform thickness
headroom above           = host ceiling height - clear height below - platform thickness
```

**Example:** a 3200 mm ceiling, 2200 mm clear below and a 150 mm platform give a floor at +2350 mm and 850 mm of headroom. That is enough for a bed but not for standing, so the app warns.

**Антресольный шкаф.** In Russian the same word also means a storage cabinet above a door or wardrobe. That is a catalogue item in section 8.1 with a raised elevation, not a level.

---

## 13. Смета (Quantities and estimate)

> 🟡 Only per-room quantities exist (`src/model/quantities.ts`), shown in the room panel. No estimate, prices or XLSX.

Three views built from the same data:

1. **Объёмы и метражи:** measured quantities, no prices
2. **Работы:** labour lines with prices
3. **Материалы:** materials with waste, pack sizes and prices

Everything updates live as the plan changes.

### 13.1 Quantities

`H` is the ceiling height of the room. Only openings that touch the given wall are subtracted.

| Key | Quantity | Formula | Unit |
|---|---|---|---|
| ✅ `room.floorArea` | Floor area *(minus columns and boxes)* | Room outline − columns, ducts, full-height boxes | m² |
| ✅ `room.perimeter` | Perimeter | Sum of inner wall faces | m |
| ✅ `room.wallAreaGross` | Wall area, gross | Perimeter × H | m² |
| ✅ `room.wallAreaNet` | Wall area, net | Gross − doors, windows, passages | m² |
| ✅ `room.ceilingArea` | Ceiling area | Room outline | m² |
| ❌ `room.volume` | Volume | Floor area × H | m³ |
| 🟡 `room.skirting` | Skirting length *(perimeter minus door widths; no excluded sections)* | Perimeter − door and passage widths − excluded sections | m |
| ❌ `demolition.wallArea` | Walls to remove | Length × height − openings, by material | m² |
| ❌ `demolition.wallVolume` | Debris volume | Wall area × thickness | m³ |
| ❌ `demolition.count` | Doors, windows, radiators to remove | Count | pcs |
| ❌ `partition.length` | New partitions | Joined footprint area ÷ thickness | m |
| ❌ `partition.area` | New partitions | Length × height − openings, by material and thickness | m² |
| ❌ `opening.cut` | New openings in existing walls | Count, plus area by material | pcs, m² |
| ❌ `opening.count` | Doors and windows to install | Count by type and size | pcs |
| ❌ `opening.reveals` | Reveals (откосы) | 2 × height + width | m |
| ❌ `opening.sills` | Window sill boards | Width + 2 × side extension | m |
| ❌ `box.area` | Plasterboard boxes | Exposed faces | m² |
| ❌ `floor.area` | Covering | Laid area including doorways, by material | m² |
| ❌ `floor.pieces` | Boards or tiles | Section 10.4 | pcs |
| ❌ `floor.thresholds` | Threshold strips | Width of doorways between different coverings | m |
| ❌ `item.count` | Fixtures and furniture | Count by catalogue item | pcs |
| ❌ `mezzanine.area` | Platform | Platform outline | m² |
| ❌ `mezzanine.railing` | Railing | Path length | m |

Joined footprint area is used for partitions so that corners and T-joints are not counted twice.

### 13.2 Estimate rules

❌ Lines come from a data table, not from code. Adding a line means adding a rule.

```ts
interface EstimateRule {
  id: string
  section: 'demolition' | 'partitions' | 'openings' | 'flooring' | 'plumbing' | 'mezzanine' | 'other'
  kind: 'work' | 'material'
  title: LocalizedText
  unit: 'm2' | 'm' | 'm3' | 'pcs' | 'kg' | 'pack'
  source: string                                  // quantity key from 13.1
  where?: Record<string, string | number | boolean>
  factor: number                                  // units needed per unit of source
  wastePercent: number
  packSize?: number                               // round up to whole packs
  enabledByDefault: boolean
}
```

```
quantity = override ?? roundUp(source × factor × (1 + waste), packSize)
line     = quantity × price
total    = sum of lines + reserve % - discount %
```

### 13.3 Starting rules

Consumption values are common starting figures. All can be edited and should be checked against the supplier's data.

| Section | Work | Material and default consumption |
|---|---|---|
| ❌ Demolition | Remove wall, by material and thickness, m² | Rubbish bags, debris removal by m³ |
| ❌ Demolition | Remove door, window, radiator, fixture, pcs | None |
| ❌ Partitions | Build partition from ПГП, m² | Blocks 667 × 500 mm: 3 per m² |
| ❌ Partitions | Build partition from foam block, m² | Blocks 600 × 300 mm: 5.56 per m² |
| ❌ Partitions | Build brick partition 120 mm, m² | Bricks 250 × 120 × 65 mm with a 10 mm joint: 51.3 per m² |
| ❌ Partitions | Build plasterboard partition, m² | Sheets 2500 × 1200 mm: 0.667 per m² for one layer on both sides |
| ❌ Partitions | Build plasterboard box, m² | Sheets: 0.333 per m² |
| ❌ Openings | Cut opening, pcs | Lintel, pcs |
| ❌ Openings | Install door or window, pcs | Door or window set, foam |
| ❌ Openings | Finish reveals, sill boards, m | Panels, sill board |
| ❌ Flooring | Lay covering, by material and pattern, m² | Boards or tiles from section 10.4, underlay, adhesive, grout |
| ❌ Flooring | Install skirting and thresholds, m | Skirting in 2.5 m lengths, corners, threshold strips |
| ❌ Plumbing | Install fixture, by type, pcs | Fixture, connection kit |
| ❌ Mezzanine | Build platform, m²; railing, m; stairs, pcs | Entered by the user |

### 13.4 Requirements

| ID | Requirement | Priority |
|---|---|---|
| ❌ ES-1 | Quantities by room with totals, grouped by section | P0 |
| ❌ ES-2 | Edit prices in the table. Prices are saved in the project and can be exported as a price book for other projects | P0 |
| ❌ ES-3 | Currency per project, default TJS. No exchange rates, because that needs a network request | P0 |
| ❌ ES-4 | Override any quantity. Overridden cells are marked and can be reset | P0 |
| ❌ ES-5 | Add custom lines and sections | P0 |
| ❌ ES-6 | Clicking a line highlights the walls, rooms or items it came from. Selecting an object shows its lines | P1 |
| ❌ ES-7 | Switch off a line, section or room | P0 |
| ❌ ES-8 | Reserve and discount as percentages | P1 |
| ❌ ES-9 | Export XLSX in two forms: **blank for contractors** (quantities filled, prices empty) and **priced** | P0 |
| ❌ ES-10 | Exported XLSX keeps live formulas for line totals and sums | P1 |
| ❌ ES-11 | Export to PDF and CSV | P1 |
| ❌ ES-12 | Furniture is off by default. "Include in estimate" turns it into a shopping list with price and link | P1 |
| ❌ ES-13 | If a line has no price, the total says how many lines are missing one | P0 |

**Acceptance:** a 3600 × 2600 mm room with a 2700 mm ceiling and one 800 × 2000 mm door gives these values, with doorway covering set to "room B":

| Quantity | Value |
|---|---|
| Floor area | 9.36 m² |
| Perimeter | 12.40 m |
| Wall area, gross | 33.48 m² |
| Wall area, net | 31.88 m² |
| Skirting | 11.60 m |

---

## 14. Grouping

> ❌ Not started.

| ID | Requirement | Priority |
|---|---|---|
| ❌ GR-1 | Group any selection: furniture, plumbing, walls, columns, notes, dimensions | P0 |
| ❌ GR-2 | Nested groups with no depth limit | P0 |
| ❌ GR-3 | One click selects the group. Double-click or `Enter` goes inside; `Esc` goes up one level. Everything outside dims | P0 |
| ❌ GR-4 | `Ctrl` + click selects a single object inside a group directly | P0 |
| ❌ GR-5 | Move, rotate, mirror, copy, lock, hide, rename and delete the whole group | P0 |
| ❌ GR-6 | Groups can mix furniture and plumbing, and they work on every sheet | P0 |
| ❌ GR-7 | Objects panel with a tree: rename, drag to regroup, lock, hide, zoom to | P1 |
| ❌ GR-8 | Save a group to the library as a component, such as a full kitchen run or bathroom set | P1 |
| ❌ GR-9 | Component library shared by all projects on the device, with file export | P1 |
| ❌ GR-10 | Resize a group: either scale positions only and keep item sizes, or scale everything | P2 |
| ❌ GR-11 | Linked components: editing one updates all copies, with "Detach" | P2 |

### 14.1 Rules for walls in groups

- ❌ A grouped wall always brings its openings. An opening cannot be grouped without its wall.
- ❌ When a grouped wall shares a corner with a wall outside the group, the outside wall **stretches** to stay joined. Holding `Alt` while dragging **detaches** it instead.
- ❌ Room name, height and floor covering travel with the group when all walls of that room are in it. This makes "move the whole bathroom" one action.
- ❌ Copying a room group copies walls, openings, items, covering and room data.
- ❌ A group belongs to one level. Copying it to another level creates a new group.

**Acceptance**

- ❌ Select a bathroom with walls, toilet, bath and tile. Group it, rotate it by 90° and undo. The plan returns to exactly the same state in one step.
- ❌ In a group inside another group, every object can be reached by double-clicking.

---

## 15. Hotkeys and commands

### 15.1 Principles

- 🟡 Every action is a command in one registry: ID, title, group, default keys, availability and handler. Menus, tooltips, the palette and hotkeys all read from it. *(`src/commands.ts`; keyboard, palette, toolbar tooltips and context menu all read it)*
- 🟡 Letters are matched by **physical key** (`event.code`), so shortcuts work with a Russian keyboard layout. *(`src/keys.ts`)*
- ✅ Shortcuts are ignored while typing in a field, except `Esc`, `Enter` and file commands.
- ✅ Combinations the browser does not release are never used: `Ctrl+W`, `Ctrl+T`, `Ctrl+N`. `Alt` + digit is avoided because Chrome on Linux uses it to switch tabs.
- ✅ FloorSketch's existing keys keep their meaning.

### 15.2 Default keys

**Tools**

| Key | Tool | Key | Tool |
|---|---|---|---|
| ✅ `V` | Select | ✅ `H` | Pan |
| ✅ `W` | Wall | ❌ `Shift+W` | Balcony parapet |
| ❌ `P` | Partition | ❌ `B` | Plasterboard box |
| ✅ `R` | Room, rectangle | ✅ `Shift+R` | Room, polygon |
| ✅ `D` | Door | ❌ `O` | Passage without door |
| ✅ `N` | Window | ✅ `Shift+N` | Niche |
| ❌ `C` | Column | ❌ `Shift+B` | Ceiling beam |
| ❌ `S` | Stairs | ❌ `U` | Risers and utilities |
| ❌ `X` | Demolish | ❌ `Z` | Zone |
| ✅ `F` | Furniture catalogue | ❌ `J` | Plumbing catalogue |
| ❌ `K` | Floor covering | ❌ `Shift+K` | Skirting |
| ❌ `A` | Laying origin | ❌ `L` | Антресоль platform |
| ✅ `I` | Dimension | ✅ `M` | Measure |
| ✅ `T` | Text | ❌ `Shift+A` | Repeat last tool |

**Edit**

| Key | Action |
|---|---|
| ✅ `Ctrl+Z` | Undo |
| ✅ `Ctrl+Shift+Z`, `Ctrl+Y` | Redo |
| ✅ `Ctrl+C`, `Ctrl+X`, `Ctrl+V` | Copy, cut, paste at cursor |
| ✅ `Ctrl+Shift+V` | Paste in place |
| ✅ `Ctrl+D` | Duplicate |
| ✅ `Ctrl+A` | Select all on this sheet |
| ✅ `Delete`, `Backspace` | Delete |
| ✅ `Shift+[`, `Shift+]` | Rotate 90° left, right |
| ✅ `Shift+H`, `Shift+V` | Mirror horizontally, vertically |
| ✅ Arrows | Move by 10 mm |
| ✅ `Shift` + arrows | Move by 100 mm |
| ✅ `Ctrl` + arrows | Move by 1 mm |
| ❌ `Ctrl+]`, `Ctrl+[` | Bring forward, send backward |

**Groups and visibility**

| Key | Action |
|---|---|
| ❌ `Ctrl+G` | Group |
| ❌ `Ctrl+Shift+G` | Ungroup |
| ❌ `Enter` | Enter group, or edit the selected object |
| 🟡 `Esc` | Cancel, leave group, then clear selection *(cancels and clears the selection; no groups)* |
| ❌ `Shift+L` | Lock or unlock |
| ❌ `Shift+X` | Hide selection |
| ❌ `Ctrl+Shift+X` | Show everything hidden |

**View and navigation**

| Key | Action |
|---|---|
| ✅ `Space` + drag | Pan |
| ✅ `Shift+1` | Zoom to fit |
| ✅ `Shift+2` | Zoom to selection |
| ✅ `Shift+0` | Zoom to 1:100 |
| ✅ `=`, `-` | Zoom in, out |
| ❌ `[`, `]` | Previous, next sheet *(`[` `]` rotate the selection by 15° instead)* |
| ❌ `G` then `1` to `6` | Go to a sheet directly |
| ❌ `PageUp`, `PageDown` | Level above, below |
| ✅ `F3` | Snapping on or off |
| ✅ `Ctrl+'` | Grid on or off |
| ✅ `Shift+D` | Automatic dimensions on or off |
| ✅ `\` | Hide or show side panels |

**File and app**

| Key | Action |
|---|---|
| ✅ `Ctrl+S` | Save project file *(`.fplan`)* |
| ✅ `Ctrl+O` | Open project file |
| ✅ `Ctrl+E` | Export |
| ✅ `Ctrl+P` | Print |
| ✅ `Ctrl+K` | Command palette |
| 🟡 `Shift+/` | Shortcut list *(opens the command palette, which lists every key)* |

**While drawing or placing**

| Key | Action |
|---|---|
| ✅ Digits, then `Enter` | Set exact value |
| 🟡 `Tab` | Next value, or next dimension type *(`Tab` switches dimension type, and rotates furniture by 90°)* |
| 🟡 `Shift` | Constrain angle to 15° *(45° steps)* |
| 🟡 `Alt` | Suspend snapping *(only ignores walls in the furniture tool)* |
| ❌ `Space` (tap) | Flip door swing, or rotate the item by 90°. Holding it and dragging still pans *(`Space` only pans)* |
| 🟡 `Backspace` | Remove the last point, or the last typed digit *(removes the last typed digit, and the last point in the polygon room tool)* |
| ✅ `Esc` | Cancel the current shape; press again to return to Select |

✅ On macOS, `Ctrl` becomes `Cmd`.

### 15.3 Customisation

| ID | Requirement | Priority |
|---|---|---|
| ❌ HK-1 | Settings page lists every command with search. Click a key to record a new one | P1 |
| ❌ HK-2 | Conflicts are shown with the other command's name, and the user can replace or cancel | P1 |
| 🟡 HK-3 | Reset one or all, export and import as JSON *(`resetKeys`, `exportKeymap`, `importKeymap` in `src/keys.ts`; no UI yet)* | P1 |
| ✅ HK-4 | Tooltips and menus always show the current key | P0 |
| 🟡 HK-5 | Palette finds commands, catalogue items, rooms and levels in Russian and English *(commands only, English only)* | P0 |
| ❌ HK-6 | `Alt` + drag can be taken by some Linux window managers, so modifier keys can be rebound too | P2 |

---

## 16. Storage, import and export

### 16.1 Local storage

| ID | Requirement | Priority |
|---|---|---|
| ✅ ST-1 | Autosave to IndexedDB one second after the last change. Show "Saved" or the error | P0 |
| 🟡 ST-2 | Project list with preview, date and size: open, rename, duplicate, delete *(name, date and size; open, duplicate and delete; rename for the open project only; no preview)* | P0 |
| ✅ ST-3 | Ask the browser for persistent storage (`navigator.storage.persist()`) after the first save | P0 |
| ❌ ST-4 | Keep the last 10 snapshots per project, at most one every 10 minutes, with restore | P1 |
| ❌ ST-5 | If the same project is open in two tabs, the second opens read-only (Web Locks API) | P1 |
| ❌ ST-6 | Remind the user to save a file when a project has unsaved work older than 7 days | P1 |

Browser storage can be cleared by the user or the browser. Since there is no server copy, ST-3, ST-4 and ST-6 matter more here than in an online app.

### 16.2 Project file

- ✅ Extension `.fplan`: a zip with `project.json` and an `assets/` folder for underlay images.
- ✅ Includes everything: levels, variants, prices, custom items and components.
- ✅ Validated with zod on open. Errors name the problem and leave the current project untouched.

### 16.3 Import

| ID | Format | Priority |
|---|---|---|
| ✅ IM-1 | `.fplan` | P0 |
| ✅ IM-2 | FloorSketch `.json`: walls, openings, rooms, furniture, dimensions, notes, underlay. Take the schema from the FloorSketch source and check its Y-axis direction *(it is the native format)* | P1 |
| ❌ IM-3 | DXF: lines and polylines as a reference layer | P2 |

Remplanner's `.plan` is an internal, undocumented format. Importing it is not planned. Use a screenshot of the plan as an underlay instead.

### 16.4 Export

| ID | Format | Requirement | Priority |
|---|---|---|---|
| 🟡 EX-1 | PDF | One page per chosen sheet and level; A4 or A3; scale 1:50, 1:100 or fit; title block, legend, scale bar *(browser print to PDF, one page; A4, A3 or fit; 1:50 or 1:100; title block. No page per sheet or level, legend or scale bar)* | P0 |
| 🟡 EX-2 | PNG | Chosen resolution, optional transparent background *(150 or 300 DPI; no transparent background)* | P0 |
| 🟡 EX-3 | SVG | Clean layers named by sheet *(clean SVG; layers not named by sheet)* | P0 |
| ✅ EX-4 | DXF | Real size in millimetres, one DXF layer per object type *(layers WALLS, WALLS_NEW, WALLS_DEMOLISH, HATCH, OPENINGS, FURNITURE, ROOMS, DIMENSIONS, ANNOTATIONS)* | P1 |
| ❌ EX-5 | XLSX, CSV | Estimate from section 13 | P0 |

➖ **Cyrillic in PDF:** jsPDF's built-in fonts have no Cyrillic letters. Embed a font with Cyrillic, such as Inter or PT Sans, or Russian text will come out broken. This needs an automated test. *(does not apply yet: PDF is made by the browser, which renders Cyrillic)*

---

## 17. Interface

```
+------------------------------------------------------------------+
| Name v | Undo Redo |  Base  Partitions  Furniture  ...  | Export  |
+----+---------------------------------------------+---------------+
|    |                              Level v         |  Properties   |
| T  |                              Variant v       |               |
| o  |                                              |               |
| o  |                 Canvas                       +---------------+
| l  |                                              |  Objects      |
| s  |                                              |  (tree)       |
|    |                                              |               |
+----+---------------------------------------------+---------------+
| Coordinates | Snap | Dimensions | Grid | Zoom | Units | Saved     |
+------------------------------------------------------------------+
```

| ID | Requirement | Priority |
|---|---|---|
| ❌ UI-1 | Toolbar shows only the tools of the active sheet. Pressing another sheet's hotkey switches to that sheet | P0 |
| 🟡 UI-2 | Options bar for the active tool: thickness, material, size and pattern. Last values are remembered *(options bar for doors, windows and niches)* | P0 |
| ✅ UI-3 | Right-click menu for every object, with the most common actions first | P0 |
| 🟡 UI-4 | Visibility menu for each sheet, like Remplanner's eye button *(one layers panel with show and lock, no sheets)* | P0 |
| ❌ UI-5 | Russian and English, with instant switching *(English only)* | P0 |
| ✅ UI-6 | Light and dark themes. Export is always light | P1 |
| 🟡 UI-7 | First start opens an empty plan with one hint. No tour, video or sign-up *(opens an empty plan; no first-start hint)* | P0 |
| ❌ UI-8 | Problems panel: open walls, overlaps, openings that do not fit, low headroom | P1 |
| ✅ UI-9 | Destructive actions use undo instead of confirmation, except deleting a project | P0 |

---

## 18. Non-functional requirements

| Area | Target |
|---|---|
| Reference plan | 5 rooms, 40 walls, 25 openings, 200 items, 5 tiled floors, 3 levels |
| ❔ Dragging and panning | 60 fps on the reference plan, on a mid-range laptop |
| ❔ Recalculating rooms after a wall edit | Under 16 ms |
| ❌ Covering layout, 20 m² with 1200 × 180 mm boards | Under 30 ms |
| ❌ Covering layout, 20 m² of 70 mm mosaic | Under 300 ms, in a worker |
| ❔ First load | Under 350 KB of compressed JavaScript. PDF, DXF and XLSX code loads on first use |
| ✅ Offline | Works fully after the first visit *(PWA)* |
| ❔ Browsers | Last two versions of Chrome, Edge, Firefox and Safari |
| ❔ Screen | 1280 × 720 and larger |
| ❔ Security | Strict Content Security Policy, no external hosts, imported SVG sanitised |
| ❔ Accessibility | All panels usable by keyboard, visible focus, text contrast at least 4.5:1 |
| ✅ Hosting | Static files: Vercel, GitHub Pages or a local server |

---

## 19. Testing

🟡 **Unit tests** cover everything in `core/`. Required cases: *(unit tests cover `src/geometry` and `src/model`)*

- ✅ Wall joins: L, T, X, acute angles, different thicknesses, curved to straight
- ✅ Room detection: nested rooms, shared walls, open loops, a wall ending inside a room
- ✅ Area, perimeter and deductions
- ❌ Each laying pattern at 0°, 45° and 30°
- ❔ Transaction followed by undo returns an identical document
- ✅ Migration of a sample file from every earlier schema version *(`model/__tests__/project.test.ts`)*

**Reference fixture.** The plan currently open in FloorSketch works as a first regression test because both apps must agree on it:

- ❌ Outside 19000 × 14000 mm, 400 mm walls, with a notch on the right side
- ❌ Inside 18200 × 13200 mm, minus a 3000 × 5200 mm notch
- ❌ Expected: 8 walls, 1 room, 224.64 m², inner perimeter 68.80 m

❌ **Property-based tests:** for random room shapes, the areas of full and cut pieces plus joints equal the covered area within 1 mm².

**End-to-end tests** in Playwright:

1. 🟡 Draw a room by typing sizes, add a door, name the room *(typed room sizes and doors are tested separately; no room naming)*
2. ❌ Demolish part of a wall, add a partition, compare before and after
3. ❌ Place, group, rotate and undo a bathroom
4. ❌ Lay a floor, move the origin, check the estimate
5. ❌ Add an антресоль and check the headroom warning
6. ✅ Reload the page, confirm nothing is lost, and undo
7. ❌ Run the main tool hotkeys with a Russian keyboard layout
8. ❌ Export PDF and confirm that Russian text is readable

---

## 20. Delivery order

Each stage ends with something usable.

| Stage | Contents | Done when |
|---|---|---|
| ✅ **0. Core** | Document model, transactions, undo, autosave, project file, canvas, snapping, command registry *(done on branch `rebuild`)* | A line can be drawn, undone, saved and reopened |
| 🟡 **1. Base plan** | Walls, rooms, openings, columns, risers, dimensions, underlay *(no risers, beams or floor openings)* | A real apartment can be traced and measured |
| 🟡 **2. Partitions** | Status, demolition, partition materials, boxes, zones, before and after views *(wall status, whole-wall demolition and boxes only)* | Both versions of the plan show correct areas |
| 🟡 **3. Items** | Catalogue, furniture, plumbing, search, custom items, **grouping** *(catalogue, search and furniture done; no custom items or grouping)* | A furnished plan can be made faster than in Remplanner |
| ❌ **4. Floors** | Materials, patterns, origin, zones, doorways, skirting | Section 10.4 acceptance values match |
| ❌ **5. Estimate** | Quantities, rules, prices, XLSX | Section 13.4 acceptance values match |
| ❌ **6. Levels** | Levels, антресоль, stairs links, variants | A platform with bed, railing and ladder can be planned |
| 🟡 **7. Finish** | PDF, DXF, FloorSketch import, hotkey settings, localisation check, offline mode *(print-to-PDF, DXF and offline mode done; no hotkey settings or localisation)* | All P0 and P1 items are closed |

Grouping and the command registry affect selection, tools and undo, so they need to be designed in stage 0 even where the interface comes later.

**Reusing FloorSketch.** Its production build shows Vue, Pinia, Tailwind, a single SVG canvas, IndexedDB and labelled transactions, which is the same approach as this spec. Port its geometry, snapping, dimension and export code into `core/` and `io/` where the source allows, and replace the document model with section 4.

---

## 21. Open questions

Each has a default, so work can start without an answer.

| # | Question | Default |
|---|---|---|
| 1 | Does "антресоль" mean the level, the storage cabinet, or both? | Both: level in section 12, cabinet in section 8 |
| 2 | New repository, or continue FloorSketch? | New repository, porting FloorSketch code |
| 3 | Product name? | "Floor Planner" until decided |
| 4 | Default currency and interface language? | TJS and Russian |
| 5 | Should wall finishes be next after v1? They are the largest gap in the estimate. | Yes, before 3D |
| 6 | Is 3D wanted at all? | Not in v1. The model already stores the heights it needs |