import type { Vec2, Wall, WallNode } from '../../model/types'
import type { WallGraph } from '../walls'

/** Tiny builder for wall graphs in tests. */
export class GB {
  g: WallGraph = { nodes: {}, walls: {} }
  private nw = 0
  node(id: string, x: number, y: number): this {
    this.g.nodes[id] = { id, x, y } as WallNode
    return this
  }
  wall(a: string, b: string, thickness = 300, id?: string): this {
    const wid = id ?? `w${++this.nw}`
    this.g.walls[wid] = { id: wid, a, b, thickness, type: 'interior' } as Wall
    return this
  }
  /** Closed loop through the given node ids. */
  loop(ids: string[], thickness = 300): this {
    for (let i = 0; i < ids.length; i++) this.wall(ids[i]!, ids[(i + 1) % ids.length]!, thickness)
    return this
  }
}

/** Area of the union of polygons is not computed; sum of areas helps detect overlaps/gaps. */
export function sumAreas(polys: Vec2[][], area: (p: Vec2[]) => number): number {
  return polys.reduce((s, p) => s + area(p), 0)
}

/** Grid of rooms: (n+1)×(n+1) nodes, 2n(n+1) walls. */
export function gridGraph(n: number, cell = 4000, thickness = 200): WallGraph {
  const b = new GB()
  const id = (i: number, j: number) => `n${i}_${j}`
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) b.node(id(i, j), i * cell, j * cell)
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      if (i < n) b.wall(id(i, j), id(i + 1, j), thickness)
      if (j < n) b.wall(id(i, j), id(i, j + 1), thickness)
    }
  return b.g
}
