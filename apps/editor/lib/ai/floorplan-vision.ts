/**
 * Floor-plan image → structured geometry pipeline.
 *
 * Vision LLMs are unreliable at free-hand polygon tracing (many coordinates
 * that must all line up → they drift and rooms come out scrambled). They ARE
 * reliable at the detection-box task: one axis-aligned RECTANGLE per room. So:
 *
 *  1. Ask the model only for a bounding rectangle per room, in its native
 *     0–1000 grid (the convention Gemini is trained on for grounding).
 *  2. Convert to metres with a single uniform scale.
 *  3. Cluster all rectangle edges onto shared grid lines so adjacent rooms tile
 *     cleanly and share exact wall lines.
 *  4. Derive walls deterministically from the snapped rectangle edges.
 *
 * The route layer (apps/editor/app/api/import-floorplan/route.ts) turns the
 * returned geometry into scene nodes and furnishes it.
 */
import { callVisionLlm } from './vision-llm'
import { roleFor } from './home-layout'

export type Point = [number, number]
/** Axis-aligned rectangle [x, y, width, height]. */
export type Rect = [number, number, number, number]

export interface ParsedRoom {
  name: string
  type: string
  /** Axis-aligned bounding rectangle in the 0–1000 grid (origin top-left). */
  rect: Rect
}

export interface ParsedOpening {
  kind: 'door' | 'window'
  /** Point in the 0–1000 normalised image grid. */
  position: Point
  /** Real-world width in metres, if the model could infer it. */
  widthM?: number
}

export interface ParsedFloorplan {
  rooms: ParsedRoom[]
  openings: ParsedOpening[]
  /** Real-world footprint width in metres (read from labels or estimated). */
  buildingWidthM?: number
  /** Real-world footprint depth in metres (read from labels or estimated). */
  buildingDepthM?: number
  confidence: number
}

export interface BuiltWall {
  start: Point
  end: Point
  thickness: number
  /** True when the edge is shared by two rooms (interior partition). */
  interior: boolean
}

export interface BuiltRoom {
  name: string
  /** Furnishing/layout role key (bedroom, kitchen, …). */
  role: string
  /** Closed polygon in metres, centred on the footprint origin. */
  polygon: Point[]
}

export interface BuiltOpening {
  kind: 'door' | 'window'
  /** Position in metres. */
  position: Point
  width: number
}

export interface BuiltGeometry {
  walls: BuiltWall[]
  rooms: BuiltRoom[]
  openings: BuiltOpening[]
  footprint: { widthM: number; depthM: number }
  confidence: number
}

const ROOM_TYPES = [
  'bedroom',
  'bathroom',
  'living',
  'kitchen',
  'dining',
  'office',
  'laundry',
  'garage',
  'storage',
  'entry',
  'hallway',
] as const

const SYSTEM_PROMPT = `You are an expert architectural floor-plan analyst with precise spatial vision.

COORDINATE SYSTEM (critical): treat the image as a 1000 x 1000 integer grid.
- x = 0 is the LEFT edge, x = 1000 is the RIGHT edge.
- y = 0 is the TOP edge, y = 1000 is the BOTTOM edge.
- All coordinates are integers in [0, 1000] measured where the feature actually
  appears in THIS image. Preserve the real left/right and top/bottom positions.

Think of the plan as a set of rectangular rooms tiling a footprint. For EACH
room, report its axis-aligned bounding rectangle as [x, y, width, height],
where (x, y) is the TOP-LEFT corner of the room and width/height extend right
and down. Rectangles of adjacent rooms should touch along shared walls.

Return ONLY a JSON object (no markdown, no prose) with this exact schema:

{
  "buildingWidthM": number,   // real-world width of the whole footprint in metres
  "buildingDepthM": number,   // real-world depth of the whole footprint in metres
  "rooms": [
    {
      "name": "string",        // visible label, e.g. "Bed 1", "Living", "Kitchen"
      "type": ${JSON.stringify(ROOM_TYPES)} | "string",
      "rect": [x, y, width, height]   // 0-1000 grid, top-left origin
    }
  ],
  "openings": [
    { "kind": "door" | "window", "position": [x, y], "widthM": number? }
  ],
  "confidence": number   // 0..1
}

RULES — follow precisely:
1. ONE RECTANGLE PER ROOM. Cover every labelled room plus hallways, closets and
   entries. Do not omit rooms and do not invent rooms that are not visible.
2. KEEP POSITIONS FAITHFUL. A room drawn in the top-left of the image must have
   a small x and small y. A room on the right must have a large x. Double-check
   each rectangle against where you see the room before answering.
3. TILE THE FOOTPRINT. Together the rectangles should fill the building outline
   with minimal gaps or overlaps; neighbouring rooms share edges.
4. SCALE. Read any dimension labels (e.g. 12'-6", 3.6 m, "30"); 1 foot = 0.3048 m.
   With no labels, estimate from typical sizes (bedrooms ~3-4 m, bathrooms
   ~2-2.5 m, kitchens ~3.5-5 m) and the relative proportions in the image.
5. OPENINGS. Place each door and exterior window as a point where it appears,
   with widthM when known (door ~0.9 m, window ~1.2 m).
6. Output integers for grid coordinates. Do not wrap the JSON in code fences.`

