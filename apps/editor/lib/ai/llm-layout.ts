/**
 * LLM-driven floor-plan generation. The model designs the actual layout (room
 * rectangles + door adjacencies); we convert + validate it into a HomePlan.
 * Falls back to the deterministic planner when the model output is unusable.
 */
import type { DesignIntent } from './design-intent'
import type { HomePlan, RoomRequest } from './home-layout'
import { roleFor } from './home-layout'
import { lastRejectReason, layoutSpecToHomePlan, parseLayoutSpec, type LayoutConvertResult, type LayoutSpec } from './layout-spec'
import { countGridRooms, parseGridSpec, resolveGrid } from './layout-grid'
import { callLlm, isLlmConfigured } from './llm'

/** LLM-authored layout is on by default whenever the LLM is configured. */
export function isLlmLayoutEnabled(): boolean {
  if (process.env.PASCAL_AI_LLM_LAYOUT === 'false') return false
  return isLlmConfigured()
}

const RULES = `Design rules (MUST follow — residential architecture + interior-design standards):
1. COMPLETE: include EVERY listed room exactly once; never omit kitchen, living, dining, bedrooms, or bathrooms.
2. ZONING — keep three coherent zones:
   - PUBLIC (entry, living, dining) at the front/entrance.
   - SERVICE (kitchen, laundry, garage, storage); the kitchen is the hinge between public and service.
   - PRIVATE (bedrooms, bathrooms) in a quiet wing, buffered from public rooms by a hall, closet, or bathroom.
3. ADJACENCY (these pairs MUST share a wall):
   - living ↔ dining (open/adjacent for social flow).
   - dining ↔ kitchen (adjacent so food service is a few steps).
   - every bedroom reached from circulation WITHOUT passing through another bedroom or the living room.
   - at least one bathroom adjacent to (or one step from) the bedroom cluster; a guest WC near public rooms is a plus.
   - laundry near the kitchen or bedrooms; garage near the kitchen/entry (a mudroom/laundry transition is ideal).
4. CIRCULATION: minimise it. Use short halls or a small vestibule (>=1.0m wide), or open-plan public space. Never make the ONLY route to a room pass through a habitable room. No dead-end corridors and no single full-width hallway band splitting the house.
5. SHAPE: prefer a non-boxy footprint (L / U / T / courtyard / notched) when the room count allows; keep each wing rectangular. Do not default to one filled rectangle.
6. SIZES (realistic METRES — sized for furniture plus 0.9m walkways):
   - living ~5.5x4.5 (min 3.6x3.6), kitchen ~4x3.6 (min 2.7x3.0), dining ~3.8x3.6 (min 3.0x3.0),
   - bedroom ~4x3.6 (min 3.0x3.0), master ~4.6x4.2, bathroom ~2.6x2.2 (min 1.6x2.1 for a WC), garage ~6x5.6.
7. PROPORTION: avoid giant or skinny rooms. Bedroom max ~5.4x5.0m, bathroom max ~3.4x3.4m; keep habitable-room aspect ratio between 1:1 and 1.6:1 (hallways may be long and thin).
8. ENTRY: exactly one clear exterior entrance door into a public room (entry/living), ideally on the front (north/top) facade.`

const GRID_DOC = `OUTPUT FORMAT — horizontal ROWS (bands) from front (north/top) to back (south/bottom). Rooms tile perfectly by construction.
- Each row: { "offset"?: <metres>, "depth": <metres>, "cols": [ { "room": "<type>", "name": "<label>", "width": <metres> }, ... ] }
- "cols" run LEFT→RIGHT. Use { "room":"empty", "width": <metres>, "empty": true } or row offset to make notches/courtyards/L/U/T shapes.
- "depth" is the row's north-south size in metres.
- Use room types exactly from the list. "name" is the user-facing label.`

const FREEFORM_DOC = `OUTPUT FORMAT — free-form axis-aligned room rectangles in metres.
- Top-left/front coordinate origin is {x:0,z:0}; +x is right, +z is back/south.
- rooms: [{ "type": "<type>", "name": "<label>", "x": number, "z": number, "w": number, "d": number }]
- doors: [{ "from": "<room label>", "to": "<room label|outside>" }]
- Rooms must touch by shared edges, not float apart. Use rectangular wings and notches to make L/U/T/courtyard plans.
- Door names must exactly match room names.`

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim()
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fence ? fence[1]! : trimmed
  const start = candidate.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i]!
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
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

export type LayoutMode = 'freeform' | 'grid'

function roomLinesFor(requests: RoomRequest[]): string {
  return requests
    .filter((r) => roleFor(r.type) !== 'hallway')
    .map((r, i) => `  ${i + 1}. ${r.name ?? r.type} (type: ${roleFor(r.type)})`)
    .join('\n')
}

