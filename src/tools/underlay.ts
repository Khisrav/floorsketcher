import type { Overlay, ToolContext, ToolDef, ToolInstance, ToolPointer } from './types'
import type { Tx } from '../stores/document'
import type { Vec2 } from '../model/types'
import { dist } from '../geometry/vec'
import { constrainAngle } from '../geometry/snap'
import { formatLength } from '../model/units'
import { calibrateUnderlay, underlayCorners } from '../model/underlay'

const CAL_HINT = 'Click the first point of a known length on the image · Esc to stop'

/** Dashed outline of the underlay, so it is clear what is being scaled or moved. */
function frame(ctx: ToolContext): Overlay['polys'] {
  const u = ctx.doc.underlay
  return u ? [{ points: underlayCorners(u), kind: 'ghost', closed: true }] : []
}

/**
 * Scale calibration: click two points on the image whose real distance is known (a wall on the
 * scan, a printed dimension), type that length and press Enter. The image is scaled about the
 * first point. Shift = horizontal / vertical / 45°.
 */
export const underlayCalibrateTool: ToolDef = {
  hidden: true,
  id: 'underlay-calibrate',
  label: 'Calibrate underlay',
  icon: 'M3 17l14-14 4 4L7 21z',
  hint: CAL_HINT,
  create(ctx: ToolContext): ToolInstance {
    let a: Vec2 | null = null
    let b: Vec2 | null = null
    let cursor: Vec2 | null = null

    const units = () => ctx.doc.settings.units
    const pick = (e: ToolPointer) => (a && e.shift ? constrainAngle(a, e.world, 45) : e.world)

    function draw() {
      const end = b ?? cursor
      const o: Overlay = { polys: frame(ctx), points: [], lines: [], labels: [] }
      if (a) o.points!.push(a)
      if (a && end) {
        o.lines!.push({ a, b: end, kind: 'measure' })
        if (b) o.points!.push(b)
        const L = dist(a, end)
        const typed = ctx.tools.input
        o.labels!.push({
          at: { x: (a.x + end.x) / 2, y: (a.y + end.y) / 2 },
          text: b ? `Real length: ${typed || '…'} ${units()}  (now ${formatLength(L, units())})` : `${formatLength(L, units())} ${units()}`,
          dy: -18,
          kind: 'accent',
        })
      }
      ctx.tools.setOverlay(o)
    }
    function reset() {
      a = b = null
      ctx.tools.input = ''
      ctx.tools.hint = CAL_HINT
      draw()
    }

    return {
      cursor: 'crosshair',
      activate() {
        ctx.sel.clear()
        if (!ctx.doc.underlay) ctx.tools.hint = 'Import an underlay image first (Document panel → Underlay)'
        draw()
      },
      onPointerDown(e) {
        if (e.button === 2) return reset()
        if (e.button !== 0 || !ctx.doc.underlay) return
        if (!a || b) {
          a = e.world
          b = null
          ctx.tools.hint = 'Click the second point'
        } else {
          const p = pick(e)
          if (dist(a, p) < ctx.view.px(3)) return
          b = p
          ctx.tools.hint = 'Type the real length of this line (e.g. 3600 or 3.6m) and press Enter · Esc to start over'
        }
        draw()
      },
      onPointerMove(e) {
        cursor = pick(e)
        if (!b) draw()
      },
      acceptsNumeric: () => !!b,
      onKeyDown() {
        // keep the label's echo of the typed length current (the engine appends the key after this)
        if (b) queueMicrotask(draw)
        return false
      },
      onNumericInput(mm) {
        const u = ctx.doc.underlay
        if (!u || !a || !b || !(mm > 0)) return
        const next = calibrateUnderlay(u, a, b, mm)
        ctx.doc.transact('Calibrate underlay', (tx) => tx.setMeta('underlay', next))
        a = b = null
        ctx.tools.hint = `Scale set: ${formatLength(mm, units())} ${units()}. Calibrate again, or Esc to finish`
        draw()
      },
      onCancel() {
        const busy = !!a
        if (busy) reset()
        return busy
      },
      deactivate() {
        a = b = null
        ctx.tools.clearOverlay()
      },
    }
  },
}

/** Drag the underlay to line it up with the drawing. Arrow keys work on the selection, not here. */
export const underlayMoveTool: ToolDef = {
  hidden: true,
  id: 'underlay-move',
  label: 'Move underlay',
  icon: 'M12 3v18M3 12h18',
  hint: 'Drag to move the underlay image · Esc to finish',
  create(ctx: ToolContext): ToolInstance {
    let drag: { from: Vec2; x: number; y: number; tx: Tx } | null = null
    const draw = () => ctx.tools.setOverlay({ polys: frame(ctx) })
    return {
      cursor: 'move',
      activate() {
        ctx.sel.clear()
        draw()
      },
      onPointerDown(e) {
        const u = ctx.doc.underlay
        if (e.button !== 0 || !u) return
        drag = { from: e.world, x: u.x, y: u.y, tx: ctx.doc.begin('Move underlay') }
      },
      onPointerMove(e) {
        if (!drag) return
        const u = ctx.doc.underlay
        if (!u) return
        let dx = e.world.x - drag.from.x
        let dy = e.world.y - drag.from.y
        if (e.shift) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0)
        drag.tx.setMeta('underlay', { ...u, x: drag.x + dx, y: drag.y + dy })
        draw()
      },
      onPointerUp() {
        drag?.tx.commit()
        drag = null
      },
      onCancel() {
        if (!drag) return false
        drag.tx.cancel()
        drag = null
        draw()
        return true
      },
      deactivate() {
        drag?.tx.commit()
        drag = null
        ctx.tools.clearOverlay()
      },
    }
  },
}
