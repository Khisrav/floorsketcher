import { watch } from 'vue'
import type { Vec2 } from '../model/types'
import { useDocumentStore } from '../stores/document'
import { useViewStore } from '../stores/view'
import { useSelectionStore } from '../stores/selection'
import { useToolStore } from '../stores/tool'
import { ANGLE_STEP, snapPoint, constrainAngle, type SnapResult } from '../geometry/snap'
import { formatLength, parseLength } from '../model/units'
import { deg, dist } from '../geometry/vec'
import { hitTest } from './hittest'
import { autoDimsReadable } from '../model/autodims'
import { TOOLS, toolById } from './registry'
import type { SnapRequest, ToolContext, ToolId, ToolInstance, ToolPointer } from './types'
import type { SelRef } from '../model/types'
import { canEditOn, homeSheetOf, viewKey, type PartitionsView, type SheetId } from '../model/sheets'

const SNAP_PX = 10
const HIT_PX = 6
const TRACK_PX = 600

let engine: ReturnType<typeof createEngine> | null = null

/** Singleton tool engine: owns tool instances and routes input to the active one. */
export function useToolEngine() {
  if (!engine) engine = createEngine()
  return engine
}

function createEngine() {
  const doc = useDocumentStore()
  const view = useViewStore()
  const sel = useSelectionStore()
  const tools = useToolStore()
  const instances = new Map<ToolId, ToolInstance>()

  const ctx: ToolContext = {
    doc,
    view,
    sel,
    tools,
    snap,
    hitTest: (p, opts) => hitTest(doc, p, view.px(HIT_PX), opts?.kinds, autoDimsReadable(view.zoom)),
    setTool,
  }

  function snap(p: Vec2, req: SnapRequest = {}): SnapResult {
    const lock = req.angleLock ?? view.shiftHeld
    let r: SnapResult
    // Alt held suspends snapping (spec 5.2); the Shift angle lock still applies
    if (!view.snapEnabled || view.altHeld) {
      const pt = lock && req.from ? constrainAngle(req.from, p, ANGLE_STEP) : p
      r = { point: pt, kind: lock && req.from ? 'angle' : 'none' }
    } else {
      r = snapPoint({
        p,
        graph: doc.graph,
        tolerance: view.px(SNAP_PX),
        gridStep: view.snapStep,
        options: req.gridOnly
          ? { ...view.snapOptions, endpoints: false, midpoints: false, intersections: false, perpendicular: false, onWall: false, tracking: false }
          : { ...view.snapOptions, grid: view.snapOptions.grid && view.showGrid },
        from: req.from ?? null,
        angleLock: lock && !!req.from,
        angleStepDeg: ANGLE_STEP,
        excludeNodes: req.excludeNodes,
        excludeWalls: req.excludeWalls,
        trackPoints: req.trackPoints,
        // only endpoints reasonably close to the cursor project tracking guides (keeps big plans calm)
        trackRadius: view.px(TRACK_PX),
      })
    }
    tools.snap = r.kind === 'none' ? null : r
    view.activeSnap = r.kind
    return r
  }

  function instance(id: ToolId): ToolInstance {
    let t = instances.get(id)
    if (!t) {
      t = toolById(id).create(scopedContext(id))
      instances.set(id, t)
    }
    return t
  }

  /**
   * Per-tool context: overlay, hint and snap-indicator writes from a tool that is no longer active
   * (e.g. a deferred preview refresh that runs after Esc switched tools) are ignored.
   */
  function scopedContext(id: ToolId): ToolContext {
    const isActive = () => tools.active === id
    const scopedTools = new Proxy(tools, {
      get(target, key) {
        if (key === 'setOverlay') return (o: Parameters<typeof tools.setOverlay>[0]) => isActive() && target.setOverlay(o)
        if (key === 'clearOverlay') return () => isActive() && target.clearOverlay()
        return target[key as keyof typeof target]
      },
      set(target, key, value) {
        if ((key === 'hint' || key === 'snap') && !isActive()) return true
        ;(target as unknown as Record<string | symbol, unknown>)[key] = value
        return true
      },
    })
    return {
      ...ctx,
      tools: scopedTools,
      snap: (p, req) => {
        const r = snap(p, req)
        if (!isActive()) tools.snap = null
        return r
      },
    }
  }

  function current() {
    return instance(tools.active)
  }

  let switching = false
  /** Open another sheet (spec 5.6): keeps only the selection editable there and a tool it offers. */
  function switchSheet(id: SheetId) {
    if (doc.sheet === id) return
    doc.sheet = id
    sel.set(sel.items.filter((r) => canEditOn(doc, viewKey(id, doc.planView), r)))
    const t = toolById(tools.active)
    if (t.sheets && !t.sheets.includes(id)) setTool('select')
    tools.libraryOpen = false
  }

  /** Switch the Перегородки view: Before, After or Changes (spec 7.4). */
  function setPlanView(pv: PartitionsView) {
    doc.planView = pv
    sel.set(sel.items.filter((r) => canEditOn(doc, doc.view, r)))
  }

  /** Open the sheet an object is edited on and select it (double-click on a dimmed object). */
  function openSheetOf(r: SelRef) {
    switchSheet(homeSheetOf(doc, r))
    if (tools.active !== 'select') setTool('select')
    sel.set([r])
  }

  function setTool(id: ToolId) {
    const def = toolById(id)
    // a tool of another sheet opens that sheet (spec UI-1)
    if (def.sheets && !def.sheets.includes(doc.sheet)) switchSheet(def.sheets[0])
    if (id === tools.active || switching) return
    endQuickMeasure()
    switching = true
    const prev = instances.get(tools.active)
    try {
      prev?.onCancel?.()
      prev?.deactivate?.()
    } finally {
      switching = false
    }
    tools.clearOverlay()
    tools.input = ''
    tools.previous = tools.active
    tools.active = id
    tools.hint = toolById(id).hint ?? ''
    instance(id).activate?.()
  }

  // ---- quick measure: hold Ctrl (Cmd) and drag, or Ctrl+click two points, with any tool ----
  // Creates nothing. The result stays on screen until Ctrl is released (or Esc).
  let qm: { a: Vec2; b: Vec2 | null; downScreen: Vec2; frozen: boolean; hint: string } | null = null
  let lastMove: { e: PointerEvent; screen: Vec2 } | null = null

  function drawQuickMeasure(cursor: Vec2) {
    if (!qm) return
    const a = qm.a
    const b = qm.b ?? cursor
    const units = doc.settings.units
    const L = dist(a, b)
    let ang = -deg(Math.atan2(b.y - a.y, b.x - a.x))
    if (ang < 0) ang += 360
    tools.setOverlay({
      lines: [{ a, b, kind: 'measure' }],
      points: [a, b],
      labels:
        L < 0.5
          ? []
          : [
              {
                at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
                text: `${formatLength(L, units)} ${units}  Δx ${formatLength(b.x - a.x, units)}  Δy ${formatLength(-(b.y - a.y), units)}  ${ang.toFixed(1).replace(/\.0$/, '')}°`,
                dy: -18,
                kind: 'accent',
              },
            ],
    })
  }

  function endQuickMeasure() {
    if (!qm) return
    tools.hint = qm.hint
    qm = null
    tools.clearOverlay()
    // let the active tool redraw its own preview
    if (lastMove) current().onPointerMove?.(pointer(lastMove.e, lastMove.screen))
  }

  // ---- pointer routing (called by the canvas) ----
  function pointer(e: PointerEvent, screen: Vec2): ToolPointer {
    return {
      world: view.toWorld(screen),
      screen,
      button: e.button,
      shift: e.shiftKey,
      alt: e.altKey,
      mod: e.ctrlKey || e.metaKey,
      detail: e.detail,
      raw: e,
    }
  }
  function down(e: PointerEvent, screen: Vec2) {
    const modKey = e.ctrlKey || e.metaKey
    if (e.button === 0 && (qm || (modKey && tools.active !== 'measure'))) {
      const world = view.toWorld(screen)
      if (!qm || qm.frozen || !modKey) {
        const hint = qm ? qm.hint : tools.hint
        qm = { a: snap(world).point, b: null, downScreen: screen, frozen: false, hint }
        tools.hint = 'Quick measure · drag or click the second point · release Ctrl to finish'
      } else {
        qm.b = snap(world, { from: qm.a }).point
        qm.frozen = true
      }
      drawQuickMeasure(world)
      return
    }
    current().onPointerDown?.(pointer(e, screen))
  }
  function move(e: PointerEvent, screen: Vec2) {
    view.cursor = view.toWorld(screen)
    lastMove = { e, screen }
    if (qm) {
      if (!qm.frozen) drawQuickMeasure(snap(view.toWorld(screen), { from: qm.a }).point)
      return
    }
    current().onPointerMove?.(pointer(e, screen))
  }
  function up(e: PointerEvent, screen: Vec2) {
    if (qm) {
      // a drag (release away from the press) finishes the measurement
      if (!qm.frozen && Math.hypot(screen.x - qm.downScreen.x, screen.y - qm.downScreen.y) > 4) {
        qm.b = snap(view.toWorld(screen), { from: qm.a }).point
        qm.frozen = true
        drawQuickMeasure(qm.b)
      }
      if (!(e.ctrlKey || e.metaKey) && qm.frozen) endQuickMeasure()
      return
    }
    current().onPointerUp?.(pointer(e, screen))
  }
  /** Ctrl/Cmd released (or window blur): end a quick measure. */
  function modReleased() {
    endQuickMeasure()
  }

  // ---- keyboard: dynamic input + tool keys ----
  const NUMERIC = /^[0-9.,+\-*/()<]$/

  /** Returns true if the event was consumed by the tool layer. */
  function key(e: KeyboardEvent): boolean {
    if (qm && e.key === 'Escape') {
      endQuickMeasure()
      return true
    }
    const t = current()
    if (t.onKeyDown?.(e)) return true
    const accepting = t.acceptsNumeric?.() ?? false
    // Tab after a typed length moves on to the angle: "3500" Tab "90" Enter (spec 5.3)
    if (accepting && e.key === 'Tab' && !e.shiftKey && tools.input && !tools.input.includes('<')) {
      tools.input += '<'
      return true
    }
    if (accepting && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (NUMERIC.test(e.key) || (tools.input && /^[mc]$/i.test(e.key))) {
        tools.input += e.key
        return true
      }
      if (e.key === 'Backspace' && tools.input) {
        tools.input = tools.input.slice(0, -1)
        return true
      }
    }
    if (e.key === 'Enter') {
      if (tools.input) {
        const raw = tools.input
        tools.input = ''
        const lenPart = raw.split('<')[0]
        const mm = parseLength(lenPart || '0', doc.settings.units)
        if (mm !== null) t.onNumericInput?.(mm, raw)
        return true
      }
      if (t.onConfirm) {
        t.onConfirm()
        return true
      }
    }
    if (e.key === 'Escape') {
      if (tools.input) {
        tools.input = ''
        return true
      }
      if (t.onCancel?.()) return true
      if (tools.active !== 'select') {
        setTool('select')
        return true
      }
      sel.clear()
      return true
    }
    return false
  }

  // Abort in-progress operations if the document is replaced (load/new).
  watch(
    () => [doc.projectId, doc.levelRevision],
    () => {
      for (const t of instances.values()) t.onCancel?.()
      tools.clearOverlay()
    },
  )

  /** Space released without panning: let the tool use the tap. */
  function spaceTap() {
    return current().onSpaceTap?.() ?? false
  }

  return { ctx, tools: TOOLS, setTool, spaceTap, switchSheet, setPlanView, openSheetOf, down, move, up, key, current, modReleased }
}
