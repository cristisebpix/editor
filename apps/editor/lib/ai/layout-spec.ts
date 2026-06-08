/**
 * LLM-authored floor-plan layout: the model places room RECTANGLES and declares
 * door adjacencies; this module turns that into a concrete, buildable HomePlan.
 *
 * The model cannot be trusted to produce perfectly-tiled geometry, so the
 * converter is defensive:
 *  - Snaps near-equal room edges onto shared grid lines (removes slivers/gaps).
 *  - Derives ONE merged wall per physical span on each grid line (no doubling).
 *  - Places doors on real shared walls and guarantees every room is reachable
 *    from the entry (adds connecting doors when the model under-specifies).
 *  - Reuses the deterministic window / garden / pool helpers.
 *
 * Pure geometry — safe to unit test and run on the server.
 */
import type { Vec2 } from './geometry'
import {
  addWindows,
  type HomePlan,
  type Opening,
  type PlacedRoom,
  roleFor,
  type WallSeg,
} from './home-layout'

export interface LayoutRoomSpec {
  type: string
  name?: string
  /** Top-left (min) corner in metres. North/street is -Z (top). */
  x: number
  z: number
  w: number
  d: number
}

export interface LayoutDoorSpec {
  from: string
  /** Room name, or "outside"/"exterior" for the front entry. */
  to: string
}

export interface LayoutSpec {
  rooms: LayoutRoomSpec[]
  doors?: LayoutDoorSpec[]
}

export interface LayoutConvertResult {
  plan: HomePlan
  issues: string[]
}

const SNAP_TOL = 0.4
const MIN_SIDE = 1.2
const MIN_HALL_SIDE = 1.0
const MIN_SHARED_FOR_DOOR = 0.85

/** Last reason layoutSpecToHomePlan returned null (for diagnostics/logging). */
export let lastRejectReason = ''

function round(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** Cluster values within tolerance and map each to its cluster mean. */
function buildSnapMap(values: number[], tol = SNAP_TOL): Map<number, number> {
  const sorted = [...new Set(values)].sort((a, b) => a - b)
  const map = new Map<number, number>()
  let cluster: number[] = []
  const flush = () => {
    if (cluster.length === 0) return
    const mean = round(cluster.reduce((s, v) => s + v, 0) / cluster.length)
    for (const v of cluster) map.set(v, mean)
    cluster = []
  }
  for (const v of sorted) {
    if (cluster.length === 0 || v - cluster[cluster.length - 1]! <= tol) {
      cluster.push(v)
    } else {
      flush()
      cluster.push(v)
    }
  }
  flush()
  return map
}

interface Rect {
  type: string
  name: string
  role: string
  x0: number
  z0: number
  x1: number
  z1: number
}

function normalizeRooms(rooms: LayoutRoomSpec[]): Rect[] {
  const rects: Rect[] = []
  for (const r of rooms) {
    const w = Math.max(Number(r.w) || 0, 0)
    const d = Math.max(Number(r.d) || 0, 0)
    if (w < 0.5 || d < 0.5) continue
    const x0 = Number(r.x) || 0
    const z0 = Number(r.z) || 0
    const role = roleFor(r.type)
    rects.push({
      type: r.type,
      name: r.name ?? titleCase(r.type),
      role,
      x0,
      z0,
      x1: x0 + w,
      z1: z0 + d,
    })
  }
  return rects
}

/** Snap edges onto shared grid lines so adjacent rooms share exact coordinates. */
function snapRects(rects: Rect[]): Rect[] {
  const xMap = buildSnapMap(rects.flatMap((r) => [r.x0, r.x1]))
  const zMap = buildSnapMap(rects.flatMap((r) => [r.z0, r.z1]))
  const snapped: Rect[] = []
  for (const r of rects) {
    const x0 = xMap.get(r.x0) ?? r.x0
    const x1 = xMap.get(r.x1) ?? r.x1
    const z0 = zMap.get(r.z0) ?? r.z0
    const z1 = zMap.get(r.z1) ?? r.z1
    // Snapping can collapse a thin room; drop degenerate ones. Hallways are
    // allowed to be narrower than habitable rooms.
    const minSide = r.role === 'hallway' ? MIN_HALL_SIDE : MIN_SIDE
    if (x1 - x0 < minSide || z1 - z0 < minSide) continue
    snapped.push({ ...r, x0, z0, x1, z1 })
  }
  return snapped
}

function overlapArea(a: Rect, b: Rect): number {
  const ox = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0))
  const oz = Math.max(0, Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0))
  return ox * oz
}

