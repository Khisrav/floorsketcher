# FloorSketch

A precise, browser-only 2D floor plan editor. Vue 3 + Vite + TypeScript + Pinia + Tailwind CSS, rendered as
plain SVG. No backend, no accounts, no analytics, no network requests at runtime: projects autosave to
IndexedDB on your device and can be saved/opened as `.floorsketch.json` files. Installable as a PWA and works
offline.

```bash
npm install
npm run dev        # development server
npm test           # Vitest unit tests (geometry, model, stores, export)
npm run test:e2e   # Playwright tests driving the real UI (builds + serves a production snapshot)
npm run build      # type-check + production build (with service worker)
npm run preview    # serve the production build
```

## Using it

| Tool | Key | Notes |
|---|---|---|
| Select | V | Click / Shift+click, drag empty space to box-select (→ window, ← crossing), drag to move, handles to edit wall ends |
| Wall | W | Click points; type a length + Enter for an exact segment (`5400`, `3.2m`, `2400+150`, `4000<90` = length<angle); Shift = 45° lock; Enter/Esc/double-click finishes; clicking the first point closes the loop |
| Room (rectangle) | R | Two corners or typed width then height; Alt while finishing draws 4 walls instead |
| Room (polygon) | — | Click points, Enter / click first point to close, Backspace removes last point |
| Door / Window | D / N | Hover a wall, click to place; type a number to set the width; Shift / F flips the hinge |
| Dimension | I | Two points, then place the line; keep clicking to chain; Tab cycles aligned / horizontal / vertical |
| Text | T | Click to place, click existing text to edit |
| Measure | M | Click-click; shows length, Δx, Δy, angle and running total; hover a room for its area |
| Pan | H | Also Space+drag or middle mouse anywhere; wheel zooms to the cursor |

Furniture (bed, sofa, table, toilet, sink, bath, stove) comes from the library button at the bottom of the
toolbar; near a wall it snaps flush with its back to the wall. `[` / `]` rotate by 15° (Tab = 90° while placing).

Other shortcuts: Ctrl+K command palette, Ctrl+Z / Ctrl+Shift+Z undo/redo, Ctrl+C / X / V / D copy, cut, paste,
duplicate, Ctrl+A select all, Delete, arrows nudge (Shift = ×10), Shift+H / Shift+V mirror, F3 toggle snapping,
Ctrl+' toggle grid, Shift+1 zoom to fit, Shift+0 zoom to 1:100, Ctrl+S save file, Ctrl+O open file.

Walls stay connected while you edit: moving, rotating, mirroring or nudging walls (and paste-at-cursor)
splits and joins them wherever they end on or cross other walls, and renamed rooms keep their names when
their outline changes. Offset pastes and Ctrl+D duplicates join on their first move.

Snapping (with on-canvas indicators): grid, endpoints, midpoints, wall intersections, perpendicular, on-wall,
and 45° angle lock with Shift.
Tracking guides: the cursor lines up horizontally/vertically with nearby wall endpoints and with the point
the current segment started from (dotted guides; two guides lock to their crossing; a guide crossing a wall
snaps onto it; with Shift the 45° ray stops on a guide). Toggle with "Track" in the status bar. Units: mm (default), cm or m — status bar or palette.

Export (top-right): PNG (150/300 dpi), SVG, Print/PDF (browser print dialog) at 1:50 or 1:100 on A4/A3 or
fit-to-drawing with a title block, and DXF (via maker.js, layers WALLS, OPENINGS, FURNITURE, ROOMS, DIMENSIONS,
ANNOTATIONS).

## Code layout

See [ARCHITECTURE.md](ARCHITECTURE.md). Highlights:

- `src/geometry` — pure, unit-tested geometry: mitered wall joins (corners, T- and X-junctions), room (face)
  detection with clear-area calculation, snapping.
- `src/stores` — Pinia stores: `document` (entities + transactions), `history` (command stack), `selection`,
  `tool`, `view`.
- `src/tools` — one module per tool with pointer down/move/up handlers; `engine.ts` routes input and dynamic
  (typed) input.
- `src/model` — wall-graph operations, editing transforms, clipboard, openings/dimensions/rooms/blocks helpers.
- `src/export` — standalone SVG renderer (also used for PNG and print) and DXF writer.