function feedbackLines(options: { feedback?: string[] }): string[] {
  return options.feedback && options.feedback.length > 0
    ? [
        '',
        'A reviewer rejected the previous version. FIX these problems in this new design:',
        ...options.feedback.map((f) => `- ${f}`),
        '',
      ]
    : []
}

function buildGridPrompt(
  requests: RoomRequest[],
  intent: DesignIntent,
  options: { garden?: boolean; pool?: boolean; layoutSeed?: number; feedback?: string[] },
): string {
  const variation = ((options.layoutSeed ?? 0) % 5) + 1

  return [
    'You are an expert residential architect. Design a single-storey floor plan as horizontal rows with optional offsets/void cells.',
    ...feedbackLines(options),
    'ROOMS to include (each EXACTLY once) — add compact circulation only where needed:',
    roomLinesFor(requests),
    '',
    `Targets: ${intent.minBedrooms} bedroom(s), ${intent.bathrooms || 1} bathroom(s).`,
    options.garden ? 'A rear garden is added separately — do NOT add it as a room.' : '',
    options.pool ? 'A pool is added separately — do NOT add it as a room.' : '',
    '',
    RULES,
    '',
    GRID_DOC,
    '',
    `This is design variation #${variation}: make it genuinely different from a long hallway plan. Use offsets/empty cells for an L/U/T/notched footprint and keep hallways short.`,
    '',
    'Respond with ONE strict JSON object only (no prose, no markdown):',
    '{',
    '  "rows": [',
    '    { "depth": 4.5, "cols": [',
    '      { "room": "living", "name": "Living Room", "width": 5.5 },',
    '      { "room": "kitchen", "name": "Kitchen", "width": 4 },',
    '      { "room": "dining", "name": "Dining Room", "width": 4 }',
    '    ] },',
    '    { "offset": 4.5, "depth": 1.6, "cols": [ { "room": "hallway", "name": "Short Hall", "width": 5.0 }, { "room": "empty", "empty": true, "width": 4.0 } ] },',
    '    { "depth": 4, "cols": [',
    '      { "room": "bedroom", "name": "Bedroom 1", "width": 4.5 },',
    '      { "room": "bedroom", "name": "Bedroom 2", "width": 4.5 },',
    '      { "room": "bathroom", "name": "Bathroom", "width": 4.5 }',
    '    ] },',
    '    { "offset": 4.5, "depth": 4, "cols": [',
    '      { "room": "bedroom", "name": "Bedroom 3", "width": 4.5 },',
    '      { "room": "empty", "empty": true, "width": 4.5 }',
    '    ] }',
    '  ]',
    '}',
    'Every listed room MUST appear once. Do not invent extra habitable rooms. Prefer compact circulation over a full-width hallway.',
  ]
    .filter(Boolean)
    .join('\n')
}

function buildFreeformPrompt(
  requests: RoomRequest[],
  intent: DesignIntent,
  options: { garden?: boolean; pool?: boolean; layoutSeed?: number; feedback?: string[] },
): string {
  const variation = ((options.layoutSeed ?? 0) % 7) + 1
  return [
    'You are an expert residential architect. Design a single-storey free-form floor plan using explicit room rectangles.',
    ...feedbackLines(options),
    'ROOMS to include (each EXACTLY once) — add compact hallway/vestibule circulation only if needed:',
    roomLinesFor(requests),
    '',
    `Targets: ${intent.minBedrooms} bedroom(s), ${intent.bathrooms || 1} bathroom(s).`,
    options.garden ? 'A rear garden is added separately — do NOT add it as a room.' : '',
    options.pool ? 'A pool is added separately — do NOT add it as a room.' : '',
    '',
    RULES,
    '',
    FREEFORM_DOC,
    '',
    `This is design variation #${variation}: make the outline non-rectangular when practical (L/U/T/notched/courtyard), with compact realistic rooms.`,
    '',
    'Respond with ONE strict JSON object only (no prose, no markdown):',
    '{',
    '  "rooms": [',
    '    { "type": "living", "name": "Living Room", "x": 0, "z": 0, "w": 5.8, "d": 4.5 },',
    '    { "type": "kitchen", "name": "Kitchen", "x": 5.8, "z": 0, "w": 4.0, "d": 3.6 }',
    '  ],',
    '  "doors": [',
    '    { "from": "Living Room", "to": "outside" },',
    '    { "from": "Living Room", "to": "Kitchen" }',
    '  ]',
    '}',
    'Every listed room MUST appear exactly once. Use shared edges so doors can be placed.',
  ]
    .filter(Boolean)
    .join('\n')
}

export interface LlmLayoutResult {
  plan: HomePlan
  issues: string[]
  raw: string
  mode: LayoutMode
}

/**
 * Model for the layout-design step. Defaults to Gemini 2.5 Flash, which is fast
 * and produces clean row-band grids; override with PASCAL_AI_LAYOUT_MODEL.
 */
