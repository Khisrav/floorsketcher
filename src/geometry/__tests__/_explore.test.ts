import { it } from 'vitest'
import type { Vec2 } from '../../model/types'
import { signedArea, pointInPolygon } from '../polygon'
import { detectRooms } from '../rooms'
import { computeWallOutlines, MITER_LIMIT, type WallGraph } from '../walls'
import { GB } from './helpers'

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)]!

let SHORT = true
let DIAG = true
let EQUAL = false
function fuzz(seed: number): WallGraph {
  const r = rng(seed)
  const coords = () => {
    const n = 3 + Math.floor(r() * 3)
    const out = [0]
    for (let i = 1; i < n; i++) out.push(out[i - 1]! + (SHORT && r() < 0.45 ? pick(r, [30, 60, 100, 150, 200, 250, 299, 300]) : 1000 + Math.floor(r() * 3000)))
    return out
  }
  const xs = coords()
  const ys = coords()
  const b = new GB()
  const id = (i: number, j: number) => `n${i}_${j}`
  for (let i = 0; i < xs.length; i++) for (let j = 0; j < ys.length; j++) b.node(id(i, j), xs[i]!, ys[j]!)
  const T0 = pick(r, [100, 150, 200, 300, 400])
  const th = () => (EQUAL ? T0 : pick(r, [100, 150, 200, 300, 400]))
  for (let i = 0; i < xs.length; i++)
    for (let j = 0; j < ys.length; j++) {
      if (i + 1 < xs.length && r() < 0.6) b.wall(id(i, j), id(i + 1, j), th())
      if (j + 1 < ys.length && r() < 0.6) b.wall(id(i, j), id(i, j + 1), th())
      if (DIAG && i + 1 < xs.length && j + 1 < ys.length && r() < 0.15) {
        if (r() < 0.5) b.wall(id(i, j), id(i + 1, j + 1), th())
        else b.wall(id(i + 1, j), id(i, j + 1), th())
      }
    }
  return b.g
}

function segDist(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number {
  const o = (p: Vec2, q: Vec2, s: Vec2) => (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x)
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b)
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return 0
  const pd = (p: Vec2, u: Vec2, v: Vec2) => {
    const dx = v.x - u.x, dy = v.y - u.y
    const l2 = dx * dx + dy * dy
    let t = l2 > 0 ? ((p.x - u.x) * dx + (p.y - u.y) * dy) / l2 : 0
    t = Math.max(0, Math.min(1, t))
    return Math.hypot(p.x - u.x - t * dx, p.y - u.y - t * dy)
  }
  return Math.min(pd(a, c, d), pd(b, c, d), pd(c, a, b), pd(d, a, b))
}

export function simpleProblem(p: Vec2[], tol = 1e-6): string | null {
  const n = p.length
  if (n < 3) return 'too few'
  for (let i = 0; i < n; i++) {
    const a = p[i]!, b = p[(i + 1) % n]!
    if (Math.hypot(b.x - a.x, b.y - a.y) < tol) return `zero edge ${i}`
  }
  for (let i = 0; i < n; i++) {
    const a = p[i]!, b = p[(i + 1) % n]!, c = p[(i + 2) % n]!
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    const dt = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)
    if (Math.abs(cr) <= tol * Math.hypot(b.x - a.x, b.y - a.y) && dt < 0) return `fold at ${(i + 1) % n}`
  }
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      if (segDist(p[i]!, p[(i + 1) % n]!, p[j]!, p[(j + 1) % n]!) < tol) return `edges ${i},${j} cross`
    }
  return null
}

it("explore", () => { for (const eq of [false, true]) for (const dg of [false, true]) for (const sh of [false, true]) { SHORT = sh; DIAG = dg; EQUAL = eq;
  const stats: Record<string, number> = {}
  const bump = (k: string) => (stats[k] = (stats[k] ?? 0) + 1)
  const ex: Record<string, string> = {}
  for (let seed = 1; seed <= 400; seed++) {
    const g = fuzz(seed)
    const out = computeWallOutlines(g)
    let H = 0
    for (const w of Object.values(g.walls)) H = Math.max(H, w.thickness / 2)
    for (const [id, o] of out) {
      if (o.polygon.length === 0) continue
      const pr = simpleProblem(o.polygon)
      const sa = signedArea(o.polygon)
      if (pr) { bump('nonsimple'); ex['nonsimple'] ??= `seed ${seed} ${id} ${pr} ${JSON.stringify(o.polygon)}` }
      else if (sa >= 0) { bump('orient'); ex['orient'] ??= `seed ${seed} ${id} ${sa}` }
      const w = g.walls[id]!
      const A = g.nodes[w.a]!, B = g.nodes[w.b]!
      for (const q of o.polygon) {
        const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy
        const t = Math.max(0, Math.min(1, ((q.x - A.x) * dx + (q.y - A.y) * dy) / L2))
        const ds = Math.hypot(q.x - A.x - t * dx, q.y - A.y - t * dy)
        const dn = Math.min(Math.hypot(q.x - A.x, q.y - A.y), Math.hypot(q.x - B.x, q.y - B.y))
        if (ds > w.thickness / 2 + 1e-6 && dn > MITER_LIMIT * H + 1e-6) { bump('spike'); ex['spike'] ??= `seed ${seed} ${id} ${q.x},${q.y}`; break }
      }
    }
    // coverage
    const r = rng(seed * 7 + 1)
    const polys = [...out.values()].map((o) => o.polygon)
    for (const w of Object.values(g.walls)) {
      const A = g.nodes[w.a]!, B = g.nodes[w.b]!
      const L = Math.hypot(B.x - A.x, B.y - A.y)
      const ux = (B.x - A.x) / L, uy = (B.y - A.y) / L
      const h = w.thickness / 2
      for (let k = 0; k < 40; k++) {
        const t = 0.001 + r() * (L - 0.002)
        const s = (r() * 2 - 1) * (h - 0.001)
        const p = { x: A.x + ux * t - uy * s, y: A.y + uy * t + ux * s }
        if (!polys.some((pp) => pointInPolygon(p, pp))) { bump('gap'); ex['gap'] ??= `seed ${seed} wall ${w.id} p=${p.x},${p.y}`; break }
      }
    }
    for (const room of detectRooms(g, out)) {
      const pr = simpleProblem(room.innerPolygon)
      if (pr) { bump('roomNonSimple'); ex['roomNonSimple'] ??= `seed ${seed} ${room.key} ${pr}` }
      // Monte Carlo: inner polygon vs (face minus walls)
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
      for (const q of room.centerPolygon) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y) }
      let bad = 0, tot = 0, fp = 0
      for (let k = 0; k < 400; k++) {
        const q = { x: minX + r() * (maxX - minX), y: minY + r() * (maxY - minY) }
        const inFace = pointInPolygon(q, room.centerPolygon) && !room.wallIds.some((id) => pointInPolygon(q, out.get(id)!.polygon))
        const inInner = pointInPolygon(q, room.innerPolygon)
        tot++
        if (inFace !== inInner) bad++
        if (inInner && !inFace) fp++
      }
      if (bad > 0) { bump('roomArea'); ex['roomArea'] ??= `seed ${seed} ${room.key} bad ${bad}/${tot}` }
      if (fp > 0) { bump('roomFP'); ex['roomFP'] ??= `seed ${seed} ${room.key} fp ${fp}/${tot}` }
    }
  }
  console.log("eq", eq, "diag", dg, "short", sh, stats, ex) }
})

