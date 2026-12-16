<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { useViewStore } from '../../stores/view'
import { WALL_GROUPS, WALL_HATCH, isStructural, wallGroup, wallGroupPrintColor, type WallGroup } from '../../model/defaults'
import { blockOutline } from '../../model/blocks'
import { DIM_OPACITY, blockCategory, isBeforeView, stateOf, wallCategory } from '../../model/sheets'
import { signedArea } from '../../geometry/polygon'
import type { Vec2 } from '../../model/types'

/**
 * `demolish`: only walls to demolish (drawn beneath the rooms, so the labels of rooms they run
 * through stay readable); `main`: everything else.
 */
const props = withDefaults(defineProps<{ part?: 'main' | 'demolish' }>(), { part: 'main' })
const doc = useDocumentStore()
const view = useViewStore()
/** Before the works, walls marked for demolition are drawn as the existing walls they still are. */
const before = computed(() => isBeforeView(doc.view))

/** Solid fill per group (also the hatch line and outline colour). */
const BASE_COLOR: Record<string, string> = {
  exterior: 'var(--wall-fill)',
  interior: 'var(--wall-fill-interior)',
  partition: 'var(--wall-fill-partition)',
  parapet: 'var(--wall-fill-parapet)',
  zone: 'var(--zone)',
  new: 'var(--wall-new)',
  demolish: 'var(--wall-demolish)',
}
const COLOR = new Proxy({} as Record<WallGroup, string>, { get: (_, g: string) => BASE_COLOR[g] ?? wallGroupPrintColor(g as WallGroup) })

const round = (n: number) => Math.round(n * 100) / 100
function pathOf(poly: Vec2[]) {
  // normalise winding so overlapping subpaths never cancel under the nonzero rule
  const pts = signedArea(poly) < 0 ? [...poly].reverse() : poly
  return 'M' + pts.map((p) => `${round(p.x)} ${round(p.y)}`).join('L') + 'Z'
}

/** One path per drawing group: fewer DOM nodes, and no seams between joined walls of a group. */
const paths = computed(() => {
  // per group, walls editable on the open sheet and walls drawn dimmed behind them; hidden ones skipped
  const by = Object.fromEntries(WALL_GROUPS.map((g) => [g, { on: [] as string[], dim: [] as string[] }])) as Record<WallGroup, { on: string[]; dim: string[] }>
  for (const [id, o] of doc.outlines) {
    const w = doc.walls[id]
    if (!w || o.polygon.length < 3) continue
    const st = stateOf(doc.view, wallCategory(w))
    if (st === 'hide') continue
    if (w.type === 'zone') continue
    by[wallGroup(w, before.value)][st === 'dim' ? 'dim' : 'on'].push(pathOf(o.polygon))
  }
  return WALL_GROUPS.filter((g) => (g === 'demolish') === (props.part === 'demolish')).flatMap((g) =>
    (['dim', 'on'] as const).filter((k) => by[g][k].length).map((k) => ({ key: g + k, group: g, d: by[g][k].join(''), opacity: k === 'dim' ? DIM_OPACITY : undefined })),
  )
})

/** Columns are drawn like exterior walls; drywall boxes like partitions, crossed corner to corner. */
const structure = computed(() => {
  const empty = () => ({ columns: '', boxes: '', cross: '' })
  const out = { on: empty(), dim: empty() }
  if (props.part === 'demolish') return [] as { key: string; columns: string; boxes: string; cross: string; opacity?: number }[]
  for (const id in doc.blocks) {
    const b = doc.blocks[id]
    if (!isStructural(b)) continue
    const st = stateOf(doc.view, blockCategory(b))
    if (st === 'hide') continue
    const t = out[st === 'dim' ? 'dim' : 'on']
    const c = blockOutline(b)
    if (b.kind === 'column') t.columns += pathOf(c)
    else {
      t.boxes += pathOf(c)
      t.cross += `M${round(c[0].x)} ${round(c[0].y)}L${round(c[2].x)} ${round(c[2].y)}M${round(c[1].x)} ${round(c[1].y)}L${round(c[3].x)} ${round(c[3].y)}`
    }
  }
  return (['dim', 'on'] as const).map((k) => ({ key: k, ...out[k], opacity: k === 'dim' ? DIM_OPACITY : undefined })).filter((s) => s.columns || s.boxes)
})