function rectToPolygon(r: Rect): Vec2[] {
  return [
    [round(r.x0), round(r.z0)],
    [round(r.x1), round(r.z0)],
    [round(r.x1), round(r.z1)],
    [round(r.x0), round(r.z1)],
  ]
}

function rectToPlaced(r: Rect): PlacedRoom {
  const w = r.x1 - r.x0
  const d = r.z1 - r.z0
  return {
    type: r.type,
    name: r.name,
    role: r.role,
    w: round(w),
    d: round(d),
    cx: round((r.x0 + r.x1) / 2),
    cz: round((r.z0 + r.z1) / 2),
    polygon: rectToPolygon(r),
  }
}

/** Merge overlapping/touching 1D intervals. */
function mergeIntervals(intervals: Array<[number, number]>): Array<[number, number]> {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0])
  const out: Array<[number, number]> = []
  for (const [a, b] of sorted) {
    const last = out[out.length - 1]
    if (last && a <= last[1] + 0.02) {
      last[1] = Math.max(last[1], b)
    } else {
      out.push([a, b])
    }
  }
  return out
}

/**
 * Derive ONE wall per physical span. For every vertical grid line we union the
 * room edges that fall on it (left/right edges); same for horizontal lines. The
 * union of room boundaries is exactly the set of walls, with no duplicates.
 */
function deriveWalls(rects: Rect[]): WallSeg[] {
  const vertical = new Map<number, Array<[number, number]>>()
  const horizontal = new Map<number, Array<[number, number]>>()
  const pushV = (x: number, z0: number, z1: number) => {
    const key = round(x)
    if (!vertical.has(key)) vertical.set(key, [])
    vertical.get(key)!.push([Math.min(z0, z1), Math.max(z0, z1)])
  }
  const pushH = (z: number, x0: number, x1: number) => {
    const key = round(z)
    if (!horizontal.has(key)) horizontal.set(key, [])
    horizontal.get(key)!.push([Math.min(x0, x1), Math.max(x0, x1)])
  }
  for (const r of rects) {
    pushV(r.x0, r.z0, r.z1)
    pushV(r.x1, r.z0, r.z1)
    pushH(r.z0, r.x0, r.x1)
    pushH(r.z1, r.x0, r.x1)
  }
  const walls: WallSeg[] = []
  for (const [x, intervals] of vertical) {
    for (const [z0, z1] of mergeIntervals(intervals)) {
      if (z1 - z0 < 0.05) continue
      walls.push({ start: [x, round(z0)], end: [x, round(z1)] })
    }
  }
  for (const [z, intervals] of horizontal) {
    for (const [x0, x1] of mergeIntervals(intervals)) {
      if (x1 - x0 < 0.05) continue
      walls.push({ start: [round(x0), z], end: [round(x1), z] })
    }
  }
  return walls
}

interface SharedEdge {
  /** Midpoint of the overlapping span between two rooms. */
  point: Vec2
  length: number
}

