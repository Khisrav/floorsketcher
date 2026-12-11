// Furniture & fixtures catalogue: sized, named variants of the drawn block kinds, grouped into
// categories for the library panel, plus a token search (English names, Russian synonyms, sizes).
import type { BlockKind } from './types'
import { BLOCK_DEFAULTS } from './defaults'

export interface CatalogCategory {
  id: string
  label: string
  /** 24×24 stroke icon path. */
  icon: string
}

export interface CatalogItem {
  /** Stable id: category + index-free slug. */
  id: string
  category: string
  kind: BlockKind
  name: string
  width: number
  depth: number
}

/** What the block tool places next. */
export interface BlockTemplate {
  kind: BlockKind
  name: string
  width: number
  depth: number
}

export const CATEGORIES: CatalogCategory[] = [
  { id: 'living', label: 'Living room', icon: 'M4 10h16v8H4zM6 10V7h12v3M6 18v2M18 18v2' },
  { id: 'bedroom', label: 'Bedroom', icon: 'M3 19V6M3 13h18v6M3 16h18M6 13v-2.5A1.5 1.5 0 0 1 7.5 9h2a1.5 1.5 0 0 1 1.5 1.5V13' },
  { id: 'kitchen', label: 'Kitchen', icon: 'M4 3h16v18H4zM4 8h16M8 5.5h1M12 5.5h1M8 12h8v5H8z' },
  { id: 'dining', label: 'Dining', icon: 'M3 10h18M6 10v9M18 10v9M8 6h8' },
  { id: 'bathroom', label: 'Bathroom', icon: 'M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM6 12V6a2 2 0 0 1 4 0M7 19l-1 2M17 19l1 2' },
  { id: 'office', label: 'Office', icon: 'M3 4h18v12H3zM8 20h8M12 16v4' },
  { id: 'storage', label: 'Storage', icon: 'M5 3h14v18H5zM12 3v18M10 11v2M14 11v2' },
  { id: 'decor', label: 'Decor', icon: 'M12 21v-8M12 13c0-4 3-7 7-7 0 4-3 7-7 7zM12 15c0-3-2.5-5.5-6-5.5 0 3 2.5 5.5 6 5.5zM8 21h8' },
  { id: 'structure', label: 'Structure', icon: 'M4 20h4v-4h4v-4h4V8h4' },
]

