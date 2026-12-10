import { watch } from 'vue'
import type { Vec2 } from '../model/types'
import { useDocumentStore } from '../stores/document'
import { useViewStore } from '../stores/view'
import { useSelectionStore } from '../stores/selection'
import { useToolStore } from '../stores/tool'
import { snapPoint, constrainAngle, type SnapResult } from '../geometry/snap'
import { parseLength } from '../model/units'
import { hitTest } from './hittest'
import { TOOLS, toolById } from './registry'
import type { SnapRequest, ToolContext, ToolId, ToolInstance, ToolPointer } from './types'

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
    hitTest: (p, opts) => hitTest(doc, p, view.px(HIT_PX), opts?.kinds),
    setTool,
  }

  function snap(p: Vec2, req: SnapRequest = {}): SnapResult {
    const lock = req.angleLock ?? view.shiftHeld
    let r: SnapResult
    if (!view.snapEnabled) {
      const pt = lock && req.from ? constrainAngle(req.from, p, 45) : p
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
        angleStepDeg: 45,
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
  function setTool(id: ToolId) {
    if (id === tools.active || switching) return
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
    current().onPointerDown?.(pointer(e, screen))
  }
  function move(e: PointerEvent, screen: Vec2) {
    view.cursor = view.toWorld(screen)
    current().onPointerMove?.(pointer(e, screen))
  }
  function up(e: PointerEvent, screen: Vec2) {
    current().onPointerUp?.(pointer(e, screen))
  }

  // ---- keyboard: dynamic input + tool keys ----
  const NUMERIC = /^[0-9.,+\-*/()<]$/

  /** Returns true if the event was consumed by the tool layer. */
  function key(e: KeyboardEvent): boolean {
    const t = current()
    if (t.onKeyDown?.(e)) return true
    const accepting = t.acceptsNumeric?.() ?? false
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
    () => doc.projectId,
    () => {
      for (const t of instances.values()) t.onCancel?.()
      tools.clearOverlay()
    },
  )

  return { ctx, tools: TOOLS, setTool, down, move, up, key, current }
}