/** Length and midpoint of the shared wall between two rooms (0 if not adjacent). */
function sharedEdge(a: Rect, b: Rect): SharedEdge | null {
  // Vertical shared edge: a.x1 == b.x0 (or vice versa), overlapping in z.
  const vEdges: Array<[number, number, number]> = [] // [x, zoverlap0, zoverlap1]
  if (Math.abs(a.x1 - b.x0) < 0.05 || Math.abs(b.x1 - a.x0) < 0.05) {
    const x = Math.abs(a.x1 - b.x0) < 0.05 ? a.x1 : a.x0
    const z0 = Math.max(a.z0, b.z0)
    const z1 = Math.min(a.z1, b.z1)
    if (z1 - z0 > 0.1) vEdges.push([x, z0, z1])
  }
  if (vEdges.length > 0) {
    const [x, z0, z1] = vEdges[0]!
    return { point: [round(x), round((z0 + z1) / 2)], length: z1 - z0 }
  }
  // Horizontal shared edge: a.z1 == b.z0 (or vice versa), overlapping in x.
  if (Math.abs(a.z1 - b.z0) < 0.05 || Math.abs(b.z1 - a.z0) < 0.05) {
    const z = Math.abs(a.z1 - b.z0) < 0.05 ? a.z1 : a.z0
    const x0 = Math.max(a.x0, b.x0)
    const x1 = Math.min(a.x1, b.x1)
    if (x1 - x0 > 0.1) return { point: [round((x0 + x1) / 2), round(z)], length: x1 - x0 }
  }
  return null
}

function isExteriorEdgePoint(rect: Rect, edge: 'n' | 's' | 'e' | 'w', rects: Rect[]): Vec2 | null {
  // Returns a midpoint on the given edge if it's on the building exterior.
  let mid: Vec2
  let probe: Vec2
  if (edge === 'n') {
    mid = [(rect.x0 + rect.x1) / 2, rect.z0]
    probe = [mid[0], rect.z0 - 0.25]
  } else if (edge === 's') {
    mid = [(rect.x0 + rect.x1) / 2, rect.z1]
    probe = [mid[0], rect.z1 + 0.25]
  } else if (edge === 'w') {
    mid = [rect.x0, (rect.z0 + rect.z1) / 2]
    probe = [rect.x0 - 0.25, mid[1]]
  } else {
    mid = [rect.x1, (rect.z0 + rect.z1) / 2]
    probe = [rect.x1 + 0.25, mid[1]]
  }
  const inside = rects.some(
    (r) => probe[0] > r.x0 + 0.02 && probe[0] < r.x1 - 0.02 && probe[1] > r.z0 + 0.02 && probe[1] < r.z1 - 0.02,
  )
  return inside ? null : [round(mid[0]), round(mid[1])]
}

function exteriorEntryCandidates(rect: Rect, rects: Rect[]): Array<{ point: Vec2; length: number; edge: 'n' | 's' | 'e' | 'w' }> {
  const edges: Array<{ edge: 'n' | 's' | 'e' | 'w'; length: number }> = [
    { edge: 'n', length: rect.x1 - rect.x0 },
    { edge: 'w', length: rect.z1 - rect.z0 },
    { edge: 'e', length: rect.z1 - rect.z0 },
    { edge: 's', length: rect.x1 - rect.x0 },
  ]
  const out: Array<{ point: Vec2; length: number; edge: 'n' | 's' | 'e' | 'w' }> = []
  for (const e of edges) {
    const point = isExteriorEdgePoint(rect, e.edge, rects)
    if (point && e.length >= 1.2) out.push({ point, length: e.length, edge: e.edge })
  }
  return out
}

