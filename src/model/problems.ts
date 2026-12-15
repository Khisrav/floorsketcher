// Plan problems (spec RM-2, RM-7, UI-8): walls that almost meet, overlapping or duplicate walls, and
// openings that no longer fit their wall. Pure: reads the wall graph and openings only.
import type { Id, Opening, SelRef, Vec2 } from './types'
import type { WallGraph } from '../geometry/walls'
import { closestOnSegment, dist } from '../geometry/vec'
import { wallLength } from './ops'
import { clampOffset } from './openings'

export type ProblemKind = 'gap' | 'overlap' | 'duplicate' | 'opening'

export interface Problem {
  id: string
  kind: ProblemKind
  message: string
  /** Where to zoom and draw the marker. */
  at: Vec2
  /** Objects to select when the problem is clicked. */
  refs: SelRef[]
  /** Gaps only: the open end and what it should join (a corner or a point on a wall). */
  gap?: { nodeId: Id; size: number; to: Vec2; toNodeId?: Id; toWallId?: Id }
}

/** Open ends closer than this to another wall are reported as gaps (mm). */
export const GAP_MAX = 1000
/** Closer than this, ends count as joined (the snap tolerance). */
const JOINED = 0.5

function degree(g: WallGraph): Map<Id, Id[]> {
  const m = new Map<Id, Id[]>()
  for (const id in g.walls) {
    const w = g.walls[id]
    m.set(w.a, [...(m.get(w.a) ?? []), id])
    m.set(w.b, [...(m.get(w.b) ?? []), id])
  }
  return m
}

/**
 * Open wall ends that nearly touch another wall end or wall (spec RM-2): each with the gap size and
 * the point it would join. Two open ends facing each other are reported once.
 */
export function findGaps(g: WallGraph, max = GAP_MAX): Problem[] {
  const deg = degree(g)
  const open = [...deg].filter(([, ws]) => ws.length === 1).map(([n]) => n)
  const out: Problem[] = []
  const paired = new Set<Id>()
  for (const n of open) {
    if (paired.has(n)) continue
    const p = g.nodes[n]
    if (!p) continue
    const own = deg.get(n)![0]!
    let best: Problem['gap'] | null = null
    // another open end
    for (const m of open) {
      if (m === n || paired.has(m)) continue
      const q = g.nodes[m]
      if (!q || deg.get(m)![0] === own) continue
      const d = dist(p, q)
      if (d > JOINED && d <= max && (!best || d < best.size)) best = { nodeId: n, size: d, to: { x: q.x, y: q.y }, toNodeId: m }
    }
    // the body of another wall (a T-junction left short)
    for (const id in g.walls) {
      if (id === own) continue
      const w = g.walls[id]
      if (w.a === n || w.b === n || w.sagitta) continue
      const a = g.nodes[w.a]
      const b = g.nodes[w.b]
      if (!a || !b) continue
      const c = closestOnSegment(p, a, b)
      if (c.t <= 0.001 || c.t >= 0.999) continue
      const d = dist(p, c.point)
      if (d > JOINED && d <= max && (!best || d < best.size - 1)) best = { nodeId: n, size: d, to: c.point, toWallId: id }
    }
    if (!best) continue
    if (best.toNodeId) paired.add(best.toNodeId)
    out.push({
      id: `gap:${n}`,
      kind: 'gap',
      message: `Walls do not meet: ${Math.round(best.size)} mm gap`,
      at: { x: (p.x + best.to.x) / 2, y: (p.y + best.to.y) / 2 },
      refs: [{ kind: 'walls', id: own }],
      gap: best,
    })
  }
  return out
}

/** Straight walls lying on top of each other (spec RM-7). */
export function findOverlaps(g: WallGraph): Problem[] {
  const ids = Object.keys(g.walls).filter((id) => !g.walls[id].sagitta)
  const out: Problem[] = []
  for (let i = 0; i < ids.length; i++) {
    const w1 = g.walls[ids[i]]
    const a1 = g.nodes[w1.a]
    const b1 = g.nodes[w1.b]
    if (!a1 || !b1) continue
    const L1 = dist(a1, b1)
    if (L1 < 1) continue
    const u = { x: (b1.x - a1.x) / L1, y: (b1.y - a1.y) / L1 }
    for (let j = i + 1; j < ids.length; j++) {
      const w2 = g.walls[ids[j]]
      const a2 = g.nodes[w2.a]
      const b2 = g.nodes[w2.b]
      if (!a2 || !b2) continue
      const same = (w1.a === w2.a && w1.b === w2.b) || (w1.a === w2.b && w1.b === w2.a)
      // parallel and close: perpendicular distances of both ends under the half thicknesses
      const off = (p: Vec2) => Math.abs((p.x - a1.x) * -u.y + (p.y - a1.y) * u.x)
      const lim = (w1.thickness + w2.thickness) / 2 - 1
      if (!same && (off(a2) >= lim || off(b2) >= lim)) continue
      const t = (p: Vec2) => (p.x - a1.x) * u.x + (p.y - a1.y) * u.y
      const lo = Math.max(0, Math.min(t(a2), t(b2)))
      const hi = Math.min(L1, Math.max(t(a2), t(b2)))
      if (!same && hi - lo < 10) continue
      const mid = (lo + hi) / 2
      out.push({
        id: `${same ? 'dup' : 'overlap'}:${ids[i]}:${ids[j]}`,
        kind: same ? 'duplicate' : 'overlap',
        message: same ? 'Duplicate wall' : `Walls overlap for ${Math.round(hi - lo)} mm`,
        at: { x: a1.x + u.x * mid, y: a1.y + u.y * mid },
        refs: [{ kind: 'walls', id: ids[i] }, { kind: 'walls', id: ids[j] }],
      })
    }
  }
  return out
}

/** Openings wider than their wall, past its ends, or overlapping another opening (spec 4.3). */
export function findOpeningProblems(g: WallGraph, openings: Record<Id, Opening>): Problem[] {
  const out: Problem[] = []
  const byWall = new Map<Id, Opening[]>()
  for (const o of Object.values(openings)) byWall.set(o.wallId, [...(byWall.get(o.wallId) ?? []), o])
  for (const [wallId, list] of byWall) {
    const w = g.walls[wallId]
    const a = w && g.nodes[w.a]
    const b = w && g.nodes[w.b]
    if (!w || !a || !b) continue
    const L = wallLength(g, w)
    const sorted = [...list].sort((p, q) => p.offset - q.offset)
    for (let i = 0; i < sorted.length; i++) {
      const o = sorted[i]
      const at = { x: a.x + ((b.x - a.x) * o.offset) / L, y: a.y + ((b.y - a.y) * o.offset) / L }
      let msg = ''
      if (o.width > L) msg = `${o.kind === 'window' ? 'Window' : o.kind === 'door' ? 'Door' : 'Niche'} is wider than its wall`
      else if (Math.abs(clampOffset(o.offset, o.width, L) - o.offset) > 0.5) msg = 'Opening runs past the end of its wall'
      else if (i > 0 && sorted[i - 1].offset + sorted[i - 1].width / 2 > o.offset - o.width / 2 + 0.5) msg = 'Openings overlap'
      if (msg) out.push({ id: `opening:${o.id}`, kind: 'opening', message: msg, at, refs: [{ kind: 'openings', id: o.id }] })
    }
  }
  return out
}

export function findProblems(g: WallGraph, openings: Record<Id, Opening>): Problem[] {
  return [...findGaps(g), ...findOverlaps(g), ...findOpeningProblems(g, openings)]
}
