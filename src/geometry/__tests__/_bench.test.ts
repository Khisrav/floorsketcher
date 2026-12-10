import { it } from 'vitest'
import { detectRooms } from '../rooms'
import { computeWallOutlines } from '../walls'
import { detectRooms as detectRooms0 } from './_orig/rooms'
import { computeWallOutlines as computeWallOutlines0 } from './_orig/walls'
import { gridGraph } from './helpers'

it('bench', () => {
  const g = gridGraph(25)
  const run = (o: typeof computeWallOutlines, r: typeof detectRooms) => {
    const t0 = performance.now()
    const out = o(g)
    const t1 = performance.now()
    r(g, out as any)
    return [t1 - t0, performance.now() - t0]
  }
  for (let i = 0; i < 50; i++) { run(computeWallOutlines, detectRooms); run(computeWallOutlines0 as any, detectRooms0 as any) }
  const A: number[][] = [], B: number[][] = []
  for (let i = 0; i < 200; i++) { A.push(run(computeWallOutlines, detectRooms)); B.push(run(computeWallOutlines0 as any, detectRooms0 as any)) }
  const med = (x: number[][], k: number) => x.map((v) => v[k]!).sort((a, b) => a - b)[x.length >> 1]!
  console.log(`orig outlines ${med(B, 0).toFixed(3)} total ${med(B, 1).toFixed(3)} | new outlines ${med(A, 0).toFixed(3)} total ${med(A, 1).toFixed(3)} | ratio total ${(med(A, 1) / med(B, 1)).toFixed(3)}`)
})
