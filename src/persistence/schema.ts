// Validation of projects read from files or browser storage (spec 16.2). Unknown extra fields are
// kept (`looseObject`) so newer minor additions survive; structural problems are reported with the
// path of the bad value, and references between entities are checked after the shape.
import { z } from 'zod'
import type { FloorDocument } from '../model/types'
import { projectFromDocument, SCHEMA_VERSION, type Project } from '../model/project'
import { createEmptyDoc } from '../model/defaults'

const num = z.number().refine(Number.isFinite, 'must be a finite number')
const id = z.string().min(1)
const point = z.looseObject({ x: num, y: num })

const node = z.looseObject({ id, x: num, y: num })
const wall = z.looseObject({ id, a: id, b: id, thickness: num.refine((v) => v > 0, 'must be above 0'), type: z.string() })
const room = z.looseObject({ id, name: z.string(), points: z.array(point) })
const roomMeta = z.looseObject({ name: z.string() })
const opening = z.looseObject({ id, kind: z.enum(['door', 'window', 'niche']), wallId: id, offset: num, width: num })
const dimension = z.looseObject({ id, kind: z.string(), points: z.array(point).min(2), offset: num })
const text = z.looseObject({ id, x: num, y: num, text: z.string(), size: num, rotation: num })
const block = z.looseObject({ id, kind: z.string(), x: num, y: num, width: num, depth: num, rotation: num })
const group = z.looseObject({ id, name: z.string(), locked: z.boolean(), hidden: z.boolean() })
const underlay = z.looseObject({ assetId: id, pxWidth: num, pxHeight: num, x: num, y: num, scale: num, rotation: num, opacity: num, visible: z.boolean() })

const plan = z.looseObject({
  nodes: z.record(z.string(), node),
  walls: z.record(z.string(), wall),
  rooms: z.record(z.string(), room).default({}),
  roomMeta: z.record(z.string(), roomMeta).default({}),
  openings: z.record(z.string(), opening).default({}),
  dimensions: z.record(z.string(), dimension).default({}),
  texts: z.record(z.string(), text).default({}),
  blocks: z.record(z.string(), block).default({}),
  groups: z.record(z.string(), group).default({}),
  underlay: underlay.nullable().optional(),
})

const level = z.looseObject({
  id,
  name: z.string(),
  kind: z.enum(['basement', 'semiBasement', 'storey', 'mezzanine', 'mansard', 'attic']),
  order: num,
  elevation: num,
  ceilingHeight: num,
  plan,
})

const variant = z.looseObject({ id, name: z.string(), notes: z.string().default(''), levels: z.array(level).min(1) })

export const projectSchema = z.looseObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id,
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  notes: z.string().default(''),
  settings: z.looseObject({ units: z.enum(['mm', 'cm', 'm']) }),
  layers: z.record(z.string(), z.looseObject({ visible: z.boolean(), locked: z.boolean() })).default({}),
  variants: z.array(variant).min(1),
  activeVariantId: z.string(),
  activeLevelId: z.string(),
  priceBook: z
    .looseObject({ prices: z.record(z.string(), num), quantityOverrides: z.record(z.string(), num), customLines: z.array(z.looseObject({})) })
    .default({ prices: {}, quantityOverrides: {}, customLines: [] }),
  customItems: z.array(z.unknown()).default([]),
  components: z.array(z.looseObject({ id, name: z.string() })).default([]),
  assets: z.record(z.string(), z.string()).default({}),
})

/** FloorSketch documents (schema 1): one plan, saved as `{ app, format, document }` or bare. */
const legacyDocument = z.looseObject({
  version: z.literal(1),
  name: z.string().default('Untitled plan'),
  nodes: z.record(z.string(), node),
  walls: z.record(z.string(), wall),
})

export class ProjectFileError extends Error {}

function describe(err: z.ZodError): string {
  const first = err.issues[0]
  if (!first) return 'invalid data'
  const where = first.path.length ? first.path.join('.') : 'file'
  return `${where}: ${first.message}`
}

/** Check that every reference inside each plan points at something that exists. */
function checkReferences(p: Project) {
  for (const v of p.variants)
    for (const l of v.levels) {
      const at = `${v.name} / ${l.name}`
      for (const w of Object.values(l.plan.walls))
        if (!l.plan.nodes[w.a] || !l.plan.nodes[w.b]) throw new ProjectFileError(`${at}: wall ${w.id} uses a missing corner point`)
      for (const o of Object.values(l.plan.openings))
        if (!l.plan.walls[o.wallId]) throw new ProjectFileError(`${at}: opening ${o.id} is on a missing wall`)
      if (l.plan.underlay && !p.assets[l.plan.underlay.assetId]) throw new ProjectFileError(`${at}: the underlay image is missing`)
    }
}

/**
 * Validate and migrate any supported project JSON into a current `Project`.
 * Throws `ProjectFileError` with a readable reason; never returns a half-valid project.
 */
export function parseProjectJson(json: unknown): Project {
  if (json && typeof json === 'object' && 'schemaVersion' in json) {
    const v = (json as { schemaVersion: unknown }).schemaVersion
    if (typeof v === 'number' && v > SCHEMA_VERSION) throw new ProjectFileError('This project was saved by a newer version of the app')
    const r = projectSchema.safeParse(json)
    if (!r.success) throw new ProjectFileError(`Damaged project file (${describe(r.error)})`)
    const p = r.data as unknown as Project
    p.layers = { ...createEmptyDoc().layers, ...p.layers }
    checkReferences(p)
    return p
  }
  const raw = json && typeof json === 'object' && 'document' in json ? (json as { document: unknown }).document : json
  const r = legacyDocument.safeParse(raw)
  if (!r.success) throw new ProjectFileError(raw && typeof raw === 'object' && 'version' in raw ? `Damaged FloorSketch file (${describe(r.error)})` : 'Not a floor plan project file')
  const base = createEmptyDoc()
  const d = { ...base, ...(r.data as Partial<FloorDocument>) } as FloorDocument
  const p = projectFromDocument(d)
  checkReferences(p)
  return p
}