function resolveLayoutModel(explicit?: string): string | undefined {
  return (
    explicit ||
    process.env.PASCAL_AI_LAYOUT_MODEL?.trim() ||
    'google/gemini-2.5-flash'
  )
}

function roleCounts(rooms: { type: string }[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const r of rooms) {
    const role = roleFor(r.type)
    m.set(role, (m.get(role) ?? 0) + 1)
  }
  return m
}

/** Compare produced rooms against the requested set; return human-readable gaps. */
function roomSetGaps(produced: { type: string }[], requested: RoomRequest[]): string[] {
  const want = roleCounts(requested.filter((r) => roleFor(r.type) !== 'hallway'))
  const got = roleCounts(produced.filter((r) => roleFor(r.type) !== 'hallway'))
  const gaps: string[] = []
  for (const [role, n] of want) {
    const have = got.get(role) ?? 0
    if (have < n) gaps.push(`need ${n} ${role}(s) but only ${have} present`)
  }
  return gaps
}

interface Attempt {
  result: LlmLayoutResult | null
  gaps: string[]
  reject?: string
}

async function attemptLayout(
  requests: RoomRequest[],
  intent: DesignIntent,
  options: {
    garden?: boolean
    pool?: boolean
    layoutSeed?: number
    feedback?: string[]
    signal?: AbortSignal
    model?: string
    mode: LayoutMode
  },
): Promise<Attempt> {
  const prompt = options.mode === 'freeform' ? buildFreeformPrompt(requests, intent, options) : buildGridPrompt(requests, intent, options)
  let text: string
  try {
    const res = await callLlm(
      [
        {
          role: 'system',
          content:
            'You output only strict JSON describing floor-plan geometry. No markdown, no commentary.',
        },
        { role: 'user', content: prompt },
      ],
      { signal: options.signal, model: resolveLayoutModel(options.model) },
    )
    text = res.text
  } catch (error) {
    console.error('[design-home] llm layout call failed:', error instanceof Error ? error.message : error)
    return { result: null, gaps: [], reject: 'llm_call_failed' }
  }

  const obj = extractJsonObject(text)
  let spec: LayoutSpec | null = null
  if (options.mode === 'freeform') {
    spec = obj ? parseLayoutSpec(obj) : null
    if (!spec || spec.rooms.length < 2) {
      return { result: null, gaps: [], reject: 'no_valid_freeform' }
    }
  } else {
    const grid = obj ? parseGridSpec(obj) : null
    if (!grid || countGridRooms(grid) < 2) {
      return { result: null, gaps: [], reject: 'no_valid_grid' }
    }
    spec = { rooms: resolveGrid(grid) }
  }
  const gaps = roomSetGaps(spec.rooms, requests)
  let converted: LayoutConvertResult | null
  try {
    converted = layoutSpecToHomePlan(spec, { garden: options.garden, pool: options.pool })
  } catch (error) {
    console.error('[design-home] layout conversion threw:', error instanceof Error ? error.message : error)
    return { result: null, gaps, reject: 'conversion_threw' }
  }
  if (!converted) {
    return { result: null, gaps, reject: lastRejectReason || 'geometry_invalid' }
  }
  return { result: { plan: converted.plan, issues: converted.issues, raw: text, mode: options.mode }, gaps }
}

/**
 * Ask the LLM to design a layout, convert + validate it (with one corrective
 * retry). Returns null when the output cannot become a sensible plan and the
 * caller should fall back to the deterministic planner.
 */
export async function generateLayoutWithLlm(
  requests: RoomRequest[],
  intent: DesignIntent,
  options: {
    garden?: boolean
    pool?: boolean
    layoutSeed?: number
    feedback?: string[]
    signal?: AbortSignal
    model?: string
    mode?: LayoutMode
  } = {},
): Promise<LlmLayoutResult | null> {
  const modes: LayoutMode[] = options.mode ? [options.mode] : ['freeform', 'grid']
  const allGaps: string[] = []
  for (const mode of modes) {
    const first = await attemptLayout(requests, intent, { ...options, mode })
    if (first.result && first.gaps.length === 0) return first.result
    const retryFeedback = [
      ...(options.feedback ?? []),
      ...first.gaps,
      first.reject ? `previous ${mode} attempt was unusable (${first.reject}); produce clean, complete, well-proportioned rooms` : '',
    ].filter(Boolean)
    allGaps.push(...first.gaps)
    if (options.signal?.aborted) return null
    const second = await attemptLayout(requests, intent, { ...options, mode, feedback: retryFeedback })
    if (second.result && second.gaps.length === 0) return second.result
    allGaps.push(...second.gaps)
  }
  console.error(
    '[design-home] llm layout failed or missed requested rooms; falling back to deterministic planner',
    allGaps,
  )
  return null
}
