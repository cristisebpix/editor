/**
 * Relationship-aware furniture arrangement.
 *
 * The previous arranger placed items purely by size against whichever wall had
 * the most free space, which read as "random stuff in a box". Real rooms have
 * functional relationships: nightstands flank the bed, the TV faces the sofa,
 * dining chairs surround the table, kitchen appliances form a continuous run.
 *
 * This engine encodes those relationships per room type. It resolves concrete
 * catalog items (by id, with keyword fallbacks so custom catalogs still work),
 * places the primary "anchor" piece on the best wall (opposite the door, away
 * from openings), then positions dependent pieces relative to that anchor. All
 * placements are bounds- and collision-checked, and door/window keep-outs are
 * respected.
 *
 * Pure geometry + catalog lookups — no scene/session imports, so it is easy to
 * unit test and safe to run on the server.
 */
import type { CatalogItem } from './catalog'
import { allCatalogItems, findCatalogItemById } from './catalog'
import {
  clamp,
  type Footprint,
  footprintInsideBounds,
  footprintsOverlap,
  itemFootprint,
  type PolygonBounds,
  polygonBounds,
  type Vec2,
} from './geometry'

export interface Placement {
  item: CatalogItem
  x: number
  z: number
  rotationDeg: number
}

export interface FurnishOptions {
  style?: string
  variantSeed?: number
  roomIndex?: number
}

/** A door/window keep-out, optionally tagged so we can avoid blocking doors. */
export type Obstacle = Footprint & { kind?: 'door' | 'window' }

const OUTDOOR_TYPES = new Set(['garden', 'yard', 'patio', 'pool'])

function resolveVariantIndex(value: number | FurnishOptions): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const seed = Number.isFinite(value.variantSeed) ? (value.variantSeed ?? 0) : 0
  const room = Number.isFinite(value.roomIndex) ? (value.roomIndex ?? 0) : 0
  return seed + room
}

/** Canonical room types the furnishing engine understands. */
export const FURNISH_ROOM_TYPES = [
  'bedroom',
  'living',
  'dining',
  'kitchen',
  'bathroom',
  'office',
  'laundry',
  'garage',
  'storage',
  'entry',
  'hallway',
  'garden',
  'yard',
  'patio',
] as const

export function isOutdoorType(roomType: string): boolean {
  return OUTDOOR_TYPES.has(normalizeRoomType(roomType))
}

/** Map free-form / role labels to a canonical furnishing key. */
export function normalizeRoomType(roomType: string): string {
  const t = roomType.toLowerCase().trim()
  // Outdoor checks first so e.g. "garden" isn't caught by the office "den" rule.
  if (/garden/.test(t)) return 'garden'
  if (/patio|deck|terrace/.test(t)) return 'patio'
  if (/yard|lawn|backyard/.test(t)) return 'yard'
  if (/pool/.test(t)) return 'pool'
  if (/bed|master/.test(t)) return 'bedroom'
  if (/living|lounge|family|great\s*room/.test(t)) return 'living'
  if (/kitchen|kitchenette/.test(t)) return 'kitchen'
  if (/dining|dinette/.test(t)) return 'dining'
  if (/bath|toilet|\bwc\b|powder|ensuite|en-suite/.test(t)) return 'bathroom'
  if (/office|study|\bden\b/.test(t)) return 'office'
  if (/laundry|utility|\bmud\b/.test(t)) return 'laundry'
  if (/garage|carport/.test(t)) return 'garage'
  if (/storage|closet|pantry|store/.test(t)) return 'storage'
  if (/entry|foyer|porch/.test(t)) return 'entry'
  if (/hall/.test(t)) return 'hallway'
  return t
}

// ── catalog resolution ────────────────────────────────────────────────────────
//
// Imported catalog ids are regenerated over time (bed-01, chair-07, ...), so
// hardcoded legacy ids cannot be the only source of truth. Search item names on
// word boundaries to avoid false matches like "car" -> "carpet".

const wordReCache = new Map<string, RegExp>()
function wordRe(term: string): RegExp {
  let re = wordReCache.get(term)
  if (!re) {
    const esc = term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    re = new RegExp(`\\b${esc}\\b`, 'i')
    wordReCache.set(term, re)
  }
  return re
}

function nameMatches(item: CatalogItem, term: string): boolean {
  return wordRe(term).test(String(item.name ?? ''))
}

function pick(ids: string[], keywords: string[] = [], category?: string): CatalogItem | undefined {
  return pickVariant(ids, keywords, category, 0)
}

/** Rotate through equivalent catalog matches so rooms do not look identical. */
function pickVariant(
  ids: string[],
  keywords: string[] = [],
  category?: string,
  variantIndex = 0,
): CatalogItem | undefined {
  const found: CatalogItem[] = []
  const seen = new Set<string>()
  const push = (item: CatalogItem | undefined) => {
    if (!item || seen.has(item.id)) return
    seen.add(item.id)
    found.push(item)
  }
  for (const id of ids) push(findCatalogItemById(id))
  for (const kw of keywords) {
    for (const item of allCatalogItems()) {
      if (category && item.category !== category) continue
      if (nameMatches(item, kw)) push(item)
    }
  }
  if (found.length === 0) return undefined
  return found[((variantIndex % found.length) + found.length) % found.length]
}

