<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentStore } from '../../stores/document'
import { useViewStore } from '../../stores/view'
import { WALL_GROUPS, WALL_HATCH, isStructural, wallGroup, type WallGroup } from '../../model/defaults'
import { blockCorners } from '../../model/blocks'
import { signedArea } from '../../geometry/polygon'
import type { Vec2 } from '../../model/types'

/**
 * `demolish`: only walls to demolish (drawn beneath the rooms, so the labels of rooms they run
 * through stay readable); `main`: everything else.
 */
const props = withDefaults(defineProps<{ part?: 'main' | 'demolish' }>(), { part: 'main' })
const doc = useDocumentStore()
const view = useViewStore()

/** Solid fill per group (also the hatch line and outline colour). */
const COLOR: Record<WallGroup, string> = {
  exterior: 'var(--wall-fill)',
  interior: 'var(--wall-fill-interior)',
  partition: 'var(--wall-fill-partition)',
  new: 'var(--wall-new)',
  demolish: 'var(--wall-demolish)',
}

const round = (n: number) => Math.round(n * 100) / 100
function pathOf(poly: Vec2[]) {
  // normalise winding so overlapping subpaths never cancel under the nonzero rule
  const pts = signedArea(poly) < 0 ? [...poly].reverse() : poly
  return 'M' + pts.map((p) => `${round(p.x)} ${round(p.y)}`).join('L') + 'Z'
}

/** One path per drawing group: fewer DOM nodes, and no seams between joined walls of a group. */
const paths = computed(() => {
  const by = Object.fromEntries(WALL_GROUPS.map((g) => [g, [] as string[]])) as Record<WallGroup, string[]>
  for (const [id, o] of doc.outlines) {
    const w = doc.walls[id]
    if (!w || o.polygon.length < 3) continue
    by[wallGroup(w)].push(pathOf(o.polygon))
  }
  return WALL_GROUPS.filter((g) => by[g].length && (g === 'demolish') === (props.part === 'demolish')).map((g) => ({ group: g, d: by[g].join('') }))
})

/** Columns are drawn like exterior walls; drywall boxes like partitions, crossed corner to corner. */
const structure = computed(() => {
  if (props.part === 'demolish') return { columns: '', boxes: '', cross: '' }
  let columns = ''
  let boxes = ''
  let cross = ''
  for (const id in doc.blocks) {
    const b = doc.blocks[id]
    if (!isStructural(b)) continue
    const c = blockCorners(b)
    if (b.kind === 'column') columns += pathOf(c)
    else {
      boxes += pathOf(c)
      cross += `M${round(c[0].x)} ${round(c[0].y)}L${round(c[2].x)} ${round(c[2].y)}M${round(c[1].x)} ${round(c[1].y)}L${round(c[3].x)} ${round(c[3].y)}`
    }
  }
  return { columns, boxes, cross }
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
const fillOf = (g: WallGroup) => (g === 'new' || !hatch.value ? COLOR[g] : `url(#hatch-${g})`)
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
    <template v-for="p in paths" :key="p.group">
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
    </template>
    <g v-if="structure.columns || structure.boxes">
      <path v-if="structure.columns" :d="structure.columns" :fill="hatch ? 'url(#hatch-exterior)' : COLOR.exterior" stroke="var(--wall-fill)" stroke-width="1.25" vector-effect="non-scaling-stroke" />
      <path v-if="structure.boxes" :d="structure.boxes" :fill="hatch ? 'var(--canvas-bg)' : 'none'" stroke="var(--wall-fill-interior)" stroke-width="1.25" vector-effect="non-scaling-stroke" />
      <path v-if="structure.cross" :d="structure.cross" fill="none" stroke="var(--wall-fill-interior)" stroke-width="0.75" vector-effect="non-scaling-stroke" />
    </g>
  </g>
</template>