it('inspect', () => {
  const [sd, dg, sh, px, py] = (process.env.INSPECT ?? '22,0,1,-14.27,74.34').split(',').map(Number)
  SHORT = !!sh
  DIAG = !!dg
  EQUAL = !!(process.env.EQ)
  const g = fuzz(sd!)
  const out = computeWallOutlines(g)
  const p = { x: px!, y: py! }
  for (const ww of Object.values(g.walls)) {
    const A = g.nodes[ww.a]!, B = g.nodes[ww.b]!
    if ([A, B].some((n) => Math.hypot(n.x - p.x, n.y - p.y) < 1200)) console.log(ww.id, ww.thickness, ww.a, A.x, A.y, '->', ww.b, B.x, B.y, JSON.stringify(out.get(ww.id)!.polygon.map((q) => [Math.round(q.x*10)/10, Math.round(q.y*10)/10])))
  }
})

it('inspectRoom', () => {
  const [sd, dg, sh, eq] = (process.env.INSPECT ?? '11,0,1,1').split(',').map(Number)
  SHORT = !!sh
  DIAG = !!dg
  EQUAL = !!eq
  const g = fuzz(sd!)
  const out = computeWallOutlines(g)
  ;(globalThis as any).__DBG = 1
  const rr = detectRooms(g, out)
  ;(globalThis as any).__DBG = 0
  for (const room of rr) {
    const pr = simpleProblem(room.innerPolygon)
    if (!pr) continue
    console.log(room.key, pr, room.area)
    const ids = new Set(room.nodeIds)
    for (const w of Object.values(g.walls)) if (ids.has(w.a) && ids.has(w.b)) console.log('  ', w.id, w.thickness, w.a, g.nodes[w.a]!.x, g.nodes[w.a]!.y, '->', w.b, g.nodes[w.b]!.x, g.nodes[w.b]!.y)
    console.log('  centre', JSON.stringify(room.centerPolygon.map((q) => [q.x, q.y])))
    console.log('  inner', JSON.stringify(room.innerPolygon.map((q) => [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10])))
  }
})

it('inspectArea', () => {
  const [sd, dg, sh, eq] = (process.env.INSPECT ?? '48,0,1,1').split(',').map(Number)
  SHORT = !!sh
  DIAG = !!dg
  EQUAL = !!eq
  const g = fuzz(sd!)
  const out = computeWallOutlines(g)
  const polys = [...out.values()].map((o) => o.polygon)
  const r = rng(5)
  for (const room of detectRooms(g, out)) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const q of room.centerPolygon) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y) }
    const bads: string[] = []
    for (let k = 0; k < 2000; k++) {
      const q = { x: minX + r() * (maxX - minX), y: minY + r() * (maxY - minY) }
      const inFace = pointInPolygon(q, room.centerPolygon) && !room.wallIds.some((id) => pointInPolygon(q, out.get(id)!.polygon))
      const inInner = pointInPolygon(q, room.innerPolygon)
      if (inInner !== inFace) bads.push(`${q.x.toFixed(0)},${q.y.toFixed(0)} face=${inFace}`)
    }
    if (!bads.length) continue
    console.log(room.key, room.area, bads.slice(0, 6))
    const ids = new Set(room.nodeIds)
    for (const w of Object.values(g.walls)) if (ids.has(w.a) || ids.has(w.b)) console.log('  ', w.id, w.thickness, w.a, g.nodes[w.a]!.x, g.nodes[w.a]!.y, '->', w.b, g.nodes[w.b]!.x, g.nodes[w.b]!.y, JSON.stringify(out.get(w.id)!.polygon.map((q) => [Math.round(q.x), Math.round(q.y)])))
    console.log('  centre', JSON.stringify(room.centerPolygon.map((q) => [q.x, q.y])))
    console.log('  inner', JSON.stringify(room.innerPolygon.map((q) => [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10])))
  }
})