function pickByIdVariant(ids: string[], variantIndex = 0): CatalogItem | undefined {
  const found = ids.map((id) => findCatalogItemById(id)).filter((x): x is CatalogItem => Boolean(x))
  if (found.length > 0) return found[variantIndex % found.length]
  const idText = ids.join(' ')
  if (/bed/.test(idText)) {
    return pickVariant([], ['bed', 'platform bed', 'bunk bed'], 'furniture', variantIndex) ?? essentialFallback('bed')
  }
  if (/toilet/.test(idText)) {
    return pickVariant([], ['toilet', 'vanity', 'under sink cabinet'], 'furniture', variantIndex)
  }
  if (/bathroom-sink|sink/.test(idText)) {
    return pickVariant([], ['under sink cabinet', 'vanity', 'sink'], 'furniture', variantIndex)
  }
  if (/shower|bathtub/.test(idText)) {
    return pickVariant([], ['shower curtain', 'vanity', 'storage cabinet'], undefined, variantIndex)
  }
  if (/fridge/.test(idText)) {
    return pickVariant([], ['refrigerator', 'fridge'], 'appliance', variantIndex) ?? essentialFallback('fridge')
  }
  if (/stove/.test(idText)) {
    return pickVariant([], ['cooktop', 'stove', 'oven'], 'appliance', variantIndex) ?? essentialFallback('cooktop')
  }
  if (/dishwasher/.test(idText)) {
    return pickVariant([], ['dishwasher'], 'appliance', variantIndex)
  }
  if (/kitchen-counter|kitchen-cabinet|kitchen/.test(idText)) {
    return pickVariant([], ['kitchen cabinet', 'base cabinet', 'under sink cabinet'], 'furniture', variantIndex) ?? essentialFallback('cabinet')
  }
  if (/closet/.test(idText)) {
    return pickVariant([], ['wardrobe', 'closet', 'armoire'], 'furniture', variantIndex)
  }
  if (/dresser/.test(idText)) {
    return pickVariant([], ['dresser', 'chest'], 'furniture', variantIndex)
  }
  if (/bedside/.test(idText)) {
    return pickVariant([], ['nightstand', 'bedside'], 'furniture', variantIndex)
  }
  return undefined
}

const BEDROOM_FORBIDDEN = /bath|tub|shower|toilet|sink|basin|wc|stove|fridge|dishwasher|counter/i
const OFFICE_FORBIDDEN = /\b(bed|bunk|loft|crib|vanity|dressing)\b/i
const OUTDOOR_FORBIDDEN = /tree|fir|palm|bush|shrub|hedge|outdoor|patio|sunbed|umbrella/i

function isPrimaryBedItem(item: CatalogItem): boolean {
  const text = [item.id, item.name, ...(item.tags ?? [])].join(' ')
  return /\b(bed|bunkbed|bunk|platform bed|storage bed|mattress)\b/i.test(text) && !/\b(bedside|nightstand)\b/i.test(text)
}

function isOutdoorCatalogItem(item: CatalogItem): boolean {
  const text = [item.id, item.name, item.category, ...(item.tags ?? [])].join(' ')
  return OUTDOOR_FORBIDDEN.test(text)
}

function removeOutdoorItems(p: Placer): void {
  const safe = p.placed.filter((placement) => !isOutdoorCatalogItem(placement.item))
  if (safe.length === p.placed.length) return
  p.placed.length = 0
  p.placed.push(...safe)
}

function keepBedroomSafe(p: Placer): void {
  let keptPrimaryBed = false
  const safe = p.placed.filter((placement) => {
    const text = [
      placement.item.id,
      placement.item.name,
      placement.item.category,
      ...(placement.item.tags ?? []),
    ].join(' ')
    if (BEDROOM_FORBIDDEN.test(text) || isOutdoorCatalogItem(placement.item)) return false
    if (!isPrimaryBedItem(placement.item)) return true
    if (keptPrimaryBed) return false
    keptPrimaryBed = true
    return true
  })
  if (safe.length === p.placed.length) return
  p.placed.length = 0
  p.placed.push(...safe)
}

function pickOfficeItem(keywords: string[], variantIndex = 0): CatalogItem | undefined {
  const matches = allCatalogItems().filter((item) => {
    if (item.category !== 'furniture') return false
    const text = [item.id, item.name, ...(item.tags ?? [])].join(' ')
    if (OFFICE_FORBIDDEN.test(text)) return false
    return keywords.some((kw) => nameMatches(item, kw))
  })
  if (matches.length === 0) return undefined
  return matches[((variantIndex % matches.length) + matches.length) % matches.length]
}

