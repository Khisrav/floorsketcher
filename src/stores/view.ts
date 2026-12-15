import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import type { Vec2 } from '../model/types'
import type { SnapKind, SnapOptions } from '../geometry/snap'

export type Theme = 'light' | 'dark'

const MIN_ZOOM = 0.002 // px per mm  (1 px = 500 mm)
const MAX_ZOOM = 20 // px per mm

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem('floorsketch:prefs') || '{}')
  } catch {
    return {}
  }
}

/**
 * Viewport: screen = world * zoom + pan.  zoom is pixels per millimetre.
 */
export const useViewStore = defineStore('view', () => {
  const prefs = loadPrefs()
  const zoom = ref(0.08)
  const pan = reactive<Vec2>({ x: 400, y: 300 })
  const size = reactive({ width: 800, height: 600 })
  /** Side panels hidden (`\` key) to give the canvas the whole window. */
  const panelsHidden = ref(false)
  /** Set when a pan started while Space was held (so releasing Space is not a tap). */
  const spacePanned = ref(false)
  /** Alt held: snapping suspended while it is down. */
  const altHeld = ref(false)
  const theme = ref<Theme>(prefs.theme ?? (matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  const showGrid = ref<boolean>(prefs.showGrid ?? true)
  const snapEnabled = ref<boolean>(prefs.snapEnabled ?? true)
  const snapOptions = reactive<SnapOptions>({
    grid: true,
    endpoints: true,
    midpoints: true,
    intersections: true,
    perpendicular: true,
    onWall: true,
    tracking: true,
    ...(prefs.snapOptions ?? {}),
  })
  /** Cursor in world coords (null when outside the canvas). */
  const cursor = shallowRef<Vec2 | null>(null)
  const activeSnap = ref<SnapKind>('none')
  /** Keys currently held that change behaviour (space = temporary pan, shift = angle lock). */
  const spaceHeld = ref(false)
  const shiftHeld = ref(false)

  watch(
    [theme, showGrid, snapEnabled, snapOptions],
    () => {
      localStorage.setItem(
        'floorsketch:prefs',
        JSON.stringify({ theme: theme.value, showGrid: showGrid.value, snapEnabled: snapEnabled.value, snapOptions }),
      )
      document.documentElement.classList.toggle('dark', theme.value === 'dark')
    },
    { immediate: true, deep: true },
  )

  const zoomPercent = computed(() => {
    // 100% = 1:100 on a 96-dpi screen: 1 mm on paper = 3.78 px; 1 m world = 10 mm paper.
    const pxPerMmAt100 = 96 / 25.4 / 100
    return Math.round((zoom.value / pxPerMmAt100) * 100)
  })

  /** Adaptive grid: minor step (world mm) such that minor lines are >= 8 px apart. */
  const grid = computed(() => {
    const steps = [1, 5, 10, 50, 100, 500, 1000, 5000, 10000, 50000, 100000]
    let minor = steps[steps.length - 1]
    for (const s of steps) {
      if (s * zoom.value >= 8) {
        minor = s
        break
      }
    }
    const major = String(minor)[0] === '5' ? minor * 2 : minor * 10
    return { minor, major }
  })

  /** Grid step used for snapping: the minor step, but never finer than 10 mm. */
  const snapStep = computed(() => Math.max(10, grid.value.minor))

  function toScreen(p: Vec2): Vec2 {
    return { x: p.x * zoom.value + pan.x, y: p.y * zoom.value + pan.y }
  }
  function toWorld(p: Vec2): Vec2 {
    return { x: (p.x - pan.x) / zoom.value, y: (p.y - pan.y) / zoom.value }
  }
  /** Convert a pixel distance to world units at the current zoom. */
  function px(n: number) {
    return n / zoom.value
  }

  function zoomAt(screenPt: Vec2, factor: number) {
    const before = toWorld(screenPt)
    zoom.value = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom.value * factor))
    pan.x = screenPt.x - before.x * zoom.value
    pan.y = screenPt.y - before.y * zoom.value
  }

  function setZoomPercent(pct: number) {
    const pxPerMmAt100 = 96 / 25.4 / 100
    const c = { x: size.width / 2, y: size.height / 2 }
    zoomAt(c, (pct / 100) * pxPerMmAt100 / zoom.value)
  }

  function panBy(dx: number, dy: number) {
    pan.x += dx
    pan.y += dy
  }

  /** Fit a world rectangle into the viewport with padding. */
  function fitBounds(b: { minX: number; minY: number; maxX: number; maxY: number } | null, padding = 60) {
    if (!b || !isFinite(b.minX)) {
      zoom.value = 0.08
      pan.x = size.width / 2
      pan.y = size.height / 2
      return
    }
    const w = Math.max(1000, b.maxX - b.minX)
    const h = Math.max(1000, b.maxY - b.minY)
    const z = Math.min((size.width - padding * 2) / w, (size.height - padding * 2) / h)
    zoom.value = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))
    pan.x = size.width / 2 - ((b.minX + b.maxX) / 2) * zoom.value
    pan.y = size.height / 2 - ((b.minY + b.maxY) / 2) * zoom.value
  }

  function toggleTheme() {
    theme.value = theme.value === 'dark' ? 'light' : 'dark'
  }

  return {
    zoom,
    pan,
    size,
    theme,
    showGrid,
    snapEnabled,
    snapOptions,
    cursor,
    panelsHidden,
    spacePanned,
    altHeld,
    activeSnap,
    spaceHeld,
    shiftHeld,
    zoomPercent,
    grid,
    snapStep,
    toScreen,
    toWorld,
    px,
    zoomAt,
    setZoomPercent,
    panBy,
    fitBounds,
    toggleTheme,
  }
})

export type ViewStore = ReturnType<typeof useViewStore>