function titleCase(type: string): string {
  return type
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

const ROLE_LABEL: Record<string, string> = {
  living: 'Living Room',
  kitchen: 'Kitchen',
  dining: 'Dining Room',
  bedroom: 'Bedroom',
  bathroom: 'Bathroom',
  office: 'Office',
  laundry: 'Laundry',
  garage: 'Garage',
  entry: 'Entry',
  storage: 'Storage',
  hallway: 'Hallway',
}

/**
 * Force every room's display name to agree with its furnishing role. The LLM
 * sets `type` (which drives furnishing) and `name` (the label) independently, so
 * it can mislabel a bathroom cell "Bedroom 2" — which then shows a bathtub in a
 * room the user reads as a bedroom. A custom name is kept only when it resolves
 * to the same role (e.g. "Master Bedroom"); otherwise it is replaced with a
 * clean, numbered role label.
 */
function assignRoomNames(rects: Rect[]): void {
  const roleTotal = new Map<string, number>()
  for (const r of rects) roleTotal.set(r.role, (roleTotal.get(r.role) ?? 0) + 1)
  const roleSeen = new Map<string, number>()
  for (const r of rects) {
    const n = (roleSeen.get(r.role) ?? 0) + 1
    roleSeen.set(r.role, n)
    const customOk =
      Boolean(r.name) &&
      roleFor(r.name) === r.role &&
      r.name.trim().toLowerCase() !== r.role.toLowerCase()
    if (customOk) continue
    const base = ROLE_LABEL[r.role] ?? titleCase(r.role)
    r.name = roleTotal.get(r.role)! > 1 ? `${base} ${n}` : base
  }
}

function makeGardenForBounds(
  enabled: boolean | undefined,
  bounds: { minX: number; maxX: number; maxZ: number },
): { polygon: Vec2[] } | null {
  if (!enabled) return null
  const width = bounds.maxX - bounds.minX
  const depth = Math.max(5, Math.min(width * 0.7, 9))
  const z0 = bounds.maxZ
  return {
    polygon: [
      [round(bounds.minX), round(z0)],
      [round(bounds.maxX), round(z0)],
      [round(bounds.maxX), round(z0 + depth)],
      [round(bounds.minX), round(z0 + depth)],
    ],
  }
}

function makePoolForGarden(
  enabled: boolean | undefined,
  garden: { polygon: Vec2[] } | null,
): { polygon: Vec2[] } | null {
  if (!enabled || !garden) return null
  const xs = garden.polygon.map((p) => p[0])
  const zs = garden.polygon.map((p) => p[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minZ = Math.min(...zs)
  const w = maxX - minX
  const poolW = Math.min(5.5, Math.max(3.5, w * 0.45))
  const poolD = Math.min(4.5, Math.max(2.8, poolW * 0.65))
  const cx = (minX + maxX) / 2
  const cz = minZ + poolD / 2 + 0.6
  return {
    polygon: [
      [round(cx - poolW / 2), round(cz - poolD / 2)],
      [round(cx + poolW / 2), round(cz - poolD / 2)],
      [round(cx + poolW / 2), round(cz + poolD / 2)],
      [round(cx - poolW / 2), round(cz + poolD / 2)],
    ],
  }
}

/**
 * Convert an LLM LayoutSpec into a buildable HomePlan, or return null when the
 * geometry is too broken to use (caller falls back to the deterministic planner).
 */
export function layoutSpecToHomePlan(
  spec: LayoutSpec,
  options: { garden?: boolean; pool?: boolean } = {},
): LayoutConvertResult | null {
  const issues: string[] = []
  let rects = snapRects(normalizeRooms(spec.rooms ?? []))
  if (rects.length < 2) {
    lastRejectReason = 'too_few_rooms_after_snap'
    return null
  }

  // Reject layouts with significant overlaps (snapping should remove slivers).
  let overlapTotal = 0
  let roomArea = 0
  for (const r of rects) roomArea += (r.x1 - r.x0) * (r.z1 - r.z0)
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      overlapTotal += overlapArea(rects[i]!, rects[j]!)
    }
  }
  if (roomArea <= 0) {
    lastRejectReason = 'zero_area'
    return null
  }
  if (overlapTotal / roomArea > 0.12) {
    lastRejectReason = `overlap_${(overlapTotal / roomArea).toFixed(2)}`
    return null
  }
  if (overlapTotal / roomArea > 0.03) {
    issues.push(`minor_overlap_${(overlapTotal / roomArea).toFixed(2)}`)
  }

  // Recenter so the footprint is centred at the origin.
  const minX = Math.min(...rects.map((r) => r.x0))
  const maxX = Math.max(...rects.map((r) => r.x1))
  const minZ = Math.min(...rects.map((r) => r.z0))
  const maxZ = Math.max(...rects.map((r) => r.z1))
  const dx = -(minX + maxX) / 2
  const dz = -(minZ + maxZ) / 2
  rects = rects.map((r) => ({ ...r, x0: r.x0 + dx, x1: r.x1 + dx, z0: r.z0 + dz, z1: r.z1 + dz }))

  // Make labels agree with furnishing roles before anything reads room.name.
  assignRoomNames(rects)

  const placed = rects.map(rectToPlaced)
  const walls = deriveWalls(rects)

  const byName = new Map<string, Rect>()
  for (const r of rects) byName.set(r.name.toLowerCase(), r)

  // ── doors ──────────────────────────────────────────────────────────────────
  const openings: Opening[] = []
  const doorKeys = new Set<string>()
  const connected = new Set<number>() // indices reachable from entry
  const indexOf = (r: Rect) => rects.indexOf(r)
  const addDoor = (point: Vec2, width = 0.9) => {
    const key = `${point[0].toFixed(1)},${point[1].toFixed(1)}`
    if (doorKeys.has(key)) return false
    doorKeys.add(key)
    openings.push({ point, width, kind: 'door' })
    return true
  }

  // Entry door: guarantee an exterior door on a public/circulation room.
  const entryRoles = new Map([
    ['living', 0],
    ['entry', 1],
    ['hallway', 2],
    ['dining', 3],
    ['kitchen', 4],
  ])
  const entryPick = rects
    .flatMap((r) =>
      exteriorEntryCandidates(r, rects).map((candidate) => ({
        rect: r,
        ...candidate,
        roleRank: entryRoles.get(r.role) ?? 50,
        northRank: candidate.edge === 'n' ? 0 : 1,
      })),
    )
    .sort((a, b) => a.roleRank - b.roleRank || a.northRank - b.northRank || b.length - a.length)[0]
  const entryRect = entryPick?.rect ?? rects.find((r) => r.role === 'living') ?? rects[0]!
  if (entryPick) {
    addDoor(entryPick.point, 1.0)
  } else {
    issues.push('missing_entry_door')
  }
  connected.add(indexOf(entryRect))

  // Honor LLM-declared interior doors that sit on a real shared wall.
  for (const d of spec.doors ?? []) {
    const to = (d.to ?? '').toLowerCase()
    if (to === 'outside' || to === 'exterior' || to === 'street') continue
    const a = byName.get((d.from ?? '').toLowerCase())
    const b = byName.get(to)
    if (!a || !b || a === b) continue
    const edge = sharedEdge(a, b)
    if (edge && edge.length >= MIN_SHARED_FOR_DOOR) {
      addDoor(edge.point, Math.min(0.9, edge.length - 0.3))
    }
  }

  // Connectivity: ensure every room is reachable. Repeatedly connect an
  // unreached room to an already-reached neighbour via their shared wall.
  // Prefer connecting through the hallway when possible.
  const adjacency: SharedEdge[][] = rects.map(() => [])
  const adjIndex: number[][] = rects.map(() => [])
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const e = sharedEdge(rects[i]!, rects[j]!)
      if (e && e.length >= MIN_SHARED_FOR_DOOR) {
        adjacency[i]!.push(e)
        adjIndex[i]!.push(j)
        adjacency[j]!.push(e)
        adjIndex[j]!.push(i)
      }
    }
  }
  // Seed reachability from any door already placed on a shared wall.
  const markReachableFromDoors = () => {
    for (const op of openings) {
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i]!
        if (
          op.point[0] >= r.x0 - 0.1 &&
          op.point[0] <= r.x1 + 0.1 &&
          op.point[1] >= r.z0 - 0.1 &&
          op.point[1] <= r.z1 + 0.1
        ) {
          connected.add(i)
        }
      }
    }
  }
  markReachableFromDoors()

  let guard = 0
  while (connected.size < rects.length && guard++ < rects.length * 2) {
    let progressed = false
    // Find an unreached room adjacent to a reached one (prefer hallway link).
    const candidates: Array<{ i: number; via: number; edge: SharedEdge; hall: boolean }> = []
    for (let i = 0; i < rects.length; i++) {
      if (connected.has(i)) continue
      for (let k = 0; k < adjIndex[i]!.length; k++) {
        const j = adjIndex[i]![k]!
        if (!connected.has(j)) continue
        candidates.push({
          i,
          via: j,
          edge: adjacency[i]![k]!,
          hall: rects[j]!.role === 'hallway' || rects[i]!.role === 'hallway',
        })
      }
    }
    if (candidates.length === 0) break
    candidates.sort((a, b) => Number(b.hall) - Number(a.hall) || b.edge.length - a.edge.length)
    const pick = candidates[0]!
    addDoor(pick.edge.point, Math.min(0.9, pick.edge.length - 0.3))
    connected.add(pick.i)
    progressed = true
    if (!progressed) break
  }

  if (connected.size < rects.length) {
    issues.push(`unreachable_rooms:${rects.length - connected.size}`)
    // Too disconnected to be a sensible home.
    if (rects.length - connected.size > 1) {
      lastRejectReason = `unreachable_${rects.length - connected.size}`
      return null
    }
  }

  // ── windows (reuse deterministic exterior-aware placement) ──────────────────
  addWindows(placed, openings)

  // ── outdoor ─────────────────────────────────────────────────────────────────
  // Garden attaches to the indoor rear (exclude the hallway so it stays flush
  // with the habitable footprint the validator checks).
  const indoorRects = rects.filter((r) => r.role !== 'hallway')
  const facadeRects = indoorRects.length > 0 ? indoorRects : rects
  const b = {
    minX: Math.min(...facadeRects.map((r) => r.x0)),
    maxX: Math.max(...facadeRects.map((r) => r.x1)),
    maxZ: Math.max(...facadeRects.map((r) => r.z1)),
  }
  const garden = makeGardenForBounds(options.garden, b)
  const pool = makePoolForGarden(options.pool, garden)

  const houseWidth = round(maxX - minX)
  const houseDepth = round(maxZ - minZ)
  const footprintArea = houseWidth * houseDepth
  const roomsArea = rects.reduce((sum, r) => sum + (r.x1 - r.x0) * (r.z1 - r.z0), 0)
  const shape = footprintArea > 0 && roomsArea / footprintArea < 0.92 ? 'l' : 'rect'

  return {
    plan: {
      rooms: placed,
      walls,
      openings,
      garden,
      pool,
      houseWidth,
      houseDepth,
      shape,
    },
    issues,
  }
}

