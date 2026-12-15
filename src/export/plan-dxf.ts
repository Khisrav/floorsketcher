// DXF export via maker.js. World mm; DXF is y-up so every y is negated.
// Layers: WALLS, WALLS_NEW, WALLS_DEMOLISH, HATCH, OPENINGS, FURNITURE, ROOMS, DIMENSIONS, ANNOTATIONS.
// Hatching is written as plain LINEs on HATCH (maker.js has no HATCH entity).
// maker.js writes lines/arcs as LINE/ARC and connected chains as (old-style) POLYLINE entities (it has no
// LWPOLYLINE writer), and captions as TEXT. TEXT height is per layer (not per entity), so annotation
// notes of different sizes all use one height (the median-ish default of 250 mm), and the multi-line
// room label is written as two or three TEXT entities (name, area, ceiling height).
import makerjs from 'makerjs'
import type { FloorDocument, Vec2 } from '../model/types'
import { buildScene } from './scene'
import { WALL_HATCH, type WallGroup } from '../model/defaults'
import { hatchSegments } from '../geometry/polygon'

type Pt = [number, number]
const P = (p: Vec2): Pt => [p.x, -p.y]
const deg = (r: number) => (r * 180) / Math.PI
const norm360 = (a: number) => ((a % 360) + 360) % 360

export const DXF_LAYERS = ['WALLS', 'WALLS_NEW', 'WALLS_DEMOLISH', 'HATCH', 'OPENINGS', 'FURNITURE', 'ROOMS', 'DIMENSIONS', 'ANNOTATIONS'] as const
/** Hatch spacing at k = 1 (world mm: 1.2 mm on paper at 1:100). */
const HATCH_SPACING = 120

const LAYER_OPTIONS = {
  WALLS: { color: 7 },
  WALLS_NEW: { color: 30 },
  WALLS_DEMOLISH: { color: 1 },
  HATCH: { color: 8 },
  OPENINGS: { color: 3 },
  FURNITURE: { color: 8 },
  ROOMS: { color: 5, fontSize: 200 },
  DIMENSIONS: { color: 1, fontSize: 180 },
  ANNOTATIONS: { color: 2, fontSize: 250 },
}

function dedupe(pts: Pt[]): Pt[] {
  const out: Pt[] = []
  for (const p of pts) {
    const q = out[out.length - 1]
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push(p)
  }
  if (out.length > 1 && Math.hypot(out[0]![0] - out[out.length - 1]![0], out[0]![1] - out[out.length - 1]![1]) < 1e-6) out.pop()
  return out
}

function line(a: Pt, b: Pt, layer: string): makerjs.IPathLine {
  const l: makerjs.IPathLine = new makerjs.paths.Line(a, b)
  l.layer = layer
  return l
}

function caption(text: string, center: Pt, angleDeg: number, layer: string): makerjs.IModel {
  const a = (angleDeg * Math.PI) / 180
  const d: Pt = [Math.cos(a) * 50, Math.sin(a) * 50]
  const anchor: makerjs.IPathLine = new makerjs.paths.Line([center[0] - d[0], center[1] - d[1]], [center[0] + d[0], center[1] + d[1]])
  anchor.layer = layer
  return { caption: { text, anchor } }
}

/** DXF TEXT is plain ASCII-friendly; replace the superscript two and the multiplication sign. */
const ascii = (s: string) => s.replace(/²/g, '2').replace(/×/g, 'x').replace(/[^\x20-\x7e]/g, '?')