export function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim()
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenceMatch ? fenceMatch[1]! : trimmed
  const start = candidate.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let inString = false
  let escape = false
  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i]!
    if (escape) {
      escape = false
      continue
    }
    if (ch === '\\') {
      escape = true
      continue
    }
    if (ch === '"') inString = !inString
    if (inString) continue
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        try {
          return JSON.parse(candidate.slice(start, i + 1)) as Record<string, unknown>
        } catch {
          return null
        }
      }
    }
  }
  return null
}

function resolveFloorplanModel(): string {
  // Flash is the model proven to return parseable JSON on the FAL vision route;
  // the accuracy win here comes from the rectangle pipeline, not the model.
  // Override with a stronger slug via env once it's confirmed available.
  return (
    process.env.PASCAL_FLOORPLAN_VISION_MODEL?.trim() ||
    process.env.PASCAL_AI_VISION_MODEL?.trim() ||
    'google/gemini-2.5-flash'
  )
}

function toNum(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : NaN
}

function coerceRect(rec: Record<string, unknown>): Rect | null {
  // Preferred form: rect: [x, y, w, h].
  if (Array.isArray(rec.rect) && rec.rect.length >= 4) {
    const [x, y, w, h] = rec.rect.map(toNum)
    if ([x, y, w, h].every((n) => !Number.isNaN(n)) && w! > 0 && h! > 0) {
      return [x!, y!, w!, h!]
    }
  }
  // Tolerate a polygon and reduce it to its bounding rectangle.
  if (Array.isArray(rec.polygon) && rec.polygon.length >= 3) {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const pt of rec.polygon) {
      if (!Array.isArray(pt) || pt.length < 2) continue
      const x = toNum(pt[0])
      const y = toNum(pt[1])
      if (Number.isNaN(x) || Number.isNaN(y)) continue
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
    if (maxX > minX && maxY > minY) return [minX, minY, maxX - minX, maxY - minY]
  }
  return null
}

function normalizeParsed(obj: Record<string, unknown>): ParsedFloorplan {
  const roomsRaw = Array.isArray(obj.rooms) ? obj.rooms : []
  const rooms: ParsedRoom[] = []
  for (const r of roomsRaw) {
    if (!r || typeof r !== 'object') continue
    const rec = r as Record<string, unknown>
    const rect = coerceRect(rec)
    if (!rect) continue
    rooms.push({
      name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : 'Room',
      type: typeof rec.type === 'string' ? rec.type : 'living',
      rect,
    })
  }

  const openingsRaw = Array.isArray(obj.openings) ? obj.openings : []
  const openings: ParsedOpening[] = []
  for (const o of openingsRaw) {
    if (!o || typeof o !== 'object') continue
    const rec = o as Record<string, unknown>
    if (!Array.isArray(rec.position) || rec.position.length < 2) continue
    const x = toNum(rec.position[0])
    const y = toNum(rec.position[1])
    if (Number.isNaN(x) || Number.isNaN(y)) continue
    const kind = rec.kind === 'window' ? 'window' : 'door'
    const widthM = toNum(rec.widthM)
    openings.push({ kind, position: [x, y], widthM: Number.isNaN(widthM) ? undefined : widthM })
  }

  const buildingWidthM = toNum(obj.buildingWidthM)
  const buildingDepthM = toNum(obj.buildingDepthM)
  const confidence = toNum(obj.confidence)

  return {
    rooms,
    openings,
    buildingWidthM: Number.isNaN(buildingWidthM) ? undefined : buildingWidthM,
    buildingDepthM: Number.isNaN(buildingDepthM) ? undefined : buildingDepthM,
    confidence: Number.isNaN(confidence) ? 0.6 : Math.max(0, Math.min(1, confidence)),
  }
}

