# Missing features: FloorSketch vs RemPlanner

A gap list comparing FloorSketch with [RemPlanner](https://remplanner.ru/planner/), a Russian online
apartment planner. It is built from two screenshots of RemPlanner (the *Перегородки* / partitions and
*Мебель* / furniture tabs), RemPlanner's help pages, and FloorSketch's current code.

RemPlanner feels good to use mostly because **measurements show up wherever you'd look for them**, with
nothing to set up first. Section 1 covers that and is the most important part of this list.

> **Status (2026-12-11):** sections 1–4 are done except 1.9 (needs project stages, 5).
> Auto dimensions are on by default for new plans; existing plans keep their setting (Dims menu in the status bar).
> Wall hatching is on for every plan (Document panel → Hatched walls).

**Effort:** 🟢 quick win (hours–a day) · 🟡 medium (days) · 🔴 large (a subsystem)

Each item says what RemPlanner does → what FloorSketch does today → where the change would go.

---

## 1. Measurements everywhere ⭐ top priority

| # | Feature | RemPlanner | FloorSketch today | Effort |
|---|---|---|---|---|
| 1.1 | ✅ **Interior wall-face lengths per room** | Each room's inner faces carry their own dimension line just inside the wall (461, 156, 121, 270, 170, 192…). | None. Room panel shows area + perimeter only. | 🟡 |
| 1.2 | ✅ **Exterior dimensions on all 4 sides** | Outer face of the building dimensioned on top, bottom, left and right. | `computeAutoDimensions` (`src/model/autodims.ts`) draws only **bottom + right** bbox chains, at wall-node x/y positions. | 🟢 |
| 1.3 | ✅ **Opening chains along walls** | Outer chains break at every opening: `501 \| 156 \| 451`, `66 \| 120 \| 159 \| 120 \| 442`. The opening width gets its own segment. | Auto chains ignore openings. Opening gaps show only while placing a door/window (`src/tools/door.ts`). | 🟢 |
| 1.4 | ✅ **Jamb / reveal ticks on openings** | Small `17 \| 17` dims on both sides of each window showing the reveal depth. | None. | 🟢 |
| 1.5 | ✅ **Wall-thickness labels** | Partition thickness written on the wall (20, 50, 26/27). | Thickness only in the Wall props panel. | 🟢 |
| 1.6 | ✅ **Room tag with ceiling height** | Room label = `H=270` + `S=22.05 м²` in boxed pills. | Room label = name + area (`roomLabel` in `src/model/rooms.ts`). No height in the model. | 🟢 (needs 3.1) |
| 1.7 | ✅ **Opening height tags** | Doors: `H=210`. Windows: `H=150  H под.=85` (height + sill height), drawn beside the opening. | `Opening` has no height or sill fields. | 🟢 (needs 2.1) |
| 1.8 | ✅ **Furniture size + distance-to-wall dims** | On the furniture tab every item shows its width × depth (120/70, 160/200, 60/60). Distances to the nearest walls appear too (47, 45, 50). Ctrl-select shows them on demand. | Size only in the Block props panel. No distance-to-wall. | 🟡 |
| 1.9 | **Per-stage default dimensions** | Each tab shows the dims that matter for it: walls on the source plan, furniture on Мебель, socket-to-wall on Розетки. | One global "auto dimensions" toggle. | 🟡 (needs 5) |
| 1.10 | ✅ **Hide a single auto dimension / "always show wall distances" toggle** | Context-menu "hide this dimension". An eye-menu toggles wall-distance visibility. | Auto dims are all-or-nothing and can't be selected. | 🟢 |
| 1.11 | ✅ **Quick measure with a modifier** | Hold Ctrl with any tool to measure temporarily, without leaving a dimension. | Separate Measure tool (M). **Partial.** | 🟢 |
| 1.12 | ✅ **Dims stay readable on walls** | Dimension text sits on a white pill over the hatch. | Mostly fine. Check it again once hatching (4.1) exists. | 🟢 |

**Model idea:** derive these dims the way `autodims.ts` already does: computed, never stored, `auto-` ids.
Then add a per-id "hidden auto dims" set to `DocSettings` and a dims-visibility menu to the status bar.
Interior face lengths can come from `detectedRooms[].innerPolygon` edges, offset inward.

---

## 2. Openings

| # | Feature | RemPlanner | FloorSketch today | Effort |
|---|---|---|---|---|
| 2.1 | ✅ **Height & sill height** | Door height (210), window height (150) and sill height above the floor (85), all editable. | `Opening` = width, offset, hinge, side. | 🟢 |
| 2.2 | ✅ **More door types** | Bi-fold / double wardrobe doors (left of screenshot 1), double doors, sliding / pocket doors, plain doorway with no leaf, balcony door. | `OpeningKind = 'door' \| 'window'`, single leaf only. | 🟡 |
| 2.3 | ✅ **Window details** | Sill projection/overhang, reveal depth (drag the orange arrows), reveal angle. Window drawn as a frame with glass lines and end ticks. | Simple window symbol, no sill or reveal parameters. | 🟡 |
| 2.4 | ✅ **Set size before placing** | Width/height preset in a top-left menu before you click. | Type a number while hovering. **Partial.** | 🟢 |

---

## 3. Rooms

| # | Feature | RemPlanner | FloorSketch today | Effort |
|---|---|---|---|---|
| 3.1 | ✅ **Ceiling height** | Global room height, set from any room's marker. | None. | 🟢 |
| 3.2 | ✅ **Wall / floor / ceiling areas per room** | Wall area net of openings, floor area, ceiling area, perimeter for skirting. | Area + perimeter of the floor polygon. | 🟡 (needs 2.1, 3.1) |
| 3.3 | ✅ **Room types** | Balcony/loggia (no doors or windows allowed inside), floor zones, raised floor level. | Name only. | 🟡 |

---

## 4. Walls & structure

| # | Feature | RemPlanner | FloorSketch today | Effort |
|---|---|---|---|---|
| 4.1 | ✅ **Hatched wall fill** | Diagonal hatching on walls, the standard drafting look. | Solid fills that differ by wall type (`WallsLayer.vue`, `plan-svg.ts`). | 🟢 |
| 4.2 | ✅ **Existing / new / demolished walls** | Demolition tab marks walls to remove. Partitions tab adds new walls in a separate style. | One wall state. | 🟡 (ties into 5) |
| 4.3 | ✅ **Niches, columns, drywall (GKL) boxes** | Niche in a wall, GKL boxes with their own height. | None. | 🟡 |
| 4.4 | ✅ **Wall height** | Comes from room height; GKL boxes have their own. | None. | 🟢 |
| 4.5 | ✅ *Curved walls* | **Not supported in RemPlanner either.** Adding them would give FloorSketch an edge. | None. | 🔴 |

---

## 5. Project stages ("sheets")

RemPlanner's main organising idea is one plan seen through a row of tabs, filled in order:

> Исходный план (source plan) → Демонтаж (demolition) → Перегородки (partitions) → Помещения (rooms) →
> Радиаторы (radiators) → Мебель (furniture) → Сантехника (plumbing) → Водоснабжение (water) → Розетки
> (sockets) → Выключатели (switches) → Освещение (lighting) → Электропроводка (wiring) → Полы / Потолки /
> Отделка стен (floors / ceilings / wall finishes)

Each tab has its own toolbar and its own default dimensions. Entities from other tabs are dimmed or hidden.
Each tab also prints as its own sheet.

FloorSketch has 4 layers (walls, openings, furniture, annotations) with show/lock toggles. That's similar,
but it isn't a workflow. 🔴

---

## 6. Library & building services

| # | Feature | RemPlanner | FloorSketch today | Effort |
|---|---|---|---|---|
| 6.1 | **Big categorised catalogue + search** | ~4,000 items: sofas, beds, kitchen units, wardrobes, washing machine, shower tray, basin, toilet, appliances… Left sidebar of category icons. | **Done (2026-12-11):** 116 sized items in 9 categories over 33 drawn kinds (`model/catalog.ts`); category sidebar, search across names, Russian synonyms and sizes (F key). | ✅ (more items = more rows) |
| 6.2 | **Sockets & switches** | Mount height, auto-grouping into multi-gang frames, up to 3 heights on one vertical line. | None. | 🟡 |
| 6.3 | **Lighting + switch→light links** | Bendable, recolourable link lines from switches to lights. | None. | 🟡 |
| 6.4 | **Wiring & cable totals** | Cable lengths calculated automatically. | None. | 🔴 |
| 6.5 | **Radiators, water / drain points** | Dedicated tabs. | None. | 🟡 |

---

## 7. Views

| # | Feature | RemPlanner | FloorSketch today | Effort |
|---|---|---|---|---|
| 7.1 | **Wall elevations ("Стены")** | Click a room to see each wall face, numbered, with openings and finishes. | None. | 🔴 |
| 7.2 | **3D view** | Materials, colours, camera. | None. | 🔴 |
| 7.3 | **Rotate / mirror whole plan** | Global plan rotation. | Rotate/mirror the selection (Ctrl+A first). **Partial.** | 🟢 |
| 7.4 | **Zoom slider + pan arrow buttons** | Bottom-right zoom slider with ± and arrow buttons. | Wheel zoom, Shift+1 fit, Shift+0 = 1:100. | 🟢 |
| 7.5 | **Hotkey help overlay** | "Быстрые клавиши" link opens a cheat-sheet. | Shortcuts listed in the Ctrl+K palette. **Partial.** | 🟢 |

---

## 8. Floors & plan variants

- **Floors** dropdown ("1-й этаж"). 🟡
- **Plan variants** ("Планировка 1"), created as a full or partial copy, to compare layouts side by side. 🟡

FloorSketch: one plan per document. A workaround is saving several JSON files.

---

## 9. Finishes & estimates

| # | Feature | Effort |
|---|---|---|
| 9.1 | Floor coverings with tile layout (start point, direction, joint width, pattern) | 🔴 |
| 9.2 | Wall finishes, including multi-layer and split zones; ceiling types (drop, floating, shadow gap) | 🔴 |
| 9.3 | **Quantity takeoff**: wall/floor/ceiling areas, perimeters, skirting, openings, glazing, cable. Filter by floor/room. | 🟡 (a basic room/wall/opening schedule is a 🟢 first step) |
| 9.4 | Priced repair estimate + materials spec, exported to Excel | 🔴 |

---

## 10. Export & print

| # | Feature | RemPlanner | FloorSketch today | Effort |
|---|---|---|---|---|
| 10.1 | **PDF album** | One sheet per stage. Pick which sheets, orientation and styling. | One sheet with a title block. | 🟡 (needs 5) |
| 10.2 | **Larger paper** | A4 → A0. | A4, A3, fit (`PaperChoice` in `plan-svg.ts`). | 🟢 |
| 10.3 | DWG | Paid tiers. | DXF (free). | 🔴 / skip |
| 10.4 | Schedules in print | Room/opening tables. | None. | 🟢 (after 9.3) |

---

## 11. Misc

| # | Feature | Effort | Note |
|---|---|---|---|
| 11.1 | **Background image underlay** to trace a scanned plan, with scale calibration from two points | ✅ | **Done (2026-12-11):** Document panel → Underlay (import, opacity, width, rotation, Calibrate, Move); saved in the project, never printed. Images only (export a PDF page as PNG first). |
| 11.2 | Comments / notes attached to items, plus project-wide notes | ✅ | **Done (2026-12-11):** Note field on walls, rooms, openings, furniture, dimensions; marker on the plan (hover = text); project notes + clickable list of item notes in the Document panel. Not printed yet. |
| 11.3 | Inch / imperial units | 🟢 | `Units` = mm / cm / m |
| 11.4 | Configurable hotkeys | 🟡 | |
| 11.5 | Context menu on right-click (size, hinge, hide dim, height…) | ✅ | **Done (2026-12-11):** select tool only (drawing tools keep right-click = finish/reset). |
| 11.6 | Share link (read-only / edit) | — | **Out of scope**: needs a backend. A static read-only HTML export would be a possible substitute. |

---

## 12. Where FloorSketch is already ahead

Keep these when adopting RemPlanner ideas:

- **Typed / dynamic input** for lengths and angles (`5400`, `4000<90`, `2400+150`). RemPlanner can only type a
  wall's length from a context menu, and only when one end is free.
- **Unlimited undo/redo.** RemPlanner keeps 10 steps in 2D and resets history when you switch to 3D.
- **Tracking guides**, rich snapping, and walls that auto-split and join on edit.
- **Command palette** (Ctrl+K), box/crossing selection, mirror and rotate on any selection.
- **Chained manual dimensions** with aligned/horizontal/vertical modes.
- **Offline, no account, local-first**, PWA. **Free DXF.**

---

## Suggested order

Quick wins that give most of the "measurements everywhere" feel:

1. **2.1 + 1.7**: opening height and sill height, plus the `H=210` / `H=150 H под.=85` tags.
2. **3.1 + 1.6**: ceiling height and the `H=270 / S=…` room tag.
3. **1.2 + 1.3 + 1.4**: auto exterior chains on all four sides, broken at openings, with jamb ticks.
4. **1.1**: interior wall-face lengths per room.
5. **4.1 + 1.5**: wall hatching and partition-thickness labels.
6. **1.8**: furniture size + distance-to-wall dims on select.

After those: 11.1 (underlay), 6.1 (bigger library), 2.2 (door types), 9.3 (quantity schedule), then the stage
system (5), which unlocks 1.9 and 10.1.