export function generateDxf(doc: FloorDocument): string {
  const scene = buildScene(doc)
  const models: Record<string, makerjs.IModel> = {}
  const add = (layer: string, name: string, m: makerjs.IModel) => {
    const root = (models[layer] ??= { layer, models: {} })
    root.models![name] = m
  }
  // make sure every layer exists (and shows up in the LAYER table)
  for (const l of DXF_LAYERS) models[l] = { layer: l, models: {} }

  const WALL_LAYER: Record<WallGroup, string> = { exterior: 'WALLS', interior: 'WALLS', partition: 'WALLS', parapet: 'WALLS', new: 'WALLS_NEW', demolish: 'WALLS_DEMOLISH' }
  const hatch = (poly: Vec2[], g: WallGroup, name: string) => {
    const h = WALL_HATCH[g]
    if (!scene.hatch || !h) return
    const paths: Record<string, makerjs.IPath> = {}
    hatchSegments(poly, HATCH_SPACING * h.k, h.angle).forEach((l, j) => (paths['h' + j] = line(P(l.a), P(l.b), 'HATCH')))
    add('HATCH', name, { paths })
  }
  scene.walls.forEach((w, i) => {
    const pts = dedupe(w.polygon.map(P))
    if (pts.length < 3) return
    add(WALL_LAYER[w.group], 'w' + i, new makerjs.models.ConnectTheDots(true, pts))
    hatch(w.polygon, w.group, 'w' + i)
  })
  scene.structure.forEach((st, i) => {
    const pts = dedupe(st.polygon.map(P))
    if (pts.length < 3) return
    const m: makerjs.IModel = new makerjs.models.ConnectTheDots(true, pts)
    if (st.kind === 'box' && pts.length === 4) m.paths = { ...m.paths, x0: line(pts[0]!, pts[2]!, 'WALLS'), x1: line(pts[1]!, pts[3]!, 'WALLS') }
    add('WALLS', 's' + i, m)
    if (st.kind === 'column') hatch(st.polygon, 'exterior', 's' + i)
  })

  scene.openings.forEach((o, i) => {
    const paths: Record<string, makerjs.IPath> = {}
    const cut = dedupe(o.cut.map(P))
    // the cut rectangle's long edges are the wall faces: drawing them closes the opening
    o.lines.forEach((l, j) => (paths['l' + j] = line(P(l.a), P(l.b), 'OPENINGS')))
    if (cut.length === 4 && o.kind !== 'niche') {
      paths.c0 = line(cut[0]!, cut[1]!, 'OPENINGS')
      paths.c1 = line(cut[2]!, cut[3]!, 'OPENINGS')
    }
    o.arcs.forEach((a, j) => {
      // y-flip turns a CW-on-screen sweep into CCW with angles negated
      const start = norm360(deg(-Math.max(a.start, a.end)))
      const arc: makerjs.IPathArc = new makerjs.paths.Arc(P(a.center), a.radius, start, start + 90)
      arc.layer = 'OPENINGS'
      paths['a' + j] = arc
    })
    add('OPENINGS', 'o' + i, { paths })
  })

  scene.blocks.forEach((sb, i) => {
    const b = sb.block
    const m: makerjs.IModel = { models: {} }
    sb.paths.forEach((p, j) => {
      let sub = makerjs.importer.fromSVGPathData(p.d)
      sub = makerjs.model.mirror(sub, false, true) // importer flips y: back to svg-local (lx, ly)
      m.models![`p${j}`] = sub
    })
    let t = m
    if (b.mirrored) t = makerjs.model.mirror(t, true, false)
    t = makerjs.model.rotate(t, b.rotation || 0, [0, 0])
    t = makerjs.model.moveRelative(t, [b.x, b.y])
    t = makerjs.model.mirror(t, false, true) // world y-down -> DXF y-up
    add('FURNITURE', 'b' + i, t)
  })

  scene.rooms.forEach((r, i) => {
    const pts = dedupe(r.polygon.map(P))
    if (pts.length < 3) return
    const m: makerjs.IModel = new makerjs.models.ConnectTheDots(true, pts)
    const at = P(r.at)
    m.models = {
      name: caption(ascii(r.name), [at[0], at[1] + 120], 0, 'ROOMS'),
      area: caption(ascii(r.areaText), [at[0], at[1] - 160], 0, 'ROOMS'),
    }
    if (r.heightText) m.models.height = caption(ascii(r.heightText), [at[0], at[1] - 380], 0, 'ROOMS')
    add('ROOMS', 'r' + i, m)
  })

  scene.dimensions.forEach((d, i) => {
    const m: makerjs.IModel = { paths: {}, models: {} }
    d.segs.forEach((s, j) => (m.paths!['s' + j] = line(P(s.a), P(s.b), 'DIMENSIONS')))
    d.ticks.forEach((s, j) => (m.paths!['t' + j] = line(P(s.a), P(s.b), 'DIMENSIONS')))
    d.labels.forEach((l, j) => (m.models!['l' + j] = caption(ascii(l.text), P(l.at), -l.angle, 'DIMENSIONS')))
    add('DIMENSIONS', 'd' + i, m)
  })

  scene.tags.forEach((t, i) => add('DIMENSIONS', 'g' + i, caption(ascii(t.text), P(t.center), -t.angle, 'DIMENSIONS')))

  scene.texts.forEach((t, i) => {
    const m: makerjs.IModel = { models: {} }
    const a = (t.rotation * Math.PI) / 180
    const ux = Math.cos(a)
    const uy = Math.sin(a) // y-down unit vectors along the text and along "down" (-uy, ux)
    t.lines.forEach((ln, j) => {
      const half = (ln.length * t.size * 0.55) / 2
      const dy = j * t.size * 1.2 - t.size * 0.35
      const cx = t.at.x + ux * half - uy * dy
      const cy = t.at.y + uy * half + ux * dy
      m.models![`l${j}`] = caption(ascii(ln), P({ x: cx, y: cy }), -t.rotation, 'ANNOTATIONS')
    })
    add('ANNOTATIONS', 't' + i, m)
  })

  const root: makerjs.IModel = { models: {}, units: makerjs.unitType.Millimeter }
  for (const l of DXF_LAYERS) root.models![l] = models[l]!
  return makerjs.exporter.toDXF(root, {
    units: makerjs.unitType.Millimeter,
    usePOLYLINE: true,
    layerOptions: LAYER_OPTIONS,
    accuracy: 0.001,
  })
}