/**
 * Hatch spacing in world mm: about 7 px on screen, quantised to powers of two so the patterns only
 * change once per zoom octave (re-rendering patterns on every wheel step is costly on big plans).
 */
const hatchBase = computed(() => Math.pow(2, Math.round(Math.log2(7 / view.zoom))))
const patterns = computed(() => {
  const base = hatchBase.value
  return WALL_GROUPS.filter((g) => WALL_HATCH[g] && (g === 'demolish') === (props.part === 'demolish')).map((g) => {
    const h = WALL_HATCH[g]!
    const sp = base * h.k
    return { id: `hatch-${g}`, sp, angle: h.angle, color: COLOR[g], sw: base / 7 }
  })
})
const hatch = computed(() => doc.settings.wallHatch)
const fillOf = (g: WallGroup) => (!WALL_HATCH[g] || !hatch.value ? COLOR[g] : `url(#hatch-${g})`)
/** Zone lines (spec 7.4): dashed centre lines, editable on Перегородки, dimmed behind other sheets. */
const zones = computed(() => {
  if (props.part === 'demolish') return []
  const out = { on: '', dim: '' }
  for (const id in doc.walls) {
    const w = doc.walls[id]
    if (w.type !== 'zone') continue
    const st = stateOf(doc.view, wallCategory(w))
    const a = doc.nodes[w.a]
    const b = doc.nodes[w.b]
    if (st === 'hide' || !a || !b) continue
    out[st === 'dim' ? 'dim' : 'on'] += `M${round(a.x)} ${round(a.y)}L${round(b.x)} ${round(b.y)}`
  }
  return (['dim', 'on'] as const).filter((k) => out[k]).map((k) => ({ key: k, d: out[k], opacity: k === 'dim' ? DIM_OPACITY : undefined }))
})
</script>

<template>
  <g class="walls">
    <defs v-if="hatch">
      <pattern
        v-for="p in patterns"
        :id="p.id"
        :key="p.id"
        patternUnits="userSpaceOnUse"
        :width="p.sp"
        :height="p.sp"
        :patternTransform="`rotate(${p.angle})`"
      >
        <rect :width="p.sp" :height="p.sp" fill="var(--canvas-bg)" />
        <line :x1="p.sp / 2" y1="0" :x2="p.sp / 2" :y2="p.sp" :stroke="p.color" :stroke-width="p.sw" />
      </pattern>
    </defs>
    <g v-for="p in paths" :key="p.key" :opacity="p.opacity">
      <!-- hatched: outline drawn first at double width; the opaque fill then covers its inner half, so
           joints between walls of one group vanish and only the outer edge shows -->
      <path
        v-if="hatch || p.group === 'demolish'"
        :d="p.d"
        fill="none"
        :stroke="COLOR[p.group]"
        :stroke-width="p.group === 'demolish' && !hatch ? 1.25 : 2.5"
        :stroke-dasharray="p.group === 'demolish' ? '6 4' : undefined"
        vector-effect="non-scaling-stroke"
        stroke-linejoin="round"
      />
      <path
        v-if="hatch || p.group !== 'demolish'"
        :d="p.d"
        :fill="fillOf(p.group)"
        :stroke="hatch ? 'none' : COLOR[p.group]"
        stroke-width="0.75"
        vector-effect="non-scaling-stroke"
        stroke-linejoin="round"
        fill-rule="nonzero"
      />
    </g>
    <path
      v-for="z in zones"
      :key="'zone' + z.key"
      :d="z.d"
      :opacity="z.opacity"
      fill="none"
      stroke="var(--zone)"
      stroke-width="1.5"
      stroke-dasharray="10 5 2 5"
      vector-effect="non-scaling-stroke"
      data-testid="zone-line"
    />
    <g v-for="st in structure" :key="st.key" :opacity="st.opacity">
      <path v-if="st.columns" :d="st.columns" :fill="hatch ? 'url(#hatch-exterior)' : COLOR.exterior" stroke="var(--wall-fill)" stroke-width="1.25" vector-effect="non-scaling-stroke" />
      <path v-if="st.boxes" :d="st.boxes" :fill="hatch ? 'var(--canvas-bg)' : 'none'" stroke="var(--wall-fill-interior)" stroke-width="1.25" vector-effect="non-scaling-stroke" />
      <path v-if="st.cross" :d="st.cross" fill="none" stroke="var(--wall-fill-interior)" stroke-width="0.75" vector-effect="non-scaling-stroke" />
    </g>
  </g>
</template>