export interface ParseResult {
  parsed: ParsedFloorplan
  raw: string
  endpoint: string
}

/** Run the vision model and parse its JSON into a {@link ParsedFloorplan}. */
export async function parseFloorplanImage(
  image: string,
  options: { scaleHint?: string; signal?: AbortSignal } = {},
): Promise<ParseResult> {
  const instruction = options.scaleHint
    ? `Analyse this floor plan. Scale hint from the user: ${options.scaleHint}. Output one bounding rectangle per room in the 0-1000 grid, faithful to where each room appears, then the openings.`
    : 'Analyse this floor plan. Output one bounding rectangle per room in the 0-1000 grid, faithful to where each room appears, then the openings.'

  const { text, endpoint } = await callVisionLlm(instruction, [image], {
    systemPrompt: SYSTEM_PROMPT,
    signal: options.signal,
    model: resolveFloorplanModel(),
  })

  const obj = extractJsonObject(text)
  if (!obj) {
    const snippet = text.trim().slice(0, 300).replace(/\s+/g, ' ')
    throw new Error(
      `The vision model did not return parseable floor-plan JSON (via ${endpoint}). Model said: "${snippet}"`,
    )
  }
  const parsed = normalizeParsed(obj)
  if (parsed.rooms.length === 0) {
    throw new Error('No rooms could be identified in the floor plan image.')
  }
  return { parsed, raw: text, endpoint }
}

// ---------------------------------------------------------------------------
// Geometry construction
// ---------------------------------------------------------------------------

const CLUSTER_TOLERANCE_M = 0.7
const MIN_EDGE_LENGTH_M = 0.25
const EDGE_KEY_PRECISION_M = 0.1
const DEFAULT_WIDTH_M = 12

function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

/**
 * 1-D edge clustering. Groups nearby coordinate values into shared "grid lines"
 * so that, e.g., two rooms whose touching walls were drawn at 5.08 m and 4.94 m
 * both snap to a single line at ~5.0 m — giving clean tiling and shared walls.
 */
function clusterLines(values: number[], tolerance: number): (v: number) => number {
  const sorted = [...values].sort((a, b) => a - b)
  const lines: number[] = []
  let group: number[] = []
  const flush = () => {
    if (group.length) lines.push(group.reduce((s, x) => s + x, 0) / group.length)
    group = []
  }
  for (const v of sorted) {
    if (group.length && v - group[group.length - 1]! > tolerance) flush()
    group.push(v)
  }
  flush()
  return (v: number) => {
    let best = v
    let bestDist = Infinity
    for (const l of lines) {
      const d = Math.abs(l - v)
      if (d < bestDist) {
        bestDist = d
        best = l
      }
    }
    return best
  }
}

function edgeKey(a: Point, b: Point): string {
  const q = (v: number) => Math.round(v / EDGE_KEY_PRECISION_M)
  const ka: [number, number] = [q(a[0]), q(a[1])]
  const kb: [number, number] = [q(b[0]), q(b[1])]
  const first = ka[0] < kb[0] || (ka[0] === kb[0] && ka[1] <= kb[1]) ? ka : kb
  const second = first === ka ? kb : ka
  return `${first[0]},${first[1]}|${second[0]},${second[1]}`
}