function sofaCandidates(maxWidth: number, maxDepth: number): CatalogItem[] {
  const seen = new Set<string>()
  const out: CatalogItem[] = []
  for (const item of allCatalogItems()) {
    if (item.category !== 'furniture') continue
    const text = [item.id, item.name, ...(item.tags ?? [])].join(' ')
    if (!/\b(sofa|couch|loveseat|settee)\b/i.test(text)) continue
    if (/\b(daybed|bed|bunk|chaise|ottoman|single sofa)\b/i.test(text)) continue
    const [w, , d] = dims(item)
    if (w > maxWidth || d > maxDepth) continue
    if (seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
  }
  return out.sort((a, b) => {
    const aw = dims(a)[0]
    const bw = dims(b)[0]
    // Prefer real two/three-seat sofas, but avoid huge sectionals that block small rooms.
    const aScore = Math.abs(aw - Math.min(maxWidth * 0.55, 2.3))
    const bScore = Math.abs(bw - Math.min(maxWidth * 0.55, 2.3))
    return aScore - bScore
  })
}

/**
 * Interior-design clearance standards (metres), from common residential
 * guidelines: 0.9m (36") primary walkways, 0.4-0.45m (16-18") sofa-to-coffee
 * table, 0.6-0.75m (24-30") around the sides of a bed, 0.9m around a dining
 * table for chair pull-out, and a sofa occupying <=75% of its wall.
 */
const CLEARANCE = {
  walkwayMain: 0.9,
  walkwaySecondary: 0.6,
  sofaToCoffee: 0.45,
  bedSide: 0.6,
  diningSurround: 0.9,
  sofaMaxWallFraction: 0.75,
} as const

function dims(item: CatalogItem): [number, number, number] {
  const d = item.dimensions as [number, number, number] | undefined
  return d ?? [1, 1, 1]
}

function syntheticItem(
  id: string,
  name: string,
  category: string,
  dimensions: [number, number, number],
  tags: string[] = [],
): CatalogItem {
  return {
    id,
    name,
    category,
    thumbnail: '',
    src: 'asset:placeholder',
    dimensions,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    tags,
  } as CatalogItem
}

function essentialFallback(kind: string): CatalogItem {
  switch (kind) {
    case 'bed':
      return syntheticItem('ai-fallback-bed', 'Bed', 'furniture', [1.6, 0.8, 2.1], ['bed'])
    case 'sofa':
      return syntheticItem('ai-fallback-sofa', 'Sofa', 'furniture', [2.2, 0.8, 0.9], ['sofa'])
    case 'coffee':
      return syntheticItem('ai-fallback-coffee-table', 'Coffee Table', 'furniture', [1.0, 0.35, 0.6], ['coffee table'])
    case 'tv':
      return syntheticItem('ai-fallback-television', 'Television', 'appliance', [1.2, 0.7, 0.12], ['television'])
    case 'fridge':
      return syntheticItem('ai-fallback-refrigerator', 'Refrigerator', 'appliance', [0.8, 1.8, 0.7], ['refrigerator'])
    case 'cooktop':
      return syntheticItem('ai-fallback-cooktop', 'Cooktop', 'appliance', [0.7, 0.15, 0.6], ['cooktop'])
    case 'cabinet':
      return syntheticItem('ai-fallback-cabinet', 'Kitchen Cabinet', 'furniture', [0.9, 0.9, 0.6], ['cabinet'])
    default:
      return syntheticItem('ai-fallback-item', 'Furniture', 'furniture', [0.8, 0.8, 0.8], ['furniture'])
  }
}

function hasItem(p: Placer, ids: string[]): boolean {
  return p.placed.some((placement) => ids.includes(placement.item.id))
}

function placeEssential(p: Placer, item: CatalogItem | undefined): Placement | null {
  if (!item) return null
  for (const wall of p.wallsByLengthDesc()) {
    const placed = p.againstSlide(item, wall)
    if (placed) return placed
  }
  return p.corner(item)
}

// ── wall model ──────────────────────────────────────────────────────────────
//
// A rectangular room has four walls. Each wall has an inward direction and the
// rotation that turns an item to face into the room. Index pairs (0,1) and
// (2,3) are opposite each other.
//   0 = North (z=minZ), 1 = South (z=maxZ), 2 = West (x=minX), 3 = East (x=maxX)

interface WallSpec {
  index: number
  rot: number
  alongAxis: 'x' | 'z'
  alongMin: number
  alongMax: number
  coord: number
  inward: number
  length: number
}

const OPPOSITE = [1, 0, 3, 2]

function perpendicular(wallIndex: number): number[] {
  return wallIndex <= 1 ? [2, 3] : [0, 1]
}

function buildWalls(b: PolygonBounds): WallSpec[] {
  return [
    {
      index: 0,
      rot: 0,
      alongAxis: 'x',
      alongMin: b.minX,
      alongMax: b.maxX,
      coord: b.minZ,
      inward: 1,
      length: b.width,
    },
    {
      index: 1,
      rot: 180,
      alongAxis: 'x',
      alongMin: b.minX,
      alongMax: b.maxX,
      coord: b.maxZ,
      inward: -1,
      length: b.width,
    },
    {
      index: 2,
      rot: 90,
      alongAxis: 'z',
      alongMin: b.minZ,
      alongMax: b.maxZ,
      coord: b.minX,
      inward: 1,
      length: b.depth,
    },
    {
      index: 3,
      rot: 270,
      alongAxis: 'z',
      alongMin: b.minZ,
      alongMax: b.maxZ,
      coord: b.maxX,
      inward: -1,
      length: b.depth,
    },
  ]
}

// ── placer ────────────────────────────────────────────────────────────────────

/** Items taller than this must not cover a window; shorter items may sit under one. */
const WINDOW_CLEAR_HEIGHT = 1.2

class Placer {
  readonly b: PolygonBounds
  readonly walls: WallSpec[]
  readonly margin: number
  readonly placed: Placement[] = []
  /** Hard keep-outs (doors + already-placed furniture): block everything. */
  readonly occupied: Footprint[] = []
  /** Window keep-outs: only block tall items, so beds/sofas can sit under a window. */
  readonly windows: Footprint[] = []
  readonly doorWalls = new Set<number>()

  constructor(polygon: Vec2[], obstacles: Obstacle[], margin: number) {
    this.b = polygonBounds(polygon)
    this.walls = buildWalls(this.b)
    this.margin = margin
    for (const o of obstacles) {
      if (o.kind === 'window') {
        this.windows.push(o)
      } else {
        // Doors (and untyped openings) need clear floor space and steer the anchor.
        this.occupied.push(o)
        const wall = this.nearestWall((o.minX + o.maxX) / 2, (o.minZ + o.maxZ) / 2)
        if (wall >= 0) this.doorWalls.add(wall)
      }
    }
  }

  private nearestWall(cx: number, cz: number): number {
    let best = -1
    let bestDist = Number.POSITIVE_INFINITY
    for (const w of this.walls) {
      const dist = w.alongAxis === 'x' ? Math.abs(cz - w.coord) : Math.abs(cx - w.coord)
      if (dist < bestDist) {
        bestDist = dist
        best = w.index
      }
    }
    return best
  }

  /** Place an item at an absolute point; collision + bounds checked. */
  commit(item: CatalogItem, x: number, z: number, rot: number, floor = false): Placement | null {
    const d = dims(item)
    const fp = itemFootprint(d, x, z, rot)
    if (!footprintInsideBounds(fp, this.b, this.margin)) return null
    if (!floor) {
      if (this.occupied.some((o) => footprintsOverlap(fp, o))) return null
      // Tall pieces (wardrobes, bookshelves, fridges) must not block a window;
      // low pieces (beds, sofas, dressers, desks) are allowed under one.
      if (d[1] > WINDOW_CLEAR_HEIGHT && this.windows.some((o) => footprintsOverlap(fp, o)))
        return null
    }
    const placement: Placement = { item, x, z, rotationDeg: rot }
    this.placed.push(placement)
    if (!floor) this.occupied.push(fp)
    return placement
  }

  /** Place an item flush against a wall at a given along-position (centered if omitted). */
  against(
    item: CatalogItem,
    wallIndex: number,
    alongCenter?: number,
    floor = false,
  ): Placement | null {
    const w = this.walls[wallIndex]!
    const depth = dims(item)[2]
    const depthCenter = w.coord + w.inward * (depth / 2 + this.margin)
    const along = alongCenter ?? (w.alongMin + w.alongMax) / 2
    const x = w.alongAxis === 'x' ? along : depthCenter
    const z = w.alongAxis === 'x' ? depthCenter : along
    return this.commit(item, x, z, w.rot, floor)
  }

  /** Try to seat an item against a wall, sliding along it to find a free slot. */
  againstSlide(
    item: CatalogItem,
    wallIndex: number,
    preferAlong?: number,
    floor = false,
  ): Placement | null {
    const w = this.walls[wallIndex]!
    const halfAlong = dims(item)[0] / 2
    const lo = w.alongMin + halfAlong + this.margin
    const hi = w.alongMax - halfAlong - this.margin
    if (hi < lo) return null
    const center = clamp(preferAlong ?? (w.alongMin + w.alongMax) / 2, lo, hi)
    const step = 0.2
    const span = hi - lo
    for (let off = 0; off <= span / 2 + step; off += step) {
      const candidates = off === 0 ? [center] : [center - off, center + off]
      for (const a of candidates) {
        const along = clamp(a, lo, hi)
        const result = this.against(item, wallIndex, along, floor)
        if (result) return result
      }
    }
    return null
  }

  /** Place an item in whichever corner is free (axis-aligned). */
  corner(item: CatalogItem): Placement | null {
    const [w, , d] = dims(item)
    const xs: Array<[number, number]> = [
      [this.b.minX + w / 2 + this.margin, 0],
      [this.b.maxX - w / 2 - this.margin, 0],
    ]
    const zs: Array<[number, number]> = [
      [this.b.minZ + d / 2 + this.margin, 0],
      [this.b.maxZ - d / 2 - this.margin, 0],
    ]
    for (const [x] of xs) {
      for (const [z] of zs) {
        const result = this.commit(item, x, z, 0)
        if (result) return result
      }
    }
    return null
  }

  alongOf(p: Placement, wallIndex: number): number {
    return this.walls[wallIndex]!.alongAxis === 'x' ? p.x : p.z
  }

  /** Pick the best wall for the primary anchor: opposite the door, else longest. */
  anchorWall(): number {
    if (this.doorWalls.size > 0) {
      const door = [...this.doorWalls][0]!
      const opp = OPPOSITE[door]!
      if (!this.doorWalls.has(opp)) return opp
    }
    return [...this.walls]
      .map((w) => ({ i: w.index, score: w.length - (this.doorWalls.has(w.index) ? 1000 : 0) }))
      .sort((a, b) => b.score - a.score)[0]!.i
  }

  wallsByLengthDesc(): number[] {
    return [...this.walls].sort((a, b) => b.length - a.length).map((w) => w.index)
  }

  /**
   * Pick a pair of opposite walls for a facing arrangement (sofa ↔ TV, desk ↔
   * seating). Prefers a pair with the fewest doors, then the longer walls, and
   * returns the door-free wall first so the primary piece never backs onto a door.
   */
  facingPair(): [number, number] {
    const pairs: Array<[number, number]> = [
      [0, 1],
      [2, 3],
    ]
    const scored = pairs.map(([a, b]) => ({
      a,
      b,
      doors: (this.doorWalls.has(a) ? 1 : 0) + (this.doorWalls.has(b) ? 1 : 0),
      len: this.walls[a]!.length,
    }))
    scored.sort((p, q) => p.doors - q.doors || q.len - p.len)
    const best = scored[0]!
    if (this.doorWalls.has(best.a) && !this.doorWalls.has(best.b)) return [best.b, best.a]
    return [best.a, best.b]
  }
}

// ── per-room layouts ──────────────────────────────────────────────────────────

function layoutBedroom(p: Placer, variantIndex: number): void {
  const bed = pickByIdVariant(['double-bed', 'single-bed', 'bunkbed'], variantIndex)
  const night =
    pickByIdVariant(['bedside-table'], variantIndex) ??
    pickVariant(['bedside-table'], ['nightstand', 'bedside'], undefined, variantIndex)
  const wardrobe =
    pickByIdVariant(['closet'], variantIndex + 1) ??
    pickVariant(['closet'], ['wardrobe', 'closet', 'armoire'], undefined, variantIndex + 1)
  const dresser =
    pickByIdVariant(['dresser'], variantIndex + 2) ??
    pickVariant(['dresser'], ['dresser', 'chest of drawers'], undefined, variantIndex + 2)
  const lamp = pickVariant(['floor-lamp'], ['floor lamp'], undefined, variantIndex)

  const bedWall = p.anchorWall()
  let bedPl = bed ? p.againstSlide(bed, bedWall) : null
  if (!bedPl) bedPl = placeEssential(p, bed)

  if (bedPl && night && bed) {
    const bedHalf = dims(bed)[0] / 2
    const nightHalf = dims(night)[0] / 2
    const along = p.alongOf(bedPl, bedWall)
    for (const sign of [-1, 1]) {
      p.against(night, bedWall, along + sign * (bedHalf + nightHalf + 0.05))
    }
  }

  const sides = perpendicular(bedWall)
  if (wardrobe) {
    for (const sw of sides) if (p.againstSlide(wardrobe, sw)) break
  }
  if (dresser) {
    const opp = OPPOSITE[bedWall]!
    if (!p.againstSlide(dresser, opp)) {
      for (const sw of sides) if (p.againstSlide(dresser, sw)) break
    }
  }
  if (lamp) p.corner(lamp)
  keepBedroomSafe(p)
  if (!p.placed.some((placement) => isPrimaryBedItem(placement.item))) placeEssential(p, bed)
}

function layoutLiving(p: Placer, variantIndex: number): void {
  const sofas = sofaCandidates(Math.max(p.b.width, p.b.depth), Math.min(p.b.width, p.b.depth))
  const fallbackSofa = pickVariant(
    ['sofa-05', 'sofa-11', 'sofa-14', 'sofa-17', 'sofa-20', 'sofa-03', 'sofa-06'],
    ['loveseat', 'sofa', 'couch'],
    'furniture',
    variantIndex,
  ) ?? essentialFallback('sofa')
  const coffee = pickVariant(['coffee-table'], ['coffee table'], undefined, variantIndex) ?? essentialFallback('coffee')
  const tv = pickVariant(
    ['tv-stand'],
    ['tv stand', 'television', 'media'],
    undefined,
    variantIndex + 1,
  ) ?? essentialFallback('tv')
  const chair = pickVariant(
    ['lounge-chair', 'livingroom-chair'],
    ['armchair', 'lounge chair'],
    undefined,
    variantIndex + 2,
  )
  const lamp = pickVariant(['floor-lamp'], ['floor lamp'], undefined, variantIndex)
  const plant = pickVariant(
    ['indoor-plant', 'small-indoor-plant'],
    ['plant'],
    undefined,
    variantIndex + 1,
  )

  // Sofa and TV face each other on opposite, ideally door-free walls. Prefer a
  // sofa wall long enough that the sofa stays within ~75% of it (visual balance
  // + circulation); fall back to the facing pair when neither qualifies.
  let [sofaWall, tvWall] = p.facingPair()
  let sofaPl: Placement | null = null
  let sofa: CatalogItem | undefined
  const sofaTryOrder = [...sofas.slice(variantIndex % Math.max(sofas.length, 1)), ...sofas.slice(0, variantIndex % Math.max(sofas.length, 1)), fallbackSofa]
  for (const candidate of sofaTryOrder) {
    const sofaW = dims(candidate)[0]
    const fits = (wi: number) => p.walls[wi]!.length * CLEARANCE.sofaMaxWallFraction >= sofaW
    let candidateSofaWall = sofaWall
    let candidateTvWall = tvWall
    if (!fits(candidateSofaWall) && fits(candidateTvWall)) {
      ;[candidateSofaWall, candidateTvWall] = [candidateTvWall, candidateSofaWall]
    }
    const wallOrder = [
      candidateSofaWall,
      candidateTvWall,
      ...p.wallsByLengthDesc().filter((wi) => wi !== candidateSofaWall && wi !== candidateTvWall),
    ]
    for (const wi of wallOrder) {
      const placed = p.againstSlide(candidate, wi)
      if (!placed) continue
      sofa = candidate
      sofaPl = placed
      sofaWall = wi
      tvWall = OPPOSITE[wi] ?? candidateTvWall
      break
    }
    if (sofaPl) break
  }

  if (tv) {
    const along = sofaPl ? p.alongOf(sofaPl, sofaWall) : undefined
    if (!p.againstSlide(tv, tvWall, along)) {
      // Fall back to the geometric opposite if the chosen wall is full.
      p.againstSlide(tv, OPPOSITE[sofaWall]!, along)
    }
  }

  if (coffee && sofaPl && sofa) {
    const w = p.walls[sofaWall]!
    const reach = dims(sofa)[2] / 2 + CLEARANCE.sofaToCoffee + dims(coffee)[2] / 2
    const cx = sofaPl.x + (w.alongAxis === 'x' ? 0 : w.inward * reach)
    const cz = sofaPl.z + (w.alongAxis === 'x' ? w.inward * reach : 0)
    p.commit(coffee, cx, cz, w.alongAxis === 'x' ? 0 : 90)
  }

  if (chair) {
    for (const sw of perpendicular(sofaWall)) if (p.againstSlide(chair, sw)) break
  }
  if (lamp) p.corner(lamp)
  if (plant) p.corner(plant)
}

function layoutDining(p: Placer): void {
  const table = pick(['dining-table', 'dining-table-mo9ms5yh'], ['dining table'])
  const chair = pick(['dining-chair'], ['dining chair'])
  if (!table) return

  const tableRot = p.b.width >= p.b.depth ? 0 : 90
  const tablePl = p.commit(table, p.b.centerX, p.b.centerZ, tableRot)
  if (!tablePl || !chair) return

  const [tw0, , td0] = dims(table)
  const tw = tableRot === 0 ? tw0 : td0
  const td = tableRot === 0 ? td0 : tw0
  const cd = dims(chair)[2]
  const gap = 0.04

  // Chairs along the two long sides, facing the table.
  const perSide = clamp(Math.floor(tw / (dims(chair)[0] + 0.12)), 1, 3)
  for (const side of [1, -1]) {
    const z = p.b.centerZ + side * (td / 2 + gap + cd / 2)
    for (let k = 0; k < perSide; k++) {
      const x = p.b.centerX - tw / 2 + ((k + 0.5) * tw) / perSide
      p.commit(chair, x, z, side === 1 ? 180 : 0)
    }
  }
  // One chair at each end.
  p.commit(chair, p.b.centerX + tw / 2 + gap + cd / 2, p.b.centerZ, 270)
  p.commit(chair, p.b.centerX - tw / 2 - gap - cd / 2, p.b.centerZ, 90)
}

function layoutKitchen(p: Placer, variantIndex: number): void {
  const fridge =
    pickByIdVariant(['fridge'], variantIndex) ?? pick(['fridge'], ['fridge', 'refrigerator'])
  const counter =
    pickByIdVariant(['kitchen-counter'], variantIndex) ?? pick(['kitchen-counter'], ['counter'])
  const stove =
    pickByIdVariant(['stove'], variantIndex) ?? pick(['stove'], ['stove', 'oven', 'cooker'])
  const sink = pickByIdVariant(['kitchen'], variantIndex) ?? pick(['kitchen'], ['sink'])
  const dishwasher =
    pickByIdVariant(['dishwasher-movn72ls'], variantIndex) ??
    pick(['dishwasher-movn72ls'], ['dishwasher'])
  const cabinet =
    pickByIdVariant(['kitchen-cabinet'], variantIndex) ?? pick(['kitchen-cabinet'], ['cabinet'])
  const variants = [
    [fridge, counter, stove, sink, counter, dishwasher, cabinet],
    [sink, counter, stove, counter, fridge, cabinet, dishwasher],
    [stove, counter, sink, dishwasher, counter, fridge, cabinet],
  ]
  const sequence = variants[((variantIndex % variants.length) + variants.length) % variants.length]!.filter((x): x is CatalogItem =>
    Boolean(x),
  )

  const wallChoices = p.wallsByLengthDesc()
  let wallIdx = wallChoices[variantIndex % Math.max(1, wallChoices.length)]!
  let w = p.walls[wallIdx]!
  let cursor = w.alongMin + p.margin
  let wrapped = false

  for (const item of sequence) {
    const halfW = dims(item)[0] / 2
    let seated = false
    // Slide along the wall until the appliance fits (stepping past door gaps).
    for (let guard = 0; guard < 40 && !seated; guard++) {
      if (cursor + halfW * 2 > w.alongMax - p.margin) {
        if (wrapped) break
        // Wrap onto the longest perpendicular wall to form an L-shaped run.
        wrapped = true
        wallIdx = perpendicular(wallIdx).sort((a, b) => p.walls[b]!.length - p.walls[a]!.length)[0]!
        w = p.walls[wallIdx]!
        cursor = w.alongMin + p.margin
        continue
      }
      const placed = p.against(item, wallIdx, cursor + halfW)
      if (placed) {
        cursor = p.alongOf(placed, wallIdx) + halfW + 0.03
        seated = true
      } else {
        cursor += 0.25
      }
    }
  }
}

function layoutBathroom(p: Placer, variantIndex: number): void {
  const wet = pickByIdVariant(['shower-square', 'shower-angle', 'bathtub'], variantIndex)
  const toilet = pickByIdVariant(['toilet'], variantIndex)
  const sink = pickByIdVariant(['bathroom-sink'], variantIndex)
  const items = (variantIndex % 2 === 0 ? [wet, toilet, sink] : [sink, toilet, wet]).filter(
    (x): x is CatalogItem => Boolean(x),
  )

  const wallOrder = p.wallsByLengthDesc()
  if (variantIndex % 2 === 1) wallOrder.reverse()
  items.forEach((item, i) => {
    const preferred = wallOrder[i % wallOrder.length]!
    if (p.againstSlide(item, preferred)) return
    for (const wi of wallOrder) if (p.againstSlide(item, wi)) return
  })
  if (!hasItem(p, ['toilet'])) placeEssential(p, toilet)
}

function layoutOffice(p: Placer, variantIndex: number): void {
  const desk = pickOfficeItem(['desk', 'office table'], variantIndex) ?? pick(['office-table'], ['desk'])
  const chair = pickOfficeItem(['office chair', 'chair'], variantIndex) ?? pick(['herman-miller-aeron-mo8x36k9'], ['office chair', 'chair'])
  const shelf = pickOfficeItem(['bookshelf', 'bookcase'], variantIndex) ?? pick(['bookshelf'], ['bookshelf', 'bookcase'])

  const deskWall = p.anchorWall()
  const deskPl = desk ? p.againstSlide(desk, deskWall) : null

  if (deskPl && chair && desk) {
    const w = p.walls[deskWall]!
    const reach = dims(desk)[2] / 2 + 0.1 + dims(chair)[2] / 2
    const cx = deskPl.x + (w.alongAxis === 'x' ? 0 : w.inward * reach)
    const cz = deskPl.z + (w.alongAxis === 'x' ? w.inward * reach : 0)
    // Chair faces the desk (opposite the wall's inward rotation).
    p.commit(chair, cx, cz, (w.rot + 180) % 360)
  }
  if (shelf) {
    for (const sw of perpendicular(deskWall)) if (p.againstSlide(shelf, sw)) break
  }
}

/** Generic wall-hugging layout for utility rooms (laundry, garage, storage, entry, hallway). */
function layoutGeneric(p: Placer, items: CatalogItem[]): void {
  const cursors = new Map<number, number>()
  for (const w of p.walls) cursors.set(w.index, w.alongMin + p.margin)
  const sorted = [...items].sort((a, b) => dims(b)[0] * dims(b)[2] - dims(a)[0] * dims(a)[2])

  for (const item of sorted) {
    const order = p.wallsByLengthDesc().sort((a, b) => {
      const freeA = p.walls[a]!.alongMax - cursors.get(a)!
      const freeB = p.walls[b]!.alongMax - cursors.get(b)!
      return freeB - freeA
    })
    for (const wi of order) {
      const start = cursors.get(wi)!
      const placed = p.against(item, wi, start + dims(item)[0] / 2)
      if (placed) {
        cursors.set(wi, p.alongOf(placed, wi) + dims(item)[0] / 2 + 0.2)
        break
      }
    }
  }
}

// ── outdoor scatter (deterministic) ─────────────────────────────────────────────

function scatter(polygon: Vec2[], items: CatalogItem[], obstacles: Obstacle[]): Placement[] {
  const b = polygonBounds(polygon)
  const placed: Placement[] = []
  const occupied: Footprint[] = [...obstacles]
  const margin = 0.3
  const minSpacing = 1.0
  let seed = 20260603
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  const sorted = [...items].sort((a, b) => dims(b)[0] * dims(b)[2] - dims(a)[0] * dims(a)[2])
  for (const item of sorted) {
    for (let attempt = 0; attempt < 140; attempt++) {
      const x = b.minX + margin + rand() * Math.max(0, b.width - 2 * margin)
      const z = b.minZ + margin + rand() * Math.max(0, b.depth - 2 * margin)
      const fp = itemFootprint(dims(item), x, z, 0)
      if (!footprintInsideBounds(fp, b, margin)) continue
      if (occupied.some((o) => footprintsOverlap(fp, o))) continue
      if (placed.some((q) => Math.hypot(q.x - x, q.z - z) < minSpacing)) continue
      placed.push({ item, x, z, rotationDeg: Math.round(rand() * 360) })
      occupied.push(fp)
      break
    }
  }
  return placed
}

function many(item: CatalogItem | undefined, n: number): CatalogItem[] {
  return item ? Array.from({ length: n }, () => item) : []
}

function outdoorItems(roomType: string): CatalogItem[] {
  const tree = pick(['tree', 'fir-tree'], ['tree'])
  const palm = pick(['palm'], ['palm'])
  const bush = pick(['bush'], ['bush', 'shrub', 'hedge'])
  const plant = pick(['indoor-plant', 'small-indoor-plant'], ['plant'])
  const umbrella = pick(['patio-umbrella'], ['umbrella'])
  const sunbed = pick(['sunbed'], ['sunbed', 'lounger'])
  if (roomType === 'patio') {
    return [...many(umbrella, 1), ...many(sunbed, 2), ...many(plant, 3), ...many(bush, 2)]
  }
  if (roomType === 'yard') {
    return [...many(tree, 2), ...many(bush, 4), ...many(plant, 2)]
  }
  // garden / pool / default
  return [
    ...many(tree, 2),
    ...many(palm, 1),
    ...many(bush, 4),
    ...many(plant, 3),
    ...many(umbrella, 1),
  ]
}

function fallbackItemFor(type: string, variantIndex: number): CatalogItem | undefined {
  switch (type) {
    case 'bedroom':
      return pickByIdVariant(['single-bed', 'double-bed', 'bunkbed'], variantIndex)
    case 'living':
      return pickVariant(['sofa', 'lounge-chair'], ['sofa', 'chair'], undefined, variantIndex)
    case 'dining':
      return pickVariant(['dining-table'], ['dining table'], undefined, variantIndex)
    case 'kitchen':
      return pickVariant(
        ['kitchen-counter', 'fridge'],
        ['counter', 'fridge'],
        undefined,
        variantIndex,
      )
    case 'bathroom':
      return pickVariant(['toilet', 'bathroom-sink'], ['toilet', 'sink'], undefined, variantIndex)
    case 'office':
      return pickVariant(['office-table'], ['desk'], undefined, variantIndex)
    case 'laundry':
      return pickVariant(['washing-machine'], ['washer'], undefined, variantIndex)
    default:
      return pickVariant(
        ['indoor-plant', 'lounge-chair'],
        ['plant', 'chair'],
        undefined,
        variantIndex,
      )
  }
}

// ── public API ──────────────────────────────────────────────────────────────

/**
 * Arrange furniture for a room. Returns placements (item + position + rotation).
 * Indoor rooms get a functional, relationship-aware layout; outdoor areas get a
 * natural deterministic scatter that avoids door/window keep-outs.
 */
export function furnishRoom(
  roomType: string,
  polygon: Vec2[],
  obstacles: Obstacle[] = [],
  variantOrOptions: number | FurnishOptions = 0,
): Placement[] {
  const type = normalizeRoomType(roomType)
  const variantIndex = resolveVariantIndex(variantOrOptions)
  if (polygon.length < 3) return []

  if (OUTDOOR_TYPES.has(type)) {
    return scatter(polygon, outdoorItems(type), obstacles)
  }

  // Small rooms need a tighter margin so fixtures still fit.
  const b = polygonBounds(polygon)
  const margin = Math.min(b.width, b.depth) < 3 ? 0.1 : 0.15
  const p = new Placer(polygon, obstacles, margin)

  switch (type) {
    case 'bedroom':
      layoutBedroom(p, variantIndex)
      break
    case 'living':
      layoutLiving(p, variantIndex)
      break
    case 'dining':
      layoutDining(p)
      break
    case 'kitchen':
      layoutKitchen(p, variantIndex)
      break
    case 'bathroom':
      layoutBathroom(p, variantIndex)
      break
    case 'office':
      layoutOffice(p, variantIndex)
      break
    case 'laundry':
      layoutGeneric(
        p,
        [
          pick(['washing-machine'], ['washing machine', 'washer']),
          pick(['drying-rack'], ['dryer', 'drying']),
          pick(['ironing-board'], ['ironing']),
        ].filter((x): x is CatalogItem => Boolean(x)),
      )
      break
    case 'garage':
      layoutGeneric(
        p,
        [
          pick(['tesla', '1967-chevrolet-camaro-moa24wsf'], ['car', 'vehicle']),
          ...many(pick(['shelf'], ['shelf', 'storage']), 2),
        ].filter((x): x is CatalogItem => Boolean(x)),
      )
      break
    case 'storage':
      layoutGeneric(p, many(pick(['shelf', 'bookshelf'], ['shelf', 'cabinet']), 3))
      break
    case 'entry':
      layoutGeneric(
        p,
        [pick(['coat-rack'], ['coat rack', 'console']), pick(['indoor-plant'], ['plant'])].filter(
          (x): x is CatalogItem => Boolean(x),
        ),
      )
      break
    case 'hallway':
      layoutGeneric(
        p,
        [
          pickVariant(['bookshelf', 'shelf'], ['console', 'shelf'], undefined, variantIndex),
          pickVariant(
            ['indoor-plant', 'small-indoor-plant'],
            ['plant'],
            undefined,
            variantIndex + 1,
          ),
          pickVariant(['floor-lamp'], ['lamp'], undefined, variantIndex + 2),
          pickVariant(['picture'], ['art', 'picture', 'frame'], undefined, variantIndex + 3),
        ].filter((x): x is CatalogItem => Boolean(x)),
      )
      break
    default:
      // Unknown indoor room: a couple of generic accent pieces.
      layoutGeneric(
        p,
        [pick(['indoor-plant'], ['plant']), pick(['lounge-chair'], ['chair'])].filter(
          (x): x is CatalogItem => Boolean(x),
        ),
      )
      break
  }

  if (p.placed.length === 0) {
    const fallback = fallbackItemFor(type, variantIndex)
    if (fallback) {
      for (const wall of p.wallsByLengthDesc()) {
        if (p.againstSlide(fallback, wall)) break
      }
      if (p.placed.length === 0) p.corner(fallback)
    }
  }
  removeOutdoorItems(p)
  if (type === 'bedroom' && !p.placed.some((placement) => isPrimaryBedItem(placement.item))) {
    placeEssential(p, pickByIdVariant(['double-bed', 'single-bed', 'bunkbed'], variantIndex))
  }
  if (type === 'bathroom' && !hasItem(p, ['toilet'])) {
    placeEssential(p, pickByIdVariant(['toilet'], variantIndex))
  }

  return p.placed
}
