import type { Dimension, Id, Vec2 } from './types'
import type { WallGraph, WallOutline } from '../geometry/walls'
import { AUTO_DIM_OFFSET_FAR, AUTO_DIM_OFFSET_NEAR } from './dimensions'

/**
 * Automatic overall dimensions (derived, never stored): an overall horizontal dimension below and a
 * vertical one to the right of the plan's outer wall faces, plus chains of wall-node positions
 * between the bbox edges on the near side. Ids are prefixed `auto-`.
 */
export function computeAutoDimensions(graph: WallGraph, outlines: Map<Id, WallOutline>): Dimension[] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const o of outlines.values()) {
    for (const p of o.polygon) {
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.y < minY) minY = p.y
      if (p.y > maxY) maxY = p.y
    }
  }
  if (!isFinite(minX) || maxX - minX < 1 || maxY - minY < 1) return []
  const out: Dimension[] = []
  const inner = (vals: number[], lo: number, hi: number) => {
    const s = [...new Set(vals.map((v) => Math.round(v)))].sort((a, b) => a - b).filter((v) => v > lo + 50 && v < hi - 50)
    const res: number[] = []
    for (const v of s) if (!res.length || v - res[res.length - 1] > 50) res.push(v)
    return res
  }
  const nodes = Object.values(graph.nodes)
  const xs = inner(nodes.map((n) => n.x), minX, maxX)
  const ys = inner(nodes.map((n) => n.y), minY, maxY)
  const P = (x: number, y: number): Vec2 => ({ x, y })
  if (xs.length) {
    out.push({
      id: 'auto-h-chain',
      kind: 'horizontal',
      points: [minX, ...xs, maxX].map((x) => P(x, maxY)),
      offset: AUTO_DIM_OFFSET_NEAR,
    })
  }
  out.push({ id: 'auto-h', kind: 'horizontal', points: [P(minX, maxY), P(maxX, maxY)], offset: AUTO_DIM_OFFSET_FAR })
  if (ys.length) {
    out.push({
      id: 'auto-v-chain',
      kind: 'vertical',
      points: [minY, ...ys, maxY].map((y) => P(maxX, y)),
      offset: -AUTO_DIM_OFFSET_NEAR,
    })
  }
  out.push({ id: 'auto-v', kind: 'vertical', points: [P(maxX, minY), P(maxX, maxY)], offset: -AUTO_DIM_OFFSET_FAR })
  return out
}