/** Convert a {@link ParsedFloorplan} of room rectangles into metric geometry. */
export function buildFloorplanGeometry(
  parsed: ParsedFloorplan,
  imageWidthPx: number,
  imageHeightPx: number,
  options: { scaleHintMeters?: number } = {},
): BuiltGeometry {
  const wPx = imageWidthPx > 0 ? imageWidthPx : 1000
  const hPx = imageHeightPx > 0 ? imageHeightPx : 1000

  // 0–1000 grid → pixel space (recovers true aspect from the source image).
  type PxRect = { name: string; type: string; x0: number; y0: number; x1: number; y1: number }
  const pxRects: PxRect[] = parsed.rooms.map((r) => {
    const x0 = (r.rect[0] / 1000) * wPx
    const y0 = (r.rect[1] / 1000) * hPx
    const x1 = ((r.rect[0] + r.rect[2]) / 1000) * wPx
    const y1 = ((r.rect[1] + r.rect[3]) / 1000) * hPx
    return { name: r.name, type: r.type, x0, y0, x1, y1 }
  })

  // Footprint bounds in pixels.
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const r of pxRects) {
    minX = Math.min(minX, r.x0)
    minY = Math.min(minY, r.y0)
    maxX = Math.max(maxX, r.x1)
    maxY = Math.max(maxY, r.y1)
  }
  const bboxWPx = Math.max(1, maxX - minX)
  const bboxHPx = Math.max(1, maxY - minY)

  // Single uniform scale (metres per pixel) preserves the drawing's geometry.
  let widthM = options.scaleHintMeters ?? parsed.buildingWidthM ?? 0
  if (!Number.isFinite(widthM) || widthM <= 0) widthM = DEFAULT_WIDTH_M
  const metersPerPixel = widthM / bboxWPx

  const cxPx = (minX + maxX) / 2
  const cyPx = (minY + maxY) / 2
  const mx = (px: number) => (px - cxPx) * metersPerPixel
  const my = (py: number) => (py - cyPx) * metersPerPixel

  // Rectangles in metres, centred on the footprint origin.
  type MRect = { name: string; type: string; x0: number; y0: number; x1: number; y1: number }
  const mRects: MRect[] = pxRects.map((r) => ({
    name: r.name,
    type: r.type,
    x0: mx(r.x0),
    y0: my(r.y0),
    x1: mx(r.x1),
    y1: my(r.y1),
  }))

  // Snap all vertical edges to shared x-lines and horizontal edges to shared
  // y-lines so neighbouring rooms align and share exact walls.
  const snapX = clusterLines(mRects.flatMap((r) => [r.x0, r.x1]), CLUSTER_TOLERANCE_M)
  const snapY = clusterLines(mRects.flatMap((r) => [r.y0, r.y1]), CLUSTER_TOLERANCE_M)

  const builtRooms: BuiltRoom[] = []
  const edgeCount = new Map<string, { start: Point; end: Point; count: number }>()

  for (const r of mRects) {
    let x0 = snapX(r.x0)
    let x1 = snapX(r.x1)
    let y0 = snapY(r.y0)
    let y1 = snapY(r.y1)
    if (x1 < x0) [x0, x1] = [x1, x0]
    if (y1 < y0) [y0, y1] = [y1, y0]
    if (x1 - x0 < MIN_EDGE_LENGTH_M || y1 - y0 < MIN_EDGE_LENGTH_M) continue

    const polygon: Point[] = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ]
    builtRooms.push({ name: r.name, role: roleFor(r.type || r.name), polygon })

    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i]!
      const b = polygon[(i + 1) % polygon.length]!
      if (distance(a, b) < MIN_EDGE_LENGTH_M) continue
      const key = edgeKey(a, b)
      const existing = edgeCount.get(key)
      if (existing) existing.count++
      else edgeCount.set(key, { start: a, end: b, count: 1 })
    }
  }

  const walls: BuiltWall[] = []
  for (const e of edgeCount.values()) {
    const interior = e.count >= 2
    walls.push({
      start: e.start,
      end: e.end,
      thickness: interior ? 0.1 : 0.2,
      interior,
    })
  }

  const openings: BuiltOpening[] = []
  for (const op of parsed.openings) {
    const position: Point = [mx((op.position[0] / 1000) * wPx), my((op.position[1] / 1000) * hPx)]
    const width =
      typeof op.widthM === 'number' && op.widthM > 0
        ? op.widthM
        : op.kind === 'door'
          ? 0.9
          : 1.2
    openings.push({ kind: op.kind, position, width })
  }

  return {
    walls,
    rooms: builtRooms,
    openings,
    footprint: { widthM: bboxWPx * metersPerPixel, depthM: bboxHPx * metersPerPixel },
    confidence: parsed.confidence,
  }
}

/** Parse "14", "14 m", "total width 12.5 m" → metres, else undefined. */
export function parseScaleHintMeters(hint: string | undefined): number | undefined {
  if (!hint) return undefined
  const match = hint.match(/(\d+(?:\.\d+)?)\s*m(?:eters?|etres?)?\b/i)
  if (match) {
    const n = Number(match[1])
    if (Number.isFinite(n) && n > 0) return n
  }
  return undefined
}