// [kind, name, width, depth] per category
type Row = [BlockKind, string, number, number]
const ROWS: Record<string, Row[]> = {
  living: [
    ['sofa', 'Sofa, 2-seat', 1600, 900],
    ['sofa', 'Sofa, 3-seat', 2100, 950],
    ['sofa', 'Sofa, 4-seat', 2600, 1000],
    ['sofa', 'Armchair', 850, 850],
    ['cornerSofa', 'Corner sofa, compact', 2200, 1500],
    ['cornerSofa', 'Corner sofa', 2600, 1700],
    ['cornerSofa', 'Corner sofa, large', 3000, 1900],
    ['coffeeTable', 'Coffee table', 1000, 550],
    ['coffeeTable', 'Coffee table, large', 1200, 650],
    ['coffeeTable', 'Side table', 500, 500],
    ['coffeeTable', 'Pouf', 450, 450],
    ['tvUnit', 'TV unit', 1600, 400],
    ['tvUnit', 'TV unit, wide', 2000, 450],
    ['shelf', 'Bookcase', 800, 300],
    ['shelf', 'Bookcase, wide', 1200, 350],
    ['piano', 'Upright piano', 1500, 600],
  ],
  bedroom: [
    ['bed', 'Single bed', 900, 2000],
    ['bed', 'Small double bed', 1200, 2000],
    ['bed', 'Double bed', 1400, 2000],
    ['bed', 'Queen bed', 1600, 2000],
    ['bed', 'King bed', 1800, 2000],
    ['bed', 'Super king bed', 2000, 2000],
    ['bed', "Child's bed", 800, 1700],
    ['bed', 'Cot', 600, 1200],
    ['nightstand', 'Bedside table', 450, 400],
    ['nightstand', 'Bedside table, wide', 550, 450],
    ['dresser', 'Chest of drawers', 800, 450],
    ['dresser', 'Chest of drawers, wide', 1200, 500],
    ['desk', 'Dressing table', 1000, 450],
  ],
  kitchen: [
    ['counter', 'Base unit 300', 300, 600],
    ['counter', 'Base unit 400', 400, 600],
    ['counter', 'Base unit 450', 450, 600],
    ['counter', 'Base unit 500', 500, 600],
    ['counter', 'Base unit 600', 600, 600],
    ['counter', 'Base unit 800', 800, 600],
    ['counter', 'Corner base unit', 900, 900],
    ['counter', 'Tall unit', 600, 600],
    ['counter', 'Worktop 1200', 1200, 600],
    ['counter', 'Worktop 1800', 1800, 600],
    ['counter', 'Worktop 2400', 2400, 600],
    ['counter', 'Kitchen island', 1800, 900],
    ['kitchenSink', 'Sink unit 600', 600, 600],
    ['kitchenSink', 'Sink unit with drainer 800', 800, 600],
    ['kitchenSink', 'Double sink 1000', 1000, 600],
    ['kitchenSink', 'Double sink 1200', 1200, 600],
    ['stove', 'Hob', 600, 520],
    ['stove', 'Cooker 500', 500, 600],
    ['stove', 'Cooker 600', 600, 600],
    ['oven', 'Built-in oven', 600, 600],
    ['fridge', 'Fridge', 600, 650],
    ['fridge', 'Fridge-freezer', 700, 700],
    ['fridge', 'American fridge', 900, 750],
    ['dishwasher', 'Dishwasher', 600, 600],
    ['dishwasher', 'Slimline dishwasher', 450, 600],
  ],
  dining: [
    ['table', 'Dining table, 4 seats', 1200, 800],
    ['table', 'Dining table, 6 seats', 1600, 900],
    ['table', 'Dining table, 8 seats', 2000, 1000],
    ['table', 'Dining table, 10 seats', 2400, 1000],
    ['roundTable', 'Round table Ø900', 900, 900],
    ['roundTable', 'Round table Ø1100', 1100, 1100],
    ['roundTable', 'Round table Ø1300', 1300, 1300],
    ['roundTable', 'Oval table', 1600, 1000],
    ['chair', 'Chair', 450, 500],
    ['chair', 'Bar stool', 400, 400],
    ['dresser', 'Sideboard', 1600, 450],
  ],
  bathroom: [
    ['toilet', 'Toilet', 380, 650],
    ['toilet', 'Wall-hung toilet', 360, 540],
    ['bidet', 'Bidet', 380, 550],
    ['sink', 'Basin', 500, 400],
    ['sink', 'Basin 600', 600, 450],
    ['sink', 'Vanity unit', 800, 500],
    ['bath', 'Bath 1500', 1500, 700],
    ['bath', 'Bath 1600', 1600, 700],
    ['bath', 'Bath 1700', 1700, 750],
    ['bath', 'Bath 1800', 1800, 800],
    ['shower', 'Shower tray 800', 800, 800],
    ['shower', 'Shower tray 900', 900, 900],
    ['shower', 'Shower tray 1000×800', 1000, 800],
    ['shower', 'Shower tray 1200×900', 1200, 900],
    ['shower', 'Walk-in shower', 1400, 900],
    ['showerQuadrant', 'Quadrant shower 800', 800, 800],
    ['showerQuadrant', 'Quadrant shower 900', 900, 900],
    ['showerQuadrant', 'Quadrant shower 1000', 1000, 1000],
    ['washer', 'Washing machine', 600, 600],
    ['washer', 'Slim washing machine', 600, 450],
    ['washer', 'Tumble dryer', 600, 600],
  ],
  office: [
    ['desk', 'Desk 1000', 1000, 500],
    ['desk', 'Desk 1200', 1200, 600],
    ['desk', 'Desk 1400', 1400, 700],
    ['desk', 'Desk 1600', 1600, 800],
    ['officeChair', 'Office chair', 600, 600],
    ['dresser', 'Filing cabinet', 450, 600],
    ['shelf', 'Office shelving', 1000, 400],
  ],
  storage: [
    ['wardrobe', 'Wardrobe 1000', 1000, 600],
    ['wardrobe', 'Wardrobe 1200', 1200, 600],
    ['wardrobe', 'Wardrobe 1500', 1500, 600],
    ['wardrobe', 'Wardrobe 1800', 1800, 600],
    ['wardrobe', 'Built-in wardrobe 2400', 2400, 650],
    ['wardrobe', 'Hallway cabinet', 1000, 400],
    ['dresser', 'Shoe cabinet', 800, 300],
    ['shelf', 'Storage rack', 1000, 400],
  ],
  decor: [
    ['plant', 'Plant, small', 300, 300],
    ['plant', 'Plant', 500, 500],
    ['plant', 'Plant, large', 800, 800],
    ['rug', 'Rug 1400×2000', 2000, 1400],
    ['rug', 'Rug 1600×2300', 2300, 1600],
    ['rug', 'Rug 2000×3000', 3000, 2000],
    ['rug', 'Runner rug', 2500, 800],
  ],
  structure: [
    ['stairs', 'Stairs 900', 900, 3000],
    ['stairs', 'Stairs 1000', 1000, 3500],
    ['stairs', 'Stairs 1200', 1200, 4000],
    ['column', 'Column 300', 300, 300],
    ['column', 'Column 400', 400, 400],
    ['column', 'Column 500', 500, 500],
    ['box', 'Drywall box', 300, 300],
    ['box', 'Duct box', 200, 400],
  ],
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const CATALOG: CatalogItem[] = CATEGORIES.flatMap((c) =>
  (ROWS[c.id] ?? []).map(([kind, name, width, depth]) => ({ id: `${c.id}/${slug(name)}`, category: c.id, kind, name, width, depth })),
)

/** Category each kind belongs to (where its first catalogue item is), for grouped kind pickers. */
export const KIND_CATEGORY: Record<BlockKind, string> = Object.fromEntries(
  (Object.keys(BLOCK_DEFAULTS) as BlockKind[]).map((k) => [k, CATALOG.find((i) => i.kind === k)?.category ?? 'living']),
) as Record<BlockKind, string>

/** Extra search words per kind, including Russian names. */
const KIND_WORDS: Record<BlockKind, string> = {
  sofa: 'couch settee armchair диван кресло',
  cornerSofa: 'couch l-shaped sectional угловой диван',
  coffeeTable: 'table журнальный столик пуф',
  tvUnit: 'tv television media тв тумба телевизор',
  shelf: 'shelves shelving bookshelf стеллаж книжный шкаф полка',
  piano: 'пианино фортепиано',
  plant: 'flower растение цветок',
  rug: 'carpet ковер',
  bed: 'кровать',
  nightstand: 'nightstand тумбочка прикроватная',
  wardrobe: 'closet cupboard шкаф гардероб',
  dresser: 'dresser drawers cabinet комод тумба',
  table: 'стол обеденный',
  roundTable: 'круглый стол',
  chair: 'seat стул табурет',
  desk: 'table письменный рабочий стол',
  officeChair: 'seat кресло офисное',
  counter: 'cabinet cupboard worktop countertop кухня шкаф тумба столешница',
  kitchenSink: 'sink мойка раковина кухня',
  stove: 'cooktop hob range плита варочная панель',
  oven: 'духовка духовой шкаф',
  fridge: 'refrigerator freezer холодильник',
  dishwasher: 'посудомоечная машина посудомойка',
  toilet: 'wc унитаз',
  bidet: 'биде',
  sink: 'washbasin раковина умывальник',
  bath: 'bathtub tub ванна',
  shower: 'душ поддон душевая',
  showerQuadrant: 'shower cabin душевая кабина душ',
  washer: 'laundry washing machine dryer стиральная машина сушильная',
  stairs: 'staircase steps лестница',
  column: 'pillar колонна пилон',
  box: 'duct shaft короб гкл',
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[×*]/g, 'x')

const HAYSTACK = new Map(
  CATALOG.map((it) => {
    const cat = CATEGORIES.find((c) => c.id === it.category)!.label
    const size = `${it.width}x${it.depth} ${it.width / 10}x${it.depth / 10}`
    return [it.id, norm(`${it.name} ${cat} ${BLOCK_DEFAULTS[it.kind].label} ${KIND_WORDS[it.kind]} ${size}`)]
  }),
)

/** Items whose name, category, synonyms or size contain every word of the query (case-insensitive). */
export function searchCatalog(query: string): CatalogItem[] {
  const tokens = norm(query).split(/\s+/).filter(Boolean)
  if (!tokens.length) return []
  return CATALOG.filter((it) => {
    const h = HAYSTACK.get(it.id)!
    return tokens.every((t) => h.includes(t))
  })
}

export function templateOf(it: Pick<CatalogItem, 'kind' | 'name' | 'width' | 'depth'>): BlockTemplate {
  return { kind: it.kind, name: it.name, width: it.width, depth: it.depth }
}

/** Display name of a placed block: its catalogue name, else the kind's label. */
export const blockName = (b: { kind: BlockKind; name?: string }) => b.name || BLOCK_DEFAULTS[b.kind].label