/** Parse a loosely-typed object (from LLM JSON) into a LayoutSpec. */
export function parseLayoutSpec(raw: unknown): LayoutSpec | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const roomsRaw = obj.rooms
  if (!Array.isArray(roomsRaw)) return null
  const rooms: LayoutRoomSpec[] = []
  for (const r of roomsRaw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const type = typeof o.type === 'string' ? o.type : typeof o.role === 'string' ? o.role : ''
    if (!type) continue
    const x = Number(o.x)
    const z = Number(o.z ?? o.y)
    const w = Number(o.w ?? o.width)
    const d = Number(o.d ?? o.depth ?? o.h ?? o.height)
    if (![x, z, w, d].every((n) => Number.isFinite(n))) continue
    rooms.push({
      type,
      name: typeof o.name === 'string' ? o.name : undefined,
      x,
      z,
      w,
      d,
    })
  }
  if (rooms.length < 2) return null
  const doors: LayoutDoorSpec[] = []
  if (Array.isArray(obj.doors)) {
    for (const d of obj.doors) {
      if (!d || typeof d !== 'object') continue
      const o = d as Record<string, unknown>
      const from = typeof o.from === 'string' ? o.from : ''
      const to = typeof o.to === 'string' ? o.to : ''
      if (from && to) doors.push({ from, to })
    }
  }
  return { rooms, doors: doors.length > 0 ? doors : undefined }
}
